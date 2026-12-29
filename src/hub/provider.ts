import { isPinned } from '../core/pins.js';
import { getDisplayName } from '../core/names.js';
import { sidePanelOpen, sideSummary } from '../core/sideQuestions.js';
import { currentSkills, roleOf } from '../core/sessionSkills.js';
import { getSessionMeta, shortModel } from '../core/meta.js';
import { compactLimit, contextWindowSize } from '../shared/context.js';
import { coldCacheTokens } from '../shared/promptCache.js';
import { readUsage, statuslineDetached } from '../core/usage.js';
import { getBackground } from '../core/background.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ChatEvent, LiveSession, OtherSession, ProviderChange, SessionsResponse, SessionView } from '../shared/types.js';
import { claudeConfigDir, getRegistration, isActive, isRemoved, listRegistrations, markDisconnected, sameConfigDir, trustedKeys, type Registration } from '../core/registry.js';
import { beginEdit, cancelQueued, enqueue, inboxState, markNow, NOW_MARK, restoreEdited, resendEdited, type InboxMessage, type QueueResult } from '../core/inbox.js';
import { getPending } from '../core/questions.js';
import { getWaiting } from '../core/waiting.js';
import { paths } from '../core/paths.js';
import { TranscriptReader } from './transcript/reader.js';
import { FileCache } from './fileCache.js';
import { queryLiveSessions, type LiveList } from './status.js';
import { LIVE_IDLE_TTL_MS, LIVE_TTL_MS, LiveCache } from './liveCache.js';
import { ExitTracker } from './exitDetection.js';
import { TranscriptLocator, type Located } from './transcriptLocation.js';
import { TranscriptState } from './transcriptState.js';
import { deriveState, lastUserTime, sessionsSignature, TurnMarkers } from './sessionStatus.js';
import { GitBranches, ProjectRoots, WorkingAgents } from './sessionCaches.js';
import { VERSION } from '../core/version.js';
import { SessionDisconnectedError, assertSameProtocol, type Provider } from './providerApi.js';
import { createClaudeProcessCheck } from '../hooks/parentClaude.js';
import { resumeView } from './resumeState.js';
import { isPendingCopy, linkContinuations } from './continuations.js';
import { SkillRecovery } from './skillRecovery.js';
import { currentSuggestion } from './nextSuggestion.js';

export type { LiveSession, SessionView, ProviderChange };

export type { Provider } from './providerApi.js';
export { LIVE_CHANGE_MS } from './liveCache.js';
export { RESTART_GRACE_MS } from './exitDetection.js';
export { AGENTS_TTL_MS } from './sessionCaches.js';
export { SessionDisconnectedError, SessionProtocolError, assertSameProtocol } from './providerApi.js';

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
  /**
   * The sessions of scheduled runs (spec 2026-12-12-scheduled-tasks), by session id and by background short id
   * (before /cc connects): marked `scheduleId` so the app keeps them out of the conversation list.
   */
  scheduled?: () => { bySession: ReadonlyMap<string, string>; byBg: ReadonlyMap<string, string> };
  /** The hub's secrets (the token, the install secret once read), hidden by value in action outputs. Read lazily. */
  secrets?: () => readonly string[];
};


export class ClaudeCodeProvider implements Provider {
  /** The transcripts read so far. */
  private readonly transcripts: TranscriptState;
  private readonly secrets?: () => readonly string[];
  /** Sessions being restarted (`claude respawn`): until when their absence is not an exit (kept by `exits`). */
  private readonly restarting = new Map<string, number>();
  private readonly exits: ExitTracker;
  /** Where each transcript is (moved by a worktree, or never written). */
  private readonly locator: TranscriptLocator;
  /** The `claude agents` lookup. */
  private readonly lives: LiveCache;
  /** How many subagents of each session are working. */
  private readonly agents: WorkingAgents;
  /** The turn markers and waiter locks. */
  private readonly markers: TurnMarkers;
  /** The git branch of each session folder. */
  private readonly branches: GitBranches;
  /** The project (git main checkout) of each session folder. */
  private readonly projects: ProjectRoots;
  private lastSignature: string | null = null;
  /** The small state files, read again only when they change. */
  private readonly files: FileCache;
  /** The last list built, for GET /api/sessions (see SNAPSHOT_MS). */
  private snapshot: { at: number; value: SessionsResponse } | null = null;
  /** Bumped by invalidateSessions: a list whose build started before is not kept as the snapshot. */
  private snapshotGen = 0;
  private readonly skillRecovery = new SkillRecovery();
  private readonly now: () => number;
  private readonly alive: (pid: number) => boolean;
  private readonly log?: (msg: string) => void;
  private readonly scheduled?: ProviderOptions['scheduled'];

  constructor(listLive: () => Promise<LiveList | null> = queryLiveSessions, opts: ProviderOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.alive = opts.isAlive ?? createClaudeProcessCheck();
    this.secrets = opts.secrets;
    this.transcripts = new TranscriptState(opts.secrets);
    this.lives = new LiveCache(listLive, this.now);
    this.exits = new ExitTracker(this.now, this.alive, this.restarting);
    this.locator = new TranscriptLocator(this.now);
    const log = opts.log;
    this.log = log;
    this.scheduled = opts.scheduled;
    this.files = new FileCache(Date.now, undefined, (file) => log?.(`state file changed without a new file time (${path.basename(file)}): file cache off`));
    this.agents = new WorkingAgents(this.now);
    this.markers = new TurnMarkers(this.files, this.now);
    this.branches = new GitBranches(this.files, this.now);
    this.projects = new ProjectRoots(this.files, this.now);
  }

  /** The project fields of a folder (see SessionView.projectRoot); none outside a repository. */
  private async projectFields(cwd: string): Promise<{ projectRoot?: string; worktreeRoot?: string }> {
    const p = await this.projects.project(cwd);
    if (!p) return {};
    return { projectRoot: p.root, ...(p.worktree ? { worktreeRoot: p.worktree } : {}) };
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
      if ((await this.markers.busyAge(sid)) !== null || (await getWaiting(sid, this.files)) || (await getPending(sid, this.files))) return LIVE_TTL_MS;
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
    return this.buildList(await linkContinuations(await listRegistrations(this.files), this.log));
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
      this.transcripts.scanSkills(this.skillRecovery.next(regs, (sid) => this.transcripts.reader(sid)?.skills()));
    }
  }

  private async build(regs: Registration[], located: Map<string, Located>, gen: number): Promise<SessionsResponse> {
    const live = await this.lives.live(false, await this.liveTtl(regs));
    // The lookup may have taken a while: markers and queues are looked at anew from here.
    this.files.forgetListings();
    const liveById = new Map(live.list.map((l) => [l.sessionId, l]));
    const parkedIds = new Set(live.parked.map((p) => p.sessionId));
    const connected: (SessionView & { _sort: number })[] = [];
    const sched = this.scheduled?.();
    const scheduleOf = (sid: string, bgId?: string) => sched?.bySession.get(sid) ?? (bgId ? sched?.byBg.get(bgId) : undefined);
    const activeIds = new Set<string>();
    // Resumes that continued in a copy (continuations.ts): shown only while the app lists both ends.
    const listed = new Set(regs.filter((r) => !isRemoved(r)).map((r) => r.sessionId));
    const continuedFrom = new Map<string, string>();
    for (const r of regs) {
      if (!isRemoved(r) && r.continuedAs && !isPendingCopy(r.continuedAs) && listed.has(r.continuedAs)) continuedFrom.set(r.continuedAs, r.sessionId);
    }

    for (let reg of regs) {
      // Removed from the app by the user: hidden until a new /cc registers it again.
      if (isRemoved(reg)) continue;
      const loc = located.get(reg.sessionId) ?? (await this.locator.locate(reg));
      reg = loc.reg;
      const sid = reg.sessionId;
      let l = liveById.get(sid);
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
      let transcriptEffort: string | undefined;
      let turnEndedAt: string | undefined;
      let lastUserAt: number | undefined;
      let unrecognized: boolean;
      let title: string | undefined;
      if (disconnected) {
        lastEvent = await this.transcripts.lastEventOf(reg);
        rawModel = this.transcripts.endedModel(sid);
        title = this.transcripts.endedTitle(sid);
        unrecognized = this.transcripts.endedUnrecognized(sid);
      } else {
        const e = this.transcripts.entry(reg);
        if (!e.read) await this.transcripts.refresh(sid, e);
        lastEvent = e.reader.all().at(-1);
        rawModel = e.reader.model();
        title = e.reader.customTitle();
        transcriptEffort = e.reader.effortCommand() ?? e.reader.effort();
        turnEndedAt = e.reader.turnEndedAt();
        // Read from its end, the conversation's last user message may be in the unread part: then it is older
        // than that part, and a suggestion counts only when newer than its start (none shown rather than a stale one).
        lastUserAt = lastUserTime(e.reader.all()) ?? e.reader.unreadBefore();
        unrecognized = e.reader.unrecognized();
      }
      // The turn marker, read once for the three uses below.
      const busyAt = disconnected ? null : await this.markers.busyStart(sid);
      let busy = busyAt === null ? null : this.now() - busyAt;
      if (turnEndedAt !== undefined) busy = await this.markers.dropEndedBusy(sid, turnEndedAt, busy);

      const waiting = disconnected ? null : await getWaiting(sid, this.files);
      const pendingQuestion = disconnected ? null : await getPending(sid, this.files);
      // The app's own side question on screen is nothing Claude asks; a permission leaves its marker (Notification).
      if (l?.status === 'waiting' && !waiting && sidePanelOpen(sid)) l = { ...l, status: busy === null ? 'idle' : 'busy' };
      const { state, waitingKind } = deriveState({ disconnected, liveOk: live.ok, l, busy, waiting, pendingQuestion });
      if (!disconnected && live.ok && l?.status === 'idle') await this.markers.dropStaleBusy(sid, busy);
      const cwd = l?.cwd ?? reg.cwd;
      const inbox = disconnected ? { queued: [], editing: [], unsigned: 0 } : await inboxState(sid, this.files);
      const { queued, editing } = inbox;
      // The name the person gave in Claude Code first: `claude agents` may show an automatic title instead (a
      // copy made by Resume), and an ended session is no longer listed there.
      const originalName = title || l?.name || path.basename(cwd);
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
      if (state === 'idle' && (await this.markers.deliveryStalled(sid, queued))) view.deliveryStalled = true;
      if (!disconnected && this.locator.transcriptMissing(loc.exists, reg.connectedAt)) view.transcriptMissing = true;
      else if (unrecognized) view.transcriptUnrecognized = true;
      if (inbox.unsigned > 0) view.undeliveredUnsigned = inbox.unsigned;
      if (lastEvent) view.lastEvent = lastEvent;
      const branch = await this.branches.branch(cwd);
      if (branch) view.branch = branch;
      Object.assign(view, await this.projectFields(cwd));
      if (rawModel) view.model = shortModel(rawModel);
      const meta = await getSessionMeta(sid, this.files);
      const effort = transcriptEffort ?? meta.effort;
      if (effort) view.effort = effort;
      if (meta.mode && !disconnected) view.mode = meta.mode; // a stale mode would mislead
      const background = await getBackground(sid, this.files);
      if (background) view.background = background;
      const sides = await sideSummary(sid, this.files);
      if (sides) view.sideQuestions = sides;
      const skills = await currentSkills(sid, this.transcripts.skills(sid, disconnected), this.files);
      const role = skills && roleOf(skills);
      if (role) view.role = role;
      if (skills?.uses.length) view.skills = skills.uses;
      if (!disconnected && reg.version) view.pluginVersion = reg.version;
      const claudeVersion = disconnected ? undefined : this.transcripts.reader(sid)?.claudeVersion();
      if (claudeVersion) view.claudeVersion = claudeVersion;
      const rejected = disconnected ? undefined : this.transcripts.reader(sid)?.rejectedCommand();
      if (rejected) view.rejectedCommand = rejected;
      if (!disconnected && l?.bgId) view.bgId = l.bgId;
      const ctx = disconnected ? undefined : this.transcripts.reader(sid)?.context();
      if (ctx?.tokens !== undefined) {
        const { size, exact } = contextWindowSize(rawModel, ctx.tokens, meta.contextWindow);
        const { limit, exact: limitExact } = compactLimit(size, ctx.tokens, meta.compactWindow);
        view.context = {
          used: ctx.tokens,
          size,
          ...(exact ? { exact: true as const } : {}),
          ...(ctx.lastCompactAt ? { lastCompactAt: ctx.lastCompactAt } : {}),
          ...(limit < size ? { limit } : {}),
          ...(limitExact ? { limitExact: true as const } : {}),
        };
      }
      // Cold prompt cache (backlog idea 26): an ended conversation (Resume) or an idle one (reply).
      if (state === 'disconnected' || state === 'idle') {
        const transcript = disconnected ? this.transcripts.endedCache(sid) : this.transcripts.reader(sid)?.cache();
        const tokens = coldCacheTokens({ record: meta.promptCache, transcript, now: this.now() });
        if (tokens !== null) view.coldCache = { tokens };
      }
      if (!disconnected) {
        const n = await this.agents.count(reg);
        if (n > 0) view.agentsWorking = n;
      }
      if (state === 'idle' && queued.length === 0 && editing.length === 0) {
        const configDir = reg.configDir ? path.resolve(reg.configDir) : claudeConfigDir();
        const suggestion = await currentSuggestion({ sessionId: sid, lastUserAt, configDir, ...(view.bgId ? { bgId: view.bgId } : {}) }, this.files);
        if (suggestion) view.suggestion = suggestion;
      }
      Object.assign(view, resumeView(sid, disconnected ? null : reg.connectedAt, this.now()));
      if (disconnected && reg.continuedAs && continuedFrom.get(reg.continuedAs) === sid) view.continuedAs = reg.continuedAs;
      const from = continuedFrom.get(sid);
      if (from) view.continuedFrom = from;
      const scheduleId = scheduleOf(sid, l?.bgId);
      if (scheduleId) view.scheduleId = scheduleId;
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
    // Copies: the objects of the `claude agents` cache are not touched.
    const others: OtherSession[] = await Promise.all(
      [...live.list.filter((l) => !activeIds.has(l.sessionId)), ...live.parked.filter((p) => !shown.has(p.sessionId))].map(
        async (o): Promise<OtherSession> => {
          const scheduleId = scheduleOf(o.sessionId, o.bgId);
          return { ...o, ...(await this.projectFields(o.cwd)), ...(scheduleId ? { scheduleId } : {}) };
        },
      ),
    );
    const recorded = await readUsage(this.files);
    const usage = recorded && (await statuslineDetached(path.join(claudeConfigDir(), 'settings.json'), this.files)) ? { ...recorded, detached: true } : recorded;
    const missing = this.lives.claudeMissing();
    const value: SessionsResponse = { connected: connected.map(({ _sort, ...v }) => v), others, hubVersion: VERSION, ...(usage ? { usage } : {}), ...(missing ? { claudeMissing: true as const } : {}) };
    if (gen === this.snapshotGen) this.snapshot = { at: this.now(), value };
    return value;
  }

  async events(sid: string, opts: { diffs?: boolean } = {}): Promise<ChatEvent[]> {
    const found = await getRegistration(sid);
    if (!found) return [];
    const reg = await this.locator.relocated(found);
    if (!isActive(reg)) {
      const tmp = new TranscriptReader(reg.transcriptPath, trustedKeys(reg), { ...opts, ...(this.secrets ? { secrets: this.secrets } : {}) }); // not cached: bounded memory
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
    const regs = await linkContinuations(await listRegistrations(this.files), this.log);
    const known = new Set(regs.map((r) => r.sessionId));
    const located = new Map<string, Located>();
    for (const r of regs) {
      const sid = r.sessionId;
      if (isActive(r)) {
        const loc = await this.locator.locate(r);
        located.set(sid, loc);
        await this.transcripts.refresh(sid, this.transcripts.entry(loc.reg));
      } else if (this.transcripts.hasReader(sid)) {
        await this.transcripts.evict(sid);
      } else {
        this.transcripts.takePending(sid);
        continue;
      }
      const events = this.transcripts.takePending(sid);
      if (events?.length) changes.push({ type: 'events', sessionId: sid, events });
    }
    this.transcripts.prune(known);
    this.agents.prune(known);
    this.exits.prune(known);
    this.locator.prune(known);

    const list = await this.buildList(regs, located);
    const signature = sessionsSignature(list);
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
