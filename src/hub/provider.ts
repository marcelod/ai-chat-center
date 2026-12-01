import { isPinned } from '../core/pins.js';
import { getDisplayName } from '../core/names.js';
import { readGitBranch } from '../core/gitBranch.js';
import { getContextWindow, getEffort, getMode, shortModel } from '../core/meta.js';
import { contextWindowSize } from '../shared/context.js';
import { readUsage } from '../core/usage.js';
import { getBackground } from '../core/background.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ChatEvent, LiveSession, ProviderChange, SessionsResponse, SessionView } from '../shared/types.js';
import { claudeConfigDir, getRegistration, isActive, isRemoved, listRegistrations, markDisconnected, sameConfigDir, trustedKeys, updateRegistration, type Registration } from '../core/registry.js';
import { findMovedTranscript, transcriptCwd } from './relocateTranscript.js';
import { busyAge, clearBusy, isBusy } from '../core/busy.js';
import { beginEdit, cancelQueued, countUnsigned, enqueue, peek, peekEditing, restoreEdited, resendEdited, type InboxMessage, type QueueResult } from '../core/inbox.js';
import { getPending } from '../core/questions.js';
import { getWaiting } from '../core/waiting.js';
import { paths } from '../core/paths.js';
import { runningSubagents, subagentsDir } from './subagents.js';
import { TranscriptReader } from './transcript/reader.js';
import { queryLiveSessions } from './status.js';
import { PROTOCOL, VERSION } from '../core/version.js';
import { createClaudeProcessCheck } from '../hooks/parentClaude.js';
import { resumeView } from './resumeState.js';

export type { LiveSession, SessionView, ProviderChange };

export interface Provider {
  listSessions(): Promise<{ connected: SessionView[]; others: LiveSession[] }>;
  /** `diffs: false` skips the line diffs (the search only needs text); a live session's cached reader keeps them. */
  events(sid: string, opts?: { diffs?: boolean }): Promise<ChatEvent[]>;
  poll(): Promise<ProviderChange[]>;
  send(sid: string, text: string): Promise<{ id: string }>;
  /** The session is being restarted (`claude respawn`): do not take its short absence for an exit. */
  expectRestart?(sid: string): void;
  /** Queued message edit and cancel (spec 2026-12-01-queue-edit); 'gone' when the waiter took it first. */
  editQueued?(sid: string, id: string): Promise<QueueResult<InboxMessage>>;
  cancelQueued?(sid: string, id: string): Promise<QueueResult>;
  restoreQueued?(sid: string, id: string): Promise<QueueResult>;
  resendQueued?(sid: string, id: string, text: string): Promise<QueueResult<InboxMessage>>;
}

export class SessionDisconnectedError extends Error {
  constructor(public readonly sessionId: string) {
    super(`Session ${sessionId} is disconnected`);
    this.name = 'SessionDisconnectedError';
  }
}

/**
 * The session's registration carries another message protocol (or none, before 0.2.4): it runs another copy
 * of the plugin (left open across `plugin update`), whose waiter would drop the message (audit R5-M1).
 * `direction`: the session's code is older or newer than this hub.
 */
export class SessionProtocolError extends Error {
  constructor(
    public readonly sessionId: string,
    public readonly direction: 'older' | 'newer',
  ) {
    super(`Session ${sessionId} runs a ${direction} version of AI Chat Center`);
    this.name = 'SessionProtocolError';
  }
}

/** Throws SessionProtocolError when the session's plugin speaks another protocol than this hub. */
export function assertSameProtocol(reg: Registration): void {
  if (reg.protocol !== PROTOCOL) {
    throw new SessionProtocolError(reg.sessionId, typeof reg.protocol === 'number' && reg.protocol > PROTOCOL ? 'newer' : 'older');
  }
}

/**
 * How old the `claude agents` answer may be. The lookup spawns a claude process (~0.2 s of CPU), so it
 * runs every 5 s only while something can change soon: a session is busy, waiting or has a busy marker
 * (a prompt was just sent), or a connected session is missing from the list (exit detection). With
 * every session idle and listed, every 30 s.
 */
const LIVE_TTL_MS = 5000;
const LIVE_IDLE_TTL_MS = 30_000;
/** A busy marker this old while the session is idle was left by a turn that ended without Stop (interrupt). */
const STALE_BUSY_MS = 10_000;
const GRACE_MS = 15_000;
/** A waiter refreshes its lock every 10 s: a lock older than this has no live waiter behind it. */
const WAITER_HEARTBEAT_STALE_MS = 30_000;
/** Queued this long for an idle session with no live waiter: delivery is stalled (see deliveryStalled). */
const STALLED_AFTER_MS = 15_000;
/** Claude Code creates the transcript with the /cc prompt: still missing this long after connecting, it is not written. */
const TRANSCRIPT_MISSING_AFTER_MS = 15_000;
const MISSES_TO_EXIT = 3;
/**
 * After `claude respawn` from the app, how long the session may be missing from `claude agents` (its process
 * is being replaced) before the usual exit rule applies again (spec 2026-11-26-stop-respawn-rm).
 */
export const RESTART_GRACE_MS = 90_000;
/** How old the count of a session's working subagents may be (it stats their files: kept cheap). */
export const AGENTS_TTL_MS = 5000;
/** How often the hub searches again for a transcript that is gone (see relocated). */
const RELOCATE_RETRY_MS = 10_000;
/** For an ended session the wait doubles after each search that finds nothing, up to this. */
const RELOCATE_RETRY_MAX_MS = 60 * 60_000;

export type ProviderOptions = {
  now?: () => number;
  /** For tests: whether a pid runs and is still claude. Default: createClaudeProcessCheck (src/hooks/parentClaude.ts). */
  isAlive?: (pid: number) => boolean;
};

type Entry = { reader: TranscriptReader; read: boolean; /** Ids already sent by the reader this one replaced. */ seen?: Set<string> };
type Live = { list: LiveSession[]; ok: boolean; fresh: boolean };

export class ClaudeCodeProvider implements Provider {
  private readers = new Map<string, Entry>(); // active sessions only
  private pending = new Map<string, ChatEvent[]>(); // read but not yet emitted by poll
  private lastEvents = new Map<string, ChatEvent | undefined>(); // disconnected sessions
  private lastModels = new Map<string, string | undefined>(); // disconnected sessions
  private misses = new Map<string, { connectedAt: string; count: number }>();
  /** Sessions being restarted (`claude respawn`): until when their absence is not an exit. */
  private restarting = new Map<string, number>();
  private liveCache: { at: number; value: LiveSession[] } | null = null;
  private agentCounts = new Map<string, { at: number; n: number }>();
  /** Per session: when the last search for its moved transcript ran, and how long to wait before the next. */
  private relocateTries = new Map<string, { at: number; wait: number }>();
  private lastGood: LiveSession[] | null = null;
  private lastSignature: string | null = null;
  private readonly now: () => number;
  private readonly alive: (pid: number) => boolean;

  constructor(
    private readonly listLive: () => Promise<LiveSession[] | null> = queryLiveSessions,
    opts: ProviderOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.alive = opts.isAlive ?? createClaudeProcessCheck();
  }

  private async live(force = false, ttl = LIVE_TTL_MS): Promise<Live> {
    const t = this.now();
    if (!force && this.liveCache && t >= this.liveCache.at && t - this.liveCache.at < ttl) {
      return { list: this.liveCache.value, ok: true, fresh: false };
    }
    const value = await this.listLive();
    if (value === null) return { list: this.lastGood ?? [], ok: false, fresh: false }; // never cache a failure
    this.liveCache = { at: t, value };
    this.lastGood = value;
    return { list: value, ok: true, fresh: true };
  }

  /** Cached reader of an active session; replaced when its transcript (resume) or keys change. */
  private entry(reg: Registration): Entry {
    const sid = reg.sessionId;
    const keys = trustedKeys(reg);
    let e = this.readers.get(sid);
    let seen: Set<string> | undefined;
    if (e && (e.reader.path !== reg.transcriptPath || (e.reader.keys ?? []).join() !== keys.join())) {
      // Same keys, new path: the transcript moved (a worktree) or the session resumed. Events already sent
      // are not sent again (they would come back as unread); the pending ones still go out.
      if ((e.reader.keys ?? []).join() === keys.join()) seen = new Set(e.reader.all().map((ev) => ev.id));
      else this.pending.delete(sid);
      this.readers.delete(sid);
      e = undefined;
    }
    if (!e) {
      e = { reader: new TranscriptReader(reg.transcriptPath, keys), read: false, ...(seen ? { seen } : {}) };
      this.readers.set(sid, e);
    }
    return e;
  }

  /** Read new events, buffering them for the next poll so no consumer steals them. */
  private async refresh(sid: string, e: Entry): Promise<void> {
    let evs = await e.reader.readNew();
    e.read = true;
    if (e.seen) {
      const seen = e.seen;
      const pendingIds = new Set((this.pending.get(sid) ?? []).map((ev) => ev.id));
      evs = evs.filter((ev) => !seen.has(ev.id) && !pendingIds.has(ev.id));
      delete e.seen;
    }
    if (evs.length) this.pending.set(sid, [...(this.pending.get(sid) ?? []), ...evs]);
  }

  private async lastEventOf(reg: Registration): Promise<ChatEvent | undefined> {
    const sid = reg.sessionId;
    if (this.lastEvents.has(sid)) return this.lastEvents.get(sid);
    const existing = this.readers.get(sid);
    if (existing) {
      await this.refresh(sid, existing);
      return existing.reader.all().at(-1); // poll evicts and caches it
    }
    const tmp = new TranscriptReader(reg.transcriptPath, trustedKeys(reg));
    await tmp.readNew();
    const last = tmp.all().at(-1);
    this.lastEvents.set(sid, last);
    this.lastModels.set(sid, tmp.model());
    return last;
  }

  private shouldMarkExited(reg: Registration, live: Live): boolean {
    const { sessionId: sid, connectedAt } = reg;
    // `claude agents` only lists sessions of the hub's own Claude config dir (audit S4-U3).
    if (!sameConfigDir(reg)) return false;
    let m = this.misses.get(sid);
    if (!m || m.connectedAt !== connectedAt) {
      m = { connectedAt, count: 0 };
      this.misses.set(sid, m);
    }
    if (!live.ok) return false;
    const until = this.restarting.get(sid);
    if (until !== undefined) {
      if (this.now() < until && !live.list.some((l) => l.sessionId === sid)) {
        m.count = 0;
        return false;
      }
      this.restarting.delete(sid);
    }
    // Claude Code sometimes leaves a session out of `claude agents` for its whole life (its entry in
    // ~/.claude/sessions was never written). Its claude process, known from the hook's parent, still
    // runs and is listed under no other session: it is alive, not exited. Listed under another session
    // id, it was replaced (/clear) and the usual rule applies.
    if (reg.pid !== null && this.alive(reg.pid) && !live.list.some((l) => l.pid === reg.pid)) {
      m.count = 0;
      return false;
    }
    if (live.fresh) m.count++;
    const age = this.now() - (Date.parse(connectedAt) || 0);
    return m.count >= MISSES_TO_EXIT && age > GRACE_MS;
  }

  /**
   * Messages have waited a while for an idle session and no waiter holds a fresh lock: nothing will
   * deliver them until the next turn (a waiter that hit its 24 h budget, or one that died). The app then
   * tells the user to send any prompt in the terminal.
   */
  private async deliveryStalled(sid: string, queued: { createdAt: string }[]): Promise<boolean> {
    const oldest = Math.min(...queued.map((m) => Date.parse(m.createdAt)).filter((n) => !Number.isNaN(n)));
    if (!Number.isFinite(oldest) || this.now() - oldest < STALLED_AFTER_MS) return false;
    try {
      return this.now() - (await fs.stat(paths().waiterLock(sid))).mtimeMs > WAITER_HEARTBEAT_STALE_MS;
    } catch {
      return true; // no lock: no waiter
    }
  }

  /**
   * The registered transcript is gone: Claude Code moved it (a session that entered a worktree writes under
   * <project>--claude-worktrees-<name>). Finds <id>.jsonl in the other project folders of its Claude config
   * dir and records the new path and folder, so reading (and the subagents beside it) goes on. Searched at
   * most every RELOCATE_RETRY_MS per connected session; for an ended one (whose transcript may simply have
   * been deleted) the wait doubles after each miss, up to RELOCATE_RETRY_MAX_MS.
   */
  private async relocated(reg: Registration): Promise<Registration> {
    try {
      await fs.stat(reg.transcriptPath);
      this.relocateTries.delete(reg.sessionId);
      return reg;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return reg;
    }
    const sid = reg.sessionId;
    const t = this.now();
    const last = this.relocateTries.get(sid);
    if (last !== undefined && t >= last.at && t - last.at < last.wait) return reg;
    const wait = !isActive(reg) && last ? Math.min(last.wait * 2, RELOCATE_RETRY_MAX_MS) : RELOCATE_RETRY_MS;
    this.relocateTries.set(sid, { at: t, wait });
    const projects = path.join(reg.configDir ? path.resolve(reg.configDir) : claudeConfigDir(), 'projects');
    const found = await findMovedTranscript(reg.transcriptPath, sid, projects).catch(() => null);
    if (!found) return reg;
    this.relocateTries.delete(sid);
    const cwd = await transcriptCwd(found);
    const patch = { transcriptPath: found, ...(cwd ? { cwd } : {}) };
    const next = await updateRegistration(sid, patch, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {});
    return next ?? { ...reg, ...patch };
  }

  /**
   * The session's transcript does not exist some time after it connected: Claude Code is not writing it
   * (a claude started from a terminal that inherited another session's CLAUDE_CODE_* variables runs as a
   * child session and keeps no transcript). Messages are still delivered, but the app sees neither them nor
   * the replies, so it says why instead of showing them as not delivered.
   */
  private async transcriptMissing(transcriptPath: string, connectedAt: string): Promise<boolean> {
    if (this.now() - (Date.parse(connectedAt) || 0) < TRANSCRIPT_MISSING_AFTER_MS) return false;
    try {
      await fs.stat(transcriptPath);
      return false;
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === 'ENOENT';
    }
  }

  /**
   * A turn ended by Esc or an error fires no Stop hook, so its busy marker stays; with a background task
   * still running, `claude agents` keeps saying busy and the session showed "working" for good. The
   * transcript shows the end: a marker written before it is dropped (one written after is the next turn).
   */
  private async dropEndedBusy(sid: string, endedAt: string): Promise<void> {
    const ended = Date.parse(endedAt);
    if (!Number.isFinite(ended)) return;
    const now = this.now();
    const age = await busyAge(sid, now);
    if (age !== null && now - age < ended) await clearBusy(sid);
  }

  private async dropStaleBusy(sid: string): Promise<void> {
    const age = await busyAge(sid, this.now());
    if (age !== null && age > STALE_BUSY_MS) await clearBusy(sid);
  }

  /**
   * Exit detection on its own, for the hub's background check (no browser needed). Same rules as
   * listSessions: a failed lookup marks nothing; a session is marked exited only after the grace period
   * and 3 fresh lookups in a row that do not list it. Always a fresh lookup (it runs every few minutes).
   * Returns the sessions marked exited.
   */
  async detectExits(): Promise<string[]> {
    const live = await this.live(true);
    if (!live.ok) return [];
    const listed = new Set(live.list.map((l) => l.sessionId));
    const gone: string[] = [];
    for (const reg of await listRegistrations()) {
      const sid = reg.sessionId;
      if (!isActive(reg)) continue;
      if (listed.has(sid)) {
        this.misses.delete(sid);
      } else if (this.shouldMarkExited(reg, live)) {
        await markDisconnected(sid, 'exited');
        this.misses.delete(sid);
        gone.push(sid);
      }
    }
    return gone;
  }

  /** The lookup age to accept now: short while anything may change soon, long when all is idle (see LIVE_IDLE_TTL_MS). */
  private async liveTtl(regs: Registration[]): Promise<number> {
    const last = this.liveCache?.value;
    if (!last) return LIVE_TTL_MS;
    const byId = new Map(last.map((l) => [l.sessionId, l]));
    for (const reg of regs) {
      if (!isActive(reg)) continue;
      const sid = reg.sessionId;
      const l = byId.get(sid);
      // Connected after the last lookup: its first status should not wait for the long TTL.
      if ((Date.parse(reg.connectedAt) || 0) > this.liveCache!.at) return LIVE_TTL_MS;
      if (l) {
        // Waiting, or its claude just exited (Ctrl-D): exit detection needs fresh lookups. A raw `busy`
        // counts only with the hub's turn marker (checked below), as for the state shown: `claude agents`
        // keeps saying busy while a background task (shell, monitor) runs after the turn ended.
        if (l.status === 'waiting' || (reg.pid !== null && !this.alive(reg.pid))) return LIVE_TTL_MS;
      } else if (sameConfigDir(reg) && !(reg.pid !== null && this.alive(reg.pid) && !last.some((x) => x.pid === reg.pid))) {
        return LIVE_TTL_MS;
      }
      if ((await busyAge(sid, this.now())) !== null || (await getWaiting(sid)) || (await getPending(sid))) return LIVE_TTL_MS;
    }
    return LIVE_IDLE_TTL_MS;
  }

  expectRestart(sid: string): void {
    this.restarting.set(sid, this.now() + RESTART_GRACE_MS);
    this.misses.delete(sid);
  }

  async listSessions(): Promise<SessionsResponse> {
    const regs = await listRegistrations();
    const live = await this.live(false, await this.liveTtl(regs));
    const liveById = new Map(live.list.map((l) => [l.sessionId, l]));
    const connected: (SessionView & { _sort: number })[] = [];
    const activeIds = new Set<string>();

    for (let reg of regs) {
      // Removed from the app by the user: hidden until a new /cc registers it again.
      if (isRemoved(reg)) continue;
      reg = await this.relocated(reg);
      const sid = reg.sessionId;
      const l = liveById.get(sid);
      let disconnected = !isActive(reg);
      if (!disconnected) {
        if (l) this.misses.delete(sid);
        else if (this.shouldMarkExited(reg, live)) {
          await markDisconnected(sid, 'exited');
          this.misses.delete(sid);
          disconnected = true;
        }
      }
      if (!disconnected) activeIds.add(sid);

      let lastEvent: ChatEvent | undefined;
      let rawModel: string | undefined;
      let effortCommand: string | undefined;
      let turnEndedAt: string | undefined;
      if (disconnected) {
        lastEvent = await this.lastEventOf(reg);
        rawModel = this.lastModels.get(sid) ?? this.readers.get(sid)?.reader.model();
      } else {
        const e = this.entry(reg);
        if (!e.read) await this.refresh(sid, e);
        lastEvent = e.reader.all().at(-1);
        rawModel = e.reader.model();
        effortCommand = e.reader.effortCommand();
        turnEndedAt = e.reader.turnEndedAt();
      }
      if (turnEndedAt !== undefined) await this.dropEndedBusy(sid, turnEndedAt);

      const waiting = disconnected ? null : await getWaiting(sid);
      const pendingQuestion = disconnected ? null : await getPending(sid);
      // Live status is the source of truth when the lookup succeeded; the waiting file only
      // decides when there is no live data for this session (failed lookup).
      let state: SessionView['state'];
      let waitingKind: SessionView['waitingKind'];
      if (disconnected) state = 'disconnected';
      else if (live.ok && l) {
        // `claude agents` says busy while a background task (shell, monitor) runs after the turn ended: busy
        // needs the hub's turn marker too, otherwise the session is idle.
        state = l.status === 'busy' && !(await isBusy(sid)) ? 'idle' : l.status;
        if (l.status === 'waiting') waitingKind = waiting?.kind ?? 'permission';
      } else if (waiting) {
        state = 'waiting';
        waitingKind = waiting.kind;
      } else state = l?.status ?? 'idle';
      if (pendingQuestion) {
        state = 'waiting';
        waitingKind = 'question';
      }
      if (!disconnected && live.ok && l?.status === 'idle') await this.dropStaleBusy(sid);
      const cwd = l?.cwd ?? reg.cwd;
      const queued = disconnected ? [] : await peek(sid);
      const editing = disconnected ? [] : await peekEditing(sid);
      const originalName = l?.name || path.basename(cwd);
      const custom = await getDisplayName(sid);
      const view: SessionView & { _sort: number } = {
        sessionId: sid,
        name: custom ?? originalName,
        cwd,
        state,
        pendingAppMessageIds: queued.map((m) => m.id),
        pendingAppMessages: queued.map(({ id, text, createdAt }) => ({ id, text, createdAt })),
        _sort: Date.parse(reg.connectedAt) || 0,
      };
      if (custom) view.originalName = originalName;
      if (await isPinned(sid)) view.pinned = true;
      if (waitingKind) view.waitingKind = waitingKind;
      if (pendingQuestion) view.pendingQuestion = pendingQuestion;
      // Messages in edit are held back: shown (so a reload can send or put them back), never counted as stalled.
      if (editing.length > 0) view.editingAppMessages = editing.map(({ id, text, createdAt }) => ({ id, text, createdAt }));
      if (state === 'idle' && (await this.deliveryStalled(sid, queued))) view.deliveryStalled = true;
      if (!disconnected && (await this.transcriptMissing(reg.transcriptPath, reg.connectedAt))) view.transcriptMissing = true;
      const unsigned = disconnected ? 0 : await countUnsigned(sid);
      if (unsigned > 0) view.undeliveredUnsigned = unsigned;
      if (lastEvent) view.lastEvent = lastEvent;
      const branch = await readGitBranch(cwd);
      if (branch) view.branch = branch;
      if (rawModel) view.model = shortModel(rawModel);
      const effort = effortCommand ?? (await getEffort(sid));
      if (effort) view.effort = effort;
      const mode = await getMode(sid);
      if (mode && !disconnected) view.mode = mode; // a stale mode would mislead
      const background = await getBackground(sid);
      if (background) view.background = background;
      if (!disconnected && reg.version) view.pluginVersion = reg.version;
      const claudeVersion = disconnected ? undefined : this.readers.get(sid)?.reader.claudeVersion();
      if (claudeVersion) view.claudeVersion = claudeVersion;
      if (!disconnected && l?.bgId) view.bgId = l.bgId;
      const ctx = disconnected ? undefined : this.readers.get(sid)?.reader.context();
      if (ctx?.tokens !== undefined) {
        const { size, exact } = contextWindowSize(rawModel, ctx.tokens, await getContextWindow(sid));
        view.context = { used: ctx.tokens, size, ...(exact ? { exact: true as const } : {}), ...(ctx.lastCompactAt ? { lastCompactAt: ctx.lastCompactAt } : {}) };
      }
      if (!disconnected) {
        const n = await this.agentsWorking(reg);
        if (n > 0) view.agentsWorking = n;
      }
      Object.assign(view, resumeView(sid, disconnected ? null : reg.connectedAt, this.now()));
      connected.push(view);
    }

    connected.sort((a, b) => {
      const ta = a.lastEvent ? Date.parse(a.lastEvent.ts) : NaN;
      const tb = b.lastEvent ? Date.parse(b.lastEvent.ts) : NaN;
      const ha = !Number.isNaN(ta);
      const hb = !Number.isNaN(tb);
      if (ha && hb) return tb - ta;
      if (ha) return -1;
      if (hb) return 1;
      return b._sort - a._sort;
    });

    const others = live.list.filter((l) => l.kind === 'interactive' && !activeIds.has(l.sessionId));
    const usage = await readUsage();
    const missing = (this.listLive as Partial<{ claudeMissing(): boolean }>).claudeMissing?.() === true;
    return { connected: connected.map(({ _sort, ...v }) => v), others, hubVersion: VERSION, ...(usage ? { usage } : {}), ...(missing ? { claudeMissing: true as const } : {}) };
  }

  /**
   * Subagents of an active session still working (spec 2026-11-26-side-panel): not finished, with a new line
   * in their transcript in the last STALE_MS (an orphan never holds the state). Looked up at most every
   * AGENTS_TTL_MS per session.
   */
  private async agentsWorking(reg: Registration): Promise<number> {
    const t = this.now();
    const c = this.agentCounts.get(reg.sessionId);
    if (c && t >= c.at && t - c.at < AGENTS_TTL_MS) return c.n;
    const n = await runningSubagents(subagentsDir(reg.transcriptPath, reg.sessionId), this.now).catch(() => 0);
    this.agentCounts.set(reg.sessionId, { at: t, n });
    return n;
  }

  async events(sid: string, opts: { diffs?: boolean } = {}): Promise<ChatEvent[]> {
    const found = await getRegistration(sid);
    if (!found) return [];
    const reg = await this.relocated(found);
    if (!isActive(reg)) {
      const tmp = new TranscriptReader(reg.transcriptPath, trustedKeys(reg), opts); // not cached: bounded memory
      await tmp.readNew();
      return tmp.all();
    }
    const e = this.entry(reg);
    await this.refresh(sid, e);
    return e.reader.all();
  }

  async poll(): Promise<ProviderChange[]> {
    const changes: ProviderChange[] = [];
    const regs = await listRegistrations();
    const known = new Set(regs.map((r) => r.sessionId));
    for (const r of regs) {
      const sid = r.sessionId;
      if (isActive(r)) {
        await this.refresh(sid, this.entry(await this.relocated(r)));
      } else if (this.readers.has(sid)) {
        // final read of a just-disconnected session, then evict its reader
        const e = this.readers.get(sid)!;
        await this.refresh(sid, e);
        this.lastEvents.set(sid, e.reader.all().at(-1));
        this.lastModels.set(sid, e.reader.model());
        this.readers.delete(sid);
      } else {
        this.pending.delete(sid);
        continue;
      }
      const events = this.pending.get(sid);
      this.pending.delete(sid);
      if (events?.length) changes.push({ type: 'events', sessionId: sid, events });
    }
    for (const m of [this.readers, this.pending, this.lastEvents, this.lastModels, this.misses, this.agentCounts, this.relocateTries] as Map<string, unknown>[]) {
      for (const sid of [...m.keys()]) if (!known.has(sid)) m.delete(sid);
    }
    // A restart mark ends with its grace, whether or not the session ever left the list.
    for (const [sid, until] of [...this.restarting]) if (!known.has(sid) || this.now() >= until) this.restarting.delete(sid);

    const { connected, others, usage } = await this.listSessions();
    const signature = JSON.stringify({
      others,
      // updatedAt left out: an unchanged value refreshed every minute is not a change worth a refetch.
      usage: usage ? [usage.fiveHour ?? null, usage.sevenDay ?? null] : null,
      connected: connected.map((s) => [
        s.sessionId,
        s.state,
        s.waitingKind ?? null,
        s.pendingQuestion?.toolUseId ?? null,
        s.name,
        s.originalName ?? null,
        s.lastEvent?.id ?? null,
        s.pendingAppMessageIds,
        (s.editingAppMessages ?? []).map((m) => m.id),
        s.deliveryStalled ?? false,
        s.transcriptMissing ?? false,
        s.undeliveredUnsigned ?? 0,
        s.branch ?? null,
        s.model ?? null,
        s.effort ?? null,
        s.mode ?? null,
        s.background ?? null,
        s.pinned ?? false,
        s.bgId ?? null,
        s.context ?? null,
        s.resuming ?? false,
        s.resumeError ?? null,
        s.agentsWorking ?? 0,
      ]),
    });
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      changes.push({ type: 'sessions' });
    }
    return changes;
  }

  async send(sid: string, text: string): Promise<{ id: string }> {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) throw new SessionDisconnectedError(sid);
    assertSameProtocol(reg);
    const msg = await enqueue(sid, text);
    const again = await getRegistration(sid);
    if (!again || !isActive(again)) {
      // Disconnected while enqueuing: take the message back so it is not delivered to a later session.
      const dir = paths().inboxDir(sid);
      try {
        for (const n of await fs.readdir(dir)) if (n.endsWith(`-${msg.id}.msg`)) await fs.rm(path.join(dir, n), { force: true });
      } catch {
        /* inbox already gone */
      }
      throw new SessionDisconnectedError(sid);
    }
    return { id: msg.id };
  }

  /** One edit, cancel, restore or resend at a time per session (two tabs acting on the same message). */
  private queueOps = new Map<string, Promise<unknown>>();
  private serial<T>(sid: string, op: () => Promise<T>): Promise<T> {
    const prev = this.queueOps.get(sid) ?? Promise.resolve();
    const next = prev.then(op, op);
    const tail = next.catch(() => {});
    this.queueOps.set(sid, tail);
    void tail.then(() => {
      if (this.queueOps.get(sid) === tail) this.queueOps.delete(sid);
    });
    return next;
  }

  /** Takes queued message `id` out of delivery for an edit (spec 2026-12-01-queue-edit). 'gone': delivered first. */
  editQueued(sid: string, id: string): Promise<QueueResult<InboxMessage>> {
    return this.serial(sid, () => beginEdit(sid, id));
  }

  /** Removes queued (or in edit) message `id`. 'gone': delivered first. */
  cancelQueued(sid: string, id: string): Promise<QueueResult> {
    return this.serial(sid, () => cancelQueued(sid, id));
  }

  /** Puts message `id` back in the queue unchanged. 'gone': it is no longer in edit. */
  restoreQueued(sid: string, id: string): Promise<QueueResult> {
    return this.serial(sid, () => restoreEdited(sid, id));
  }

  /** Queues message `id` again with the edited text, at its old place. Only for a connected session, like send. */
  async resendQueued(sid: string, id: string, text: string): Promise<QueueResult<InboxMessage>> {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) throw new SessionDisconnectedError(sid);
    assertSameProtocol(reg);
    return this.serial(sid, () => resendEdited(sid, id, text));
  }
}
