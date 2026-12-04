import { isPinned } from '../core/pins.js';
import { getDisplayName } from '../core/names.js';
import { branchOfHead, gitHeadFile } from '../core/gitBranch.js';
import { getSessionMeta, shortModel } from '../core/meta.js';
import { contextWindowSize } from '../shared/context.js';
import { readUsage, statuslineDetached } from '../core/usage.js';
import { getBackground } from '../core/background.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ChatEvent, LiveSession, OtherSession, ParkedSession, ProviderChange, SessionsResponse, SessionView } from '../shared/types.js';
import { claudeConfigDir, getRegistration, isActive, isRemoved, listRegistrations, markDisconnected, sameConfigDir, trustedKeys, updateRegistration, type Registration } from '../core/registry.js';
import { findMovedTranscript, transcriptCwd } from './relocateTranscript.js';
import { busyAge, busySince, clearBusy } from '../core/busy.js';
import { beginEdit, cancelQueued, enqueue, inboxState, markNow, NOW_MARK, restoreEdited, resendEdited, type InboxMessage, type QueueResult } from '../core/inbox.js';
import { getPending } from '../core/questions.js';
import { getWaiting } from '../core/waiting.js';
import { paths } from '../core/paths.js';
import { runningSubagents, subagentsDir } from './subagents.js';
import { TranscriptReader } from './transcript/reader.js';
import { readTranscriptTail, TAIL_BYTES } from './transcript/tail.js';
import { FileCache } from './fileCache.js';
import { queryLiveSessions, type LiveList } from './status.js';
import { PROTOCOL, VERSION } from '../core/version.js';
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

export interface Provider {
  listSessions(): Promise<{ connected: SessionView[]; others: OtherSession[] }>;
  /** The list the last poll built while it is recent, else a new one (GET /api/sessions; spec 2026-12-01-perf-hub). */
  currentSessions?(): Promise<{ connected: SessionView[]; others: OtherSession[] }>;
  /** Something may have changed through the hub (a POST): the next currentSessions builds the list anew. */
  invalidateSessions?(): void;
  /** `diffs: false` skips the line diffs (the search only needs text); a live session's cached reader keeps them. */
  events(sid: string, opts?: { diffs?: boolean }): Promise<ChatEvent[]>;
  poll(): Promise<ProviderChange[]>;
  /** `now`: marked "send now" (spec 2026-12-02-send-now): delivered into the running turn, not at its end. */
  send(sid: string, text: string, opts?: { now?: boolean }): Promise<{ id: string }>;
  /** The session is being restarted (`claude respawn`): do not take its short absence for an exit. */
  expectRestart?(sid: string): void;
  /** A session not connected was restarted from the app: look it up again now, and often for a while. */
  expectLiveChange?(): void;
  /** Queued message edit and cancel (spec 2026-12-01-queue-edit); 'gone' when the waiter took it first. */
  editQueued?(sid: string, id: string): Promise<QueueResult<InboxMessage>>;
  cancelQueued?(sid: string, id: string): Promise<QueueResult>;
  restoreQueued?(sid: string, id: string): Promise<QueueResult>;
  resendQueued?(sid: string, id: string, text: string, opts?: { now?: boolean }): Promise<QueueResult<InboxMessage>>;
  /** Marks a queued message "send now" (spec 2026-12-02-send-now); 'gone' when taken, 'editing' when in edit. */
  sendQueuedNow?(sid: string, id: string): Promise<QueueResult>;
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
/** After expectLiveChange, how long `claude agents` is looked up every LIVE_TTL_MS whatever the sessions do. */
export const LIVE_CHANGE_MS = 30_000;
/** How long the HEAD file found for a folder is reused before the folder is searched again (its content is checked every time). */
const GIT_HEAD_TTL_MS = 10_000;
/** How often the hub searches again for a transcript that is gone (see relocated). */
const RELOCATE_RETRY_MS = 10_000;
/** For an ended session the wait doubles after each search that finds nothing, up to this. */
const RELOCATE_RETRY_MAX_MS = 60 * 60_000;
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

type Entry = { reader: TranscriptReader; read: boolean; /** Ids already sent by the reader this one replaced. */ seen?: Set<string> };
/** A registration after the moved-transcript check; `exists`: the transcript is there (null: unknown, not ENOENT). */
type Located = { reg: Registration; exists: boolean | null };
/** `parked`: background sessions stopped at "Needs input" (no process), never part of `list`. */
type Live = { list: LiveSession[]; parked: ParkedSession[]; ok: boolean; fresh: boolean };

export class ClaudeCodeProvider implements Provider {
  private readers = new Map<string, Entry>(); // active sessions only
  private pending = new Map<string, ChatEvent[]>(); // read but not yet emitted by poll
  private lastEvents = new Map<string, ChatEvent | undefined>(); // disconnected sessions
  private lastModels = new Map<string, string | undefined>(); // disconnected sessions
  /** Disconnected sessions whose transcript gave nothing and has lines the hub cannot read. */
  private unrecognizedEnded = new Map<string, boolean>();
  private misses = new Map<string, { connectedAt: string; count: number }>();
  /** Sessions being restarted (`claude respawn`): until when their absence is not an exit. */
  private restarting = new Map<string, number>();
  private liveCache: { at: number; value: LiveList } | null = null;
  /** Until when the short lookup TTL holds (expectLiveChange). */
  private liveChangeUntil = 0;
  private agentCounts = new Map<string, { at: number; n: number }>();
  /** Per session: when the last search for its moved transcript ran, and how long to wait before the next. */
  private relocateTries = new Map<string, { at: number; wait: number }>();
  private lastGood: LiveList | null = null;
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

  constructor(
    private readonly listLive: () => Promise<LiveList | null> = queryLiveSessions,
    opts: ProviderOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.alive = opts.isAlive ?? createClaudeProcessCheck();
    const log = opts.log;
    this.files = new FileCache(Date.now, undefined, (file) => log?.(`state file changed without a new file time (${path.basename(file)}): file cache off`));
  }

  private async live(force = false, ttl = LIVE_TTL_MS): Promise<Live> {
    const t = this.now();
    if (!force && this.liveCache && t >= this.liveCache.at && t - this.liveCache.at < ttl) {
      return { list: this.liveCache.value, parked: this.liveCache.value.parked ?? [], ok: true, fresh: false };
    }
    const value = await this.listLive();
    if (value === null) return { list: this.lastGood ?? [], parked: this.lastGood?.parked ?? [], ok: false, fresh: false }; // never cache a failure
    this.liveCache = { at: t, value };
    this.lastGood = value;
    return { list: value, parked: value.parked ?? [], ok: true, fresh: true };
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
      // Only the end of a large transcript until the conversation is opened (events): the list needs little.
      e = { reader: new TranscriptReader(reg.transcriptPath, keys, { tail: TAIL_BYTES }), read: false, ...(seen ? { seen } : {}) };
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
    // An ended conversation: only its last event and model, from the end of the file (spec 2026-12-01-perf-hub).
    const { last, model, unrecognized } = await readTranscriptTail(reg.transcriptPath, trustedKeys(reg));
    this.lastEvents.set(sid, last);
    this.lastModels.set(sid, model);
    this.unrecognizedEnded.set(sid, unrecognized === true);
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
    return (await this.locate(reg)).reg;
  }

  /** relocated, also telling whether the transcript is there (one stat serves both, see transcriptMissing). */
  private async locate(reg: Registration): Promise<Located> {
    try {
      await fs.stat(reg.transcriptPath);
      this.relocateTries.delete(reg.sessionId);
      return { reg, exists: true };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return { reg, exists: null };
    }
    const sid = reg.sessionId;
    const t = this.now();
    const last = this.relocateTries.get(sid);
    if (last !== undefined && t >= last.at && t - last.at < last.wait) return { reg, exists: false };
    const wait = !isActive(reg) && last ? Math.min(last.wait * 2, RELOCATE_RETRY_MAX_MS) : RELOCATE_RETRY_MS;
    this.relocateTries.set(sid, { at: t, wait });
    const projects = path.join(reg.configDir ? path.resolve(reg.configDir) : claudeConfigDir(), 'projects');
    const found = await findMovedTranscript(reg.transcriptPath, sid, projects).catch(() => null);
    if (!found) return { reg, exists: false };
    this.relocateTries.delete(sid);
    const cwd = await transcriptCwd(found);
    const patch = { transcriptPath: found, ...(cwd ? { cwd } : {}) };
    const next = await updateRegistration(sid, patch, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {});
    return { reg: next ?? { ...reg, ...patch }, exists: true };
  }

  /**
   * The session's transcript does not exist some time after it connected: Claude Code is not writing it
   * (a claude started from a terminal that inherited another session's CLAUDE_CODE_* variables runs as a
   * child session and keeps no transcript). Messages are still delivered, but the app sees neither them nor
   * the replies, so it says why instead of showing them as not delivered.
   */
  private transcriptMissing(exists: boolean | null, connectedAt: string): boolean {
    return exists === false && this.now() - (Date.parse(connectedAt) || 0) >= TRANSCRIPT_MISSING_AFTER_MS;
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
    if (!last || this.now() < this.liveChangeUntil) return LIVE_TTL_MS;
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
      if ((await this.busyAge(sid)) !== null || (await getWaiting(sid, this.files)) || (await getPending(sid, this.files))) return LIVE_TTL_MS;
    }
    return LIVE_IDLE_TTL_MS;
  }

  expectLiveChange(): void {
    this.liveCache = null;
    this.liveChangeUntil = this.now() + LIVE_CHANGE_MS;
    this.invalidateSessions();
  }

  expectRestart(sid: string): void {
    this.restarting.set(sid, this.now() + RESTART_GRACE_MS);
    this.misses.delete(sid);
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
    const live = await this.live(false, await this.liveTtl(regs));
    // The lookup may have taken a while: markers and queues are looked at anew from here.
    this.files.forgetListings();
    const liveById = new Map(live.list.map((l) => [l.sessionId, l]));
    const parkedIds = new Set(live.parked.map((p) => p.sessionId));
    const connected: (SessionView & { _sort: number })[] = [];
    const activeIds = new Set<string>();

    for (let reg of regs) {
      // Removed from the app by the user: hidden until a new /cc registers it again.
      if (isRemoved(reg)) continue;
      const loc = located.get(reg.sessionId) ?? (await this.locate(reg));
      reg = loc.reg;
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
      let lastUserAt: number | undefined;
      let unrecognized: boolean;
      if (disconnected) {
        lastEvent = await this.lastEventOf(reg);
        rawModel = this.lastModels.get(sid) ?? this.readers.get(sid)?.reader.model();
        unrecognized = this.unrecognizedEnded.get(sid) ?? this.readers.get(sid)?.reader.unrecognized() ?? false;
      } else {
        const e = this.entry(reg);
        if (!e.read) await this.refresh(sid, e);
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
      if (!disconnected && this.transcriptMissing(loc.exists, reg.connectedAt)) view.transcriptMissing = true;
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
      const claudeVersion = disconnected ? undefined : this.readers.get(sid)?.reader.claudeVersion();
      if (claudeVersion) view.claudeVersion = claudeVersion;
      if (!disconnected && l?.bgId) view.bgId = l.bgId;
      const ctx = disconnected ? undefined : this.readers.get(sid)?.reader.context();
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
    const missing = (this.listLive as Partial<{ claudeMissing(): boolean }>).claudeMissing?.() === true;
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
    const reg = await this.relocated(found);
    const whole = async () => {
      const tmp = new TranscriptReader(reg.transcriptPath, trustedKeys(reg), opts); // not cached: bounded memory
      await tmp.readNew();
      return tmp.all();
    };
    if (!isActive(reg)) return whole();
    const e = this.entry(reg);
    await this.refresh(sid, e);
    if (e.reader.headUnread()) {
      // Search (no diffs) reads the whole file once and keeps nothing; opening the conversation reads the rest
      // into the cached reader, which then keeps every event for the open chat.
      if (opts.diffs === false) return whole();
      await e.reader.readAll();
    }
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
        const loc = await this.locate(r);
        located.set(sid, loc);
        await this.refresh(sid, this.entry(loc.reg));
      } else if (this.readers.has(sid)) {
        // final read of a just-disconnected session, then evict its reader
        const e = this.readers.get(sid)!;
        await this.refresh(sid, e);
        this.lastEvents.set(sid, e.reader.all().at(-1));
        this.lastModels.set(sid, e.reader.model());
        this.unrecognizedEnded.set(sid, e.reader.unrecognized());
        this.readers.delete(sid);
      } else {
        this.pending.delete(sid);
        continue;
      }
      const events = this.pending.get(sid);
      this.pending.delete(sid);
      if (events?.length) changes.push({ type: 'events', sessionId: sid, events });
    }
    for (const m of [this.readers, this.pending, this.lastEvents, this.lastModels, this.unrecognizedEnded, this.misses, this.agentCounts, this.relocateTries] as Map<string, unknown>[]) {
      for (const sid of [...m.keys()]) if (!known.has(sid)) m.delete(sid);
    }
    // A restart mark ends with its grace, whether or not the session ever left the list.
    for (const [sid, until] of [...this.restarting]) if (!known.has(sid) || this.now() >= until) this.restarting.delete(sid);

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
