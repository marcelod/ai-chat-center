import { isPinned } from '../core/pins.js';
import { getDisplayName } from '../core/names.js';
import { branchOfHead, gitHeadFile } from '../core/gitBranch.js';
import { getSessionMeta, shortModel } from '../core/meta.js';
import { contextWindowSize } from '../shared/context.js';
import { readUsage, statuslineDetached } from '../core/usage.js';
import { getBackground } from '../core/background.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ChatEvent, LiveSession, OtherSession, ProviderChange, SessionsResponse, SessionView } from '../shared/types.js';
import { claudeConfigDir, getRegistration, isActive, isRemoved, listRegistrations, markDisconnected, sameConfigDir, trustedKeys, type Registration } from '../core/registry.js';
import { busyAge, busySince, clearBusy } from '../core/busy.js';
import { beginEdit, cancelQueued, enqueue, inboxState, markNow, NOW_MARK, restoreEdited, resendEdited, type InboxMessage, type QueueResult } from '../core/inbox.js';
import { getPending } from '../core/questions.js';
import { getWaiting } from '../core/waiting.js';
import { paths } from '../core/paths.js';
import { runningSubagents, subagentsDir } from './subagents.js';
import { TranscriptReader } from './transcript/reader.js';
import { FileCache } from './fileCache.js';
import { queryLiveSessions, type LiveList } from './status.js';
import { LIVE_IDLE_TTL_MS, LIVE_TTL_MS, LiveCache } from './liveCache.js';
import { ExitTracker } from './exitDetection.js';
import { TranscriptLocator, type Located } from './transcriptLocation.js';
import { TranscriptState } from './transcriptState.js';
import { VERSION } from '../core/version.js';
import { SessionDisconnectedError, assertSameProtocol, type Provider } from './providerApi.js';
import { createClaudeProcessCheck } from '../hooks/parentClaude.js';
import { resumeView } from './resumeState.js';
import { currentSuggestion } from './nextSuggestion.js';

/** Epoch ms of the last user message among the events (the turn a suggestion must be newer than). */
function lastUserTime(events: readonly ChatEvent[]): number | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!;
    if (ev.kind !== 'user') continue;
    const t = Date.parse(ev.ts);
    if (Number.isFinite(t)) return t;
  }
  return undefined;
}

export type { LiveSession, SessionView, ProviderChange };

export type { Provider } from './providerApi.js';
export { LIVE_CHANGE_MS } from './liveCache.js';
export { RESTART_GRACE_MS } from './exitDetection.js';
export { SessionDisconnectedError, SessionProtocolError, assertSameProtocol } from './providerApi.js';

/** A busy marker this old while the session is idle was left by a turn that ended without Stop (interrupt). */
const STALE_BUSY_MS = 10_000;
/** A waiter refreshes its lock every 10 s: a lock older than this has no live waiter behind it. */
const WAITER_HEARTBEAT_STALE_MS = 30_000;
/** Queued this long for an idle session with no live waiter: delivery is stalled (see deliveryStalled). */
const STALLED_AFTER_MS = 15_000;
/** How old the count of a session's working subagents may be (it stats their files: kept cheap). */
export const AGENTS_TTL_MS = 5000;
/** How long the HEAD file found for a folder is reused before the folder is searched again (its content is checked every time). */
const GIT_HEAD_TTL_MS = 10_000;
/**
 * How long GET /api/sessions may answer with the list the last poll built (one poll every 0.5 s while the app
 * is open) instead of building it again: the app asks right after a poll said the list changed.
 */
export const SNAPSHOT_MS = 1000;

export type ProviderOptions = {
  now?: () => number;
  /** For tests: whether a pid runs and is still claude. Default: createClaudeProcessCheck (src/hooks/parentClaude.ts). */
  isAlive?: (pid: number) => boolean;
  /** The hub log (one line when the state file cache turns itself off, see FileCache). */
  log?: (msg: string) => void;
};


export class ClaudeCodeProvider implements Provider {
  /** The transcripts read so far. */
  private readonly transcripts = new TranscriptState();
  /** Sessions being restarted (`claude respawn`): until when their absence is not an exit (kept by `exits`). */
  private readonly restarting = new Map<string, number>();
  private readonly exits: ExitTracker;
  /** Where each transcript is (moved by a worktree, or never written). */
  private readonly locator: TranscriptLocator;
  /** The `claude agents` lookup. */
  private readonly lives: LiveCache;
  private agentCounts = new Map<string, { at: number; n: number }>();
  private lastSignature: string | null = null;
  /** The small state files, read again only when they change. */
  private readonly files: FileCache;
  /** The last list built, for GET /api/sessions (see SNAPSHOT_MS). */
  private snapshot: { at: number; value: SessionsResponse } | null = null;
  /** Bumped by invalidateSessions: a list whose build started before is not kept as the snapshot. */
  private snapshotGen = 0;
  /** Per folder: its git HEAD file, found at `at` (see branch). */
  private gitHeads = new Map<string, { at: number; head: string | null }>();
  private readonly now: () => number;
  private readonly alive: (pid: number) => boolean;

  constructor(listLive: () => Promise<LiveList | null> = queryLiveSessions, opts: ProviderOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.alive = opts.isAlive ?? createClaudeProcessCheck();
    this.lives = new LiveCache(listLive, this.now);
    this.exits = new ExitTracker(this.now, this.alive, this.restarting);
    this.locator = new TranscriptLocator(this.now);
    const log = opts.log;
    this.files = new FileCache(Date.now, undefined, (file) => log?.(`state file changed without a new file time (${path.basename(file)}): file cache off`));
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
   * The git branch of `cwd`. Finding the HEAD file walks up the folders (a stat each, plus the `.git` file
   * of a worktree): done every GIT_HEAD_TTL_MS. The HEAD file itself is checked on every build, so a
   * checkout shows at once.
   */
  private async branch(cwd: string): Promise<string | null> {
    const t = this.now();
    let g = this.gitHeads.get(cwd);
    if (!g || t < g.at || t - g.at >= GIT_HEAD_TTL_MS) {
      g = { at: t, head: await gitHeadFile(cwd, this.files) };
      if (this.gitHeads.size > 500) this.gitHeads.clear();
      this.gitHeads.set(cwd, g);
    }
    if (g.head === null) return null;
    const branch = await branchOfHead(g.head, this.files);
    if (branch === null) this.gitHeads.delete(cwd); // HEAD gone (worktree removed): search again next time
    return branch;
  }

  /** The turn marker's age (busy.ts), null when absent; its folder's listing spares a failed stat per idle session. */
  private async busyAge(sid: string): Promise<number | null> {
    const at = await this.busyStart(sid);
    return at === null ? null : this.now() - at;
  }

  /** When the turn marker was written (epoch ms), null when absent; one stat, as busyAge. */
  private async busyStart(sid: string): Promise<number | null> {
    return (await this.files.has(paths().busyFile(sid))) ? busySince(sid) : null;
  }

  /**
   * A turn ended by Esc or an error fires no Stop hook, so its busy marker stays; with a background task
   * still running, `claude agents` keeps saying busy and the session showed "working" for good. The
   * transcript shows the end: a marker written before it is dropped (one written after is the next turn).
   * `age`: the marker's age just read (null: none). Returns the age left (null once dropped).
   */
  private async dropEndedBusy(sid: string, endedAt: string, age: number | null): Promise<number | null> {
    const ended = Date.parse(endedAt);
    if (!Number.isFinite(ended) || age === null) return age;
    if (this.now() - age < ended) {
      await clearBusy(sid);
      return null;
    }
    return age;
  }

  /** `age`: the marker's age read earlier in the cycle; checked again right before the drop (a new turn may have begun). */
  private async dropStaleBusy(sid: string, age: number | null): Promise<void> {
    if (age === null || age <= STALE_BUSY_MS) return;
    const now = await busyAge(sid, this.now());
    if (now !== null && now > STALE_BUSY_MS) await clearBusy(sid);
  }

  /**
   * Exit detection on its own, for the hub's background check (no browser needed). Same rules as
   * listSessions: a failed lookup marks nothing; a session is marked exited only after the grace period
   * and 3 fresh lookups in a row that do not list it. Always a fresh lookup (it runs every few minutes).
   * Returns the sessions marked exited.
   */
  async detectExits(): Promise<string[]> {
    const live = await this.lives.live(true);
    if (!live.ok) return [];
    const listed = new Set(live.list.map((l) => l.sessionId));
    const gone: string[] = [];
    for (const reg of await listRegistrations()) {
      const sid = reg.sessionId;
      if (!isActive(reg)) continue;
      if (listed.has(sid)) {
        this.exits.forget(sid);
      } else if (this.exits.shouldMarkExited(reg, live)) {
        await markDisconnected(sid, 'exited');
        this.exits.forget(sid);
        gone.push(sid);
      }
    }
    return gone;
  }

  /** The lookup age to accept now: short while anything may change soon, long when all is idle (see LIVE_IDLE_TTL_MS). */
  private async liveTtl(regs: Registration[]): Promise<number> {
    const cached = this.lives.cached();
    const last = cached?.value;
    if (!last || this.lives.changing()) return LIVE_TTL_MS;
    const byId = new Map(last.map((l) => [l.sessionId, l]));
    for (const reg of regs) {
      if (!isActive(reg)) continue;
      const sid = reg.sessionId;
      const l = byId.get(sid);
      // Connected after the last lookup: its first status should not wait for the long TTL.
      if ((Date.parse(reg.connectedAt) || 0) > cached!.at) return LIVE_TTL_MS;
      if (l) {
        // Waiting, or its claude just exited (Ctrl-D): exit detection needs fresh lookups. A raw `busy`
        // counts only with the hub's turn marker (checked below), as for the state shown: `claude agents`
        // keeps saying busy while a background task (shell, monitor) runs after the turn ended.
        if (l.status === 'waiting' || (reg.pid !== null && !this.alive(reg.pid))) return LIVE_TTL_MS;
      } else if (sameConfigDir(reg) && !(reg.pid !== null && this.alive(reg.pid) && !last.some((x) => x.pid === reg.pid))) {
        return LIVE_TTL_MS;
      }
      if ((await this.busyAge(sid)) !== null || (await getWaiting(sid, this.files)) || (await getPending(sid, this.files))) return LIVE_TTL_MS;
    }
    return LIVE_IDLE_TTL_MS;
  }

  expectLiveChange(): void {
    this.lives.expectChange();
    this.invalidateSessions();
  }

  expectRestart(sid: string): void {
    this.exits.expectRestart(sid);
  }

  async listSessions(): Promise<SessionsResponse> {
    return this.buildList(await listRegistrations(this.files));
  }

  async currentSessions(): Promise<SessionsResponse> {
    const s = this.snapshot;
    const t = this.now();
    if (s && t >= s.at && t - s.at < SNAPSHOT_MS) return s.value;
    return this.listSessions();
  }

  invalidateSessions(): void {
    this.snapshotGen++;
    this.snapshot = null;
  }

  /**
   * The session list from registrations already read. `located`: the moved-transcript check poll() already
   * made for the active ones this cycle (spec 2026-12-01-perf-hub: one build and one check per cycle).
   */
  private async buildList(regs: Registration[], located: Map<string, Located> = new Map()): Promise<SessionsResponse> {
    const gen = this.snapshotGen;
    try {
      return await this.build(regs, located, gen);
    } finally {
      this.files.sweep();
    }
  }

  private async build(regs: Registration[], located: Map<string, Located>, gen: number): Promise<SessionsResponse> {
    const live = await this.lives.live(false, await this.liveTtl(regs));
    // The lookup may have taken a while: markers and queues are looked at anew from here.
    this.files.forgetListings();
    const liveById = new Map(live.list.map((l) => [l.sessionId, l]));
    const parkedIds = new Set(live.parked.map((p) => p.sessionId));
    const connected: (SessionView & { _sort: number })[] = [];
    const activeIds = new Set<string>();

    for (let reg of regs) {
      // Removed from the app by the user: hidden until a new /cc registers it again.
      if (isRemoved(reg)) continue;
      const loc = located.get(reg.sessionId) ?? (await this.locator.locate(reg));
      reg = loc.reg;
      const sid = reg.sessionId;
      const l = liveById.get(sid);
      let disconnected = !isActive(reg);
      if (!disconnected) {
        if (l) this.exits.forget(sid);
        else if (this.exits.shouldMarkExited(reg, live)) {
          await markDisconnected(sid, 'exited');
          this.exits.forget(sid);
          disconnected = true;
        }
      }
      if (!disconnected) activeIds.add(sid);

      let lastEvent: ChatEvent | undefined;
      let rawModel: string | undefined;
      let effortCommand: string | undefined;
      let turnEndedAt: string | undefined;
      let lastUserAt: number | undefined;
      let unrecognized: boolean;
      if (disconnected) {
        lastEvent = await this.transcripts.lastEventOf(reg);
        rawModel = this.transcripts.endedModel(sid);
        unrecognized = this.transcripts.endedUnrecognized(sid);
      } else {
        const e = this.transcripts.entry(reg);
        if (!e.read) await this.transcripts.refresh(sid, e);
        lastEvent = e.reader.all().at(-1);
        rawModel = e.reader.model();
        effortCommand = e.reader.effortCommand();
        turnEndedAt = e.reader.turnEndedAt();
        // Read from its end, the conversation's last user message may be in the unread part: then it is older
        // than that part, and a suggestion counts only when newer than its start (none shown rather than a stale one).
        lastUserAt = lastUserTime(e.reader.all()) ?? e.reader.unreadBefore();
        unrecognized = e.reader.unrecognized();
      }
      // The turn marker, read once for the three uses below.
      const busyAt = disconnected ? null : await this.busyStart(sid);
      let busy = busyAt === null ? null : this.now() - busyAt;
      if (turnEndedAt !== undefined) busy = await this.dropEndedBusy(sid, turnEndedAt, busy);

      const waiting = disconnected ? null : await getWaiting(sid, this.files);
      const pendingQuestion = disconnected ? null : await getPending(sid, this.files);
      // Live status is the source of truth when the lookup succeeded; the waiting file only
      // decides when there is no live data for this session (failed lookup).
      let state: SessionView['state'];
      let waitingKind: SessionView['waitingKind'];
      if (disconnected) state = 'disconnected';
      else if (live.ok && l) {
        // `claude agents` says busy while a background task (shell, monitor) runs after the turn ended: busy
        // needs the hub's turn marker too, otherwise the session is idle.
        state = l.status === 'busy' && busy === null ? 'idle' : l.status;
        if (l.status === 'waiting') waitingKind = waiting?.kind ?? 'permission';
      } else if (waiting) {
        state = 'waiting';
        waitingKind = waiting.kind;
      } else state = l?.status ?? 'idle';
      if (pendingQuestion) {
        state = 'waiting';
        waitingKind = 'question';
      }
      if (!disconnected && live.ok && l?.status === 'idle') await this.dropStaleBusy(sid, busy);
      const cwd = l?.cwd ?? reg.cwd;
      const inbox = disconnected ? { queued: [], editing: [], unsigned: 0 } : await inboxState(sid, this.files);
      const { queued, editing } = inbox;
      const originalName = l?.name || path.basename(cwd);
      const custom = await getDisplayName(sid, this.files);
      const view: SessionView & { _sort: number } = {
        sessionId: sid,
        name: custom ?? originalName,
        cwd,
        state,
        pendingAppMessageIds: queued.map((m) => m.id),
        pendingAppMessages: queued.map(({ id, text, createdAt, now }) => ({ id, text, createdAt, ...(now ? { now } : {}) })),
        _sort: Date.parse(reg.connectedAt) || 0,
      };
      if (custom) view.originalName = originalName;
      if (await isPinned(sid, this.files)) view.pinned = true;
      if (waitingKind) view.waitingKind = waitingKind;
      // Claude Code's "Needs input" (spec 2026-12-02-overview-panel): only for an idle background session. Its
      // `busy` wins over `blocked` (a shell still runs after a turn that ended with a question): working, as on
      // the `claude agents` screen. A session stopped at `blocked` (no process) waits too, connected or ended.
      if (state === 'idle' && l?.kind === 'background' && l.state === 'blocked' && l.status === 'idle') view.needsInput = true;
      if (!l && parkedIds.has(sid) && (state === 'idle' || state === 'disconnected')) view.needsInput = true;
      if (state === 'idle' && live.ok && l?.status === 'busy') view.liveBusy = true;
      // Whole seconds: the value stays the same from one build to the next until a new turn rewrites the marker.
      if (state === 'busy' && busy !== null && busyAt !== null) view.busySince = new Date(Math.floor(busyAt / 1000) * 1000).toISOString();
      if (pendingQuestion) view.pendingQuestion = pendingQuestion;
      // Messages in edit are held back: shown (so a reload can send or put them back), never counted as stalled.
      if (editing.length > 0) view.editingAppMessages = editing.map(({ id, text, createdAt }) => ({ id, text, createdAt }));
      if (state === 'idle' && (await this.deliveryStalled(sid, queued))) view.deliveryStalled = true;
      if (!disconnected && this.locator.transcriptMissing(loc.exists, reg.connectedAt)) view.transcriptMissing = true;
      else if (unrecognized) view.transcriptUnrecognized = true;
      if (inbox.unsigned > 0) view.undeliveredUnsigned = inbox.unsigned;
      if (lastEvent) view.lastEvent = lastEvent;
      const branch = await this.branch(cwd);
      if (branch) view.branch = branch;
      if (rawModel) view.model = shortModel(rawModel);
      const meta = await getSessionMeta(sid, this.files);
      const effort = effortCommand ?? meta.effort;
      if (effort) view.effort = effort;
      if (meta.mode && !disconnected) view.mode = meta.mode; // a stale mode would mislead
      const background = await getBackground(sid, this.files);
      if (background) view.background = background;
      if (!disconnected && reg.version) view.pluginVersion = reg.version;
      const claudeVersion = disconnected ? undefined : this.transcripts.reader(sid)?.claudeVersion();
      if (claudeVersion) view.claudeVersion = claudeVersion;
      if (!disconnected && l?.bgId) view.bgId = l.bgId;
      const ctx = disconnected ? undefined : this.transcripts.reader(sid)?.context();
      if (ctx?.tokens !== undefined) {
        const { size, exact } = contextWindowSize(rawModel, ctx.tokens, meta.contextWindow);
        view.context = { used: ctx.tokens, size, ...(exact ? { exact: true as const } : {}), ...(ctx.lastCompactAt ? { lastCompactAt: ctx.lastCompactAt } : {}) };
      }
      if (!disconnected) {
        const n = await this.agentsWorking(reg);
        if (n > 0) view.agentsWorking = n;
      }
      if (state === 'idle' && queued.length === 0 && editing.length === 0) {
        const configDir = reg.configDir ? path.resolve(reg.configDir) : claudeConfigDir();
        const suggestion = await currentSuggestion({ sessionId: sid, lastUserAt, configDir, ...(view.bgId ? { bgId: view.bgId } : {}) }, this.files);
        if (suggestion) view.suggestion = suggestion;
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

    // Running sessions not connected, both kinds (the overview panel shows the background ones too; the list
    // keeps its interactive-only section). Then the background ones stopped at "Needs input" (no process) that
    // the app does not already list, connected or ended.
    const shown = new Set(connected.map((s) => s.sessionId));
    const others: OtherSession[] = [...live.list.filter((l) => !activeIds.has(l.sessionId)), ...live.parked.filter((p) => !shown.has(p.sessionId))];
    const recorded = await readUsage(this.files);
    const usage = recorded && (await statuslineDetached(path.join(claudeConfigDir(), 'settings.json'), this.files)) ? { ...recorded, detached: true } : recorded;
    const missing = this.lives.claudeMissing();
    const value: SessionsResponse = { connected: connected.map(({ _sort, ...v }) => v), others, hubVersion: VERSION, ...(usage ? { usage } : {}), ...(missing ? { claudeMissing: true as const } : {}) };
    if (gen === this.snapshotGen) this.snapshot = { at: this.now(), value };
    return value;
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
    const reg = await this.locator.relocated(found);
    if (!isActive(reg)) {
      const tmp = new TranscriptReader(reg.transcriptPath, trustedKeys(reg), opts); // not cached: bounded memory
      await tmp.readNew();
      return tmp.all();
    }
    const e = this.transcripts.entry(reg);
    await this.transcripts.refresh(sid, e);
    // Opened (or searched): the rest of a conversation read from its end. The cached reader then keeps every
    // event, as before, and search reuses them on each query.
    if (e.reader.headUnread()) await e.reader.readAll();
    return e.reader.all();
  }

  async poll(): Promise<ProviderChange[]> {
    const changes: ProviderChange[] = [];
    const regs = await listRegistrations(this.files);
    const known = new Set(regs.map((r) => r.sessionId));
    const located = new Map<string, Located>();
    for (const r of regs) {
      const sid = r.sessionId;
      if (isActive(r)) {
        const loc = await this.locator.locate(r);
        located.set(sid, loc);
        await this.transcripts.refresh(sid, this.transcripts.entry(loc.reg));
      } else if (!(await this.transcripts.evict(sid))) {
        this.transcripts.takePending(sid);
        continue;
      }
      const events = this.transcripts.takePending(sid);
      if (events?.length) changes.push({ type: 'events', sessionId: sid, events });
    }
    this.transcripts.prune(known);
    for (const m of [this.agentCounts] as Map<string, unknown>[]) {
      for (const sid of [...m.keys()]) if (!known.has(sid)) m.delete(sid);
    }
    this.exits.prune(known);
    this.locator.prune(known);

    const { connected, others, usage } = await this.buildList(regs, located);
    const signature = JSON.stringify({
      others,
      // updatedAt left out: an unchanged value refreshed every minute is not a change worth a refetch.
      usage: usage ? [usage.fiveHour ?? null, usage.sevenDay ?? null] : null,
      connected: connected.map((s) => [
        s.sessionId,
        s.state,
        s.waitingKind ?? null,
        s.needsInput ?? false,
        s.liveBusy ?? false,
        s.busySince ?? null,
        s.pendingQuestion?.toolUseId ?? null,
        s.name,
        s.originalName ?? null,
        s.lastEvent?.id ?? null,
        s.pendingAppMessageIds,
        (s.pendingAppMessages ?? []).filter((m) => m.now).map((m) => m.id),
        (s.editingAppMessages ?? []).map((m) => m.id),
        s.deliveryStalled ?? false,
        s.transcriptMissing ?? false,
        s.transcriptUnrecognized ?? false,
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
        s.suggestion ?? null,
      ]),
    });
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      changes.push({ type: 'sessions' });
    }
    return changes;
  }

  async send(sid: string, text: string, opts: { now?: boolean } = {}): Promise<{ id: string }> {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) throw new SessionDisconnectedError(sid);
    assertSameProtocol(reg);
    const msg = await enqueue(sid, text, { now: opts.now === true });
    const again = await getRegistration(sid);
    if (!again || !isActive(again)) {
      // Disconnected while enqueuing: take the message back so it is not delivered to a later session.
      const dir = paths().inboxDir(sid);
      try {
        for (const n of await fs.readdir(dir)) {
          if (n.endsWith(`-${msg.id}.msg`) || n.endsWith(`-${msg.id}.msg${NOW_MARK}`)) await fs.rm(path.join(dir, n), { force: true });
        }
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
  async resendQueued(sid: string, id: string, text: string, opts: { now?: boolean } = {}): Promise<QueueResult<InboxMessage>> {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) throw new SessionDisconnectedError(sid);
    assertSameProtocol(reg);
    return this.serial(sid, () => resendEdited(sid, id, text, { now: opts.now === true }));
  }

  /**
   * Marks queued message `id` "send now" (spec 2026-12-02-send-now): the waiter delivers it into the running
   * turn. 'gone': delivered (or being delivered) first; 'editing': in edit.
   */
  sendQueuedNow(sid: string, id: string): Promise<QueueResult> {
    return this.serial(sid, () => markNow(sid, id));
  }
}
