// The hub's scheduler (spec 2026-12-12-scheduled-tasks). Nothing that decides a run lives only in memory: every
// check reads the signed schedules and the run records from disk, and a slot is recorded as handled (with its run
// record) under the schedules lock BEFORE `claude --bg` runs, so a hub swap, an upgrade or two hubs never fire twice.
import type { ChatEvent, SessionView } from '../../shared/types.js';
import type { LiveList } from '../status.js';
import type { BgAction, NewSession, ResumeResult, StartResult } from '../bgSessions.js';
import { isSessionName } from '../bgSessions.js';
import {
  cleanDraft,
  coversMissed,
  draftProblems,
  isFinal,
  isRunId,
  isScheduleId,
  latestSlot,
  MAX_KEEP,
  nextSlot,
  slotsBetween,
  type Run,
  type RunError,
  type Schedule,
  type ScheduleDraft,
  type SchedulesResponse,
  type ScheduleView,
} from '../../shared/schedules.js';
import {
  newId,
  plainSchedule,
  readRuns,
  readSchedules,
  removeRuns,
  signSchedule,
  verifySchedule,
  withSchedulesLock,
  writeRuns,
  writeSchedules,
  type RunsFile,
  type StoredSchedule,
} from '../../core/schedules.js';
import { wakeRule, type OsScheduler } from './osScheduler.js';

/** How often the slots are checked. */
export const TICK_MS = 30_000;
/** How often a run under way is looked at. */
export const RUN_POLL_MS = 5_000;
/** A slot older than this when the hub sees it is a missed run, not a late start. */
export const LATE_GRACE_MS = 15 * 60_000;
/** The hub does not idle-exit this long before a slot. */
export const HOLD_BEFORE_MS = 15 * 60_000;
/** How long a new run's session has to show up and connect. */
export const CONNECT_TIMEOUT_MS = 3 * 60_000;
/** A `starting` record no hub is starting any more (the hub that fired it died). */
export const START_STALE_MS = 2 * 60_000;
export const MAX_SCHEDULES = 50;
const MAX_SUMMARY = 160;

export type ScheduleErrorCode = 'invalid' | 'not-found' | 'home-folder' | 'folder-missing' | 'folder-outside' | 'busy' | 'invalid-signature' | 'not-missed' | 'too-many';
export class ScheduleError extends Error {
  constructor(
    public code: ScheduleErrorCode,
    public fields: string[] = [],
  ) {
    super(code);
    this.name = 'ScheduleError';
  }
}

export interface SchedulerDeps {
  now: () => number;
  log: (msg: string) => void;
  /** The hub's IANA time zone (stored with each schedule when saved). */
  timezone: () => string;
  secret: () => Promise<string>;
  /** The real path of the folder; throws ScheduleError (home-folder, folder-missing, folder-outside). */
  checkFolder: (cwd: string) => Promise<string>;
  /** The Claude config dir of a folder (undefined: the default). */
  configDirOf: (cwd: string) => Promise<string | undefined>;
  start: (s: NewSession) => Promise<StartResult>;
  listLive: () => Promise<LiveList | null>;
  /** The session has an active registration (its /cc ran). */
  isConnected: (sid: string) => Promise<boolean>;
  /** Queues an app message (signed inbox). */
  send: (sid: string, text: string) => Promise<{ id: string }>;
  sessionView: (sid: string) => Promise<SessionView | undefined>;
  events: (sid: string) => Promise<ChatEvent[]>;
  manage: (action: BgAction, bgId: string, configDir: string | undefined) => Promise<ResumeResult>;
  /** Hides a removed run's session from the app (registry markRemoved). */
  markRemoved: (sid: string) => Promise<unknown>;
  /** The system scheduler (null: none). Asked once. */
  osScheduler: () => Promise<OsScheduler | null>;
  /** Writes the wake script the OS entries run, when it changed. */
  writeWake: () => Promise<void>;
  /** Something the app shows changed. */
  onChange: () => void;
  platform?: NodeJS.Platform;
}

/** A session name for `claude --bg -n` from a schedule's name (letters, digits, space . _ - only). */
export function runSessionName(name: string): string {
  let n = name
    .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .slice(0, 60)
    .trim();
  if (!isSessionName(n)) n = 'Scheduled task';
  return n;
}

const firstLine = (text: string) => {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l !== '') ?? '';
  const plain = line.replace(/^[#>*\-\s]+/, '').replace(/\*\*/g, '');
  return plain.length > MAX_SUMMARY ? `${plain.slice(0, MAX_SUMMARY - 1)}…` : plain;
};

const slotTime = (r: Run) => Date.parse(r.slot ?? r.firedAt);

/** Marks the pending missed records with a slot before `run` started as covered by it (a manual run). */
export function coverMissed(f: RunsFile, run: Run): void {
  const start = Date.parse(run.firedAt);
  for (const m of f.runs)
    if (m.status === 'missed' && m.decision === 'pending' && slotTime(m) < start) {
      m.decision = 'covered';
      m.coveredBy = run.id;
      m.coveredAt = run.firedAt;
    }
}

/**
 * The missed records `runId` covered go back to pending (it ended without its task delivered). Several pending
 * records of one schedule are folded into the newest, as the check does: one question per schedule.
 */
export function uncoverMissed(f: RunsFile, runId: string): void {
  let back = false;
  for (const m of f.runs)
    if (m.status === 'missed' && m.decision === 'covered' && m.coveredBy === runId) {
      m.decision = 'pending';
      delete m.coveredBy;
      delete m.coveredAt;
      back = true;
    }
  if (!back) return;
  const pending = f.runs.filter((m) => m.status === 'missed' && m.decision === 'pending');
  if (pending.length < 2) return;
  const keep = pending.reduce((a, b) => (slotTime(b) > slotTime(a) ? b : a));
  keep.missedCount = pending.reduce((n, m) => n + (m.missedCount ?? 1), 0);
  f.runs = f.runs.filter((m) => m === keep || !pending.includes(m));
}

/** Keeps at most `keep` records: the oldest finished ones go first. Returns the removed ones. */
export function trimRuns(f: RunsFile, keep: number): Run[] {
  const gone: Run[] = [];
  while (f.runs.length > keep) {
    let i = -1;
    for (let j = f.runs.length - 1; j >= 0; j--) if (isFinal(f.runs[j].status)) {
      i = j;
      break;
    }
    if (i < 0) break;
    gone.push(...f.runs.splice(i, 1));
  }
  return gone;
}

type Verified = { stored: StoredSchedule; schedule: Schedule | null };

export class Scheduler {
  private timers: NodeJS.Timeout[] = [];
  /** Runs this hub is starting right now (the `claude --bg` call). */
  private inFlight = new Set<string>();
  /** The starts under way, for settled(). */
  private launches = new Set<Promise<void>>();
  private stepping = false;
  private ticking = false;
  private os: Promise<OsScheduler | null> | null = null;
  private wakeFailed = new Set<string>();
  /** Sessions of runs, for the session list (bySession) and the not-yet-connected ones (byBg). */
  private sessions = { bySession: new Map<string, string>(), byBg: new Map<string, string>() };
  private stopped = false;

  constructor(private readonly d: SchedulerDeps) {}

  /** Starts the checks and makes the OS entries match the schedules. */
  start(): void {
    this.timers.push(setInterval(() => void this.tick(), TICK_MS));
    this.timers.push(setInterval(() => void this.pollRuns(), RUN_POLL_MS));
    for (const t of this.timers) t.unref?.();
    void this.tick().then(() => this.pollRuns());
    void this.syncOs();
  }

  stop(): void {
    this.stopped = true;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
  }

  /** The scheduled run sessions, for the session list. */
  scheduled(): { bySession: ReadonlyMap<string, string>; byBg: ReadonlyMap<string, string> } {
    return this.sessions;
  }

  private osScheduler(): Promise<OsScheduler | null> {
    this.os ??= this.d.osScheduler().catch((e) => {
      this.d.log(`schedules: no system scheduler: ${(e as Error).message}`);
      return null;
    });
    return this.os;
  }

  private async verified(): Promise<Verified[]> {
    const secret = await this.d.secret();
    return (await readSchedules()).map((stored) => ({ stored, schedule: verifySchedule(stored, secret) ? plainSchedule(stored) : null }));
  }

  private async validOne(id: string): Promise<Schedule> {
    const v = (await this.verified()).find((x) => x.stored.id === id);
    if (!v) throw new ScheduleError('not-found');
    if (!v.schedule) throw new ScheduleError('invalid-signature');
    return v.schedule;
  }

  private refreshSessions(all: { id: string; runs: Run[] }[]): void {
    const bySession = new Map<string, string>();
    const byBg = new Map<string, string>();
    for (const s of all)
      for (const r of s.runs) {
        if (r.sessionId) bySession.set(r.sessionId, s.id);
        if (r.bgId) byBg.set(r.bgId, s.id);
      }
    this.sessions = { bySession, byBg };
  }

  // ---- What the app sees --------------------------------------------------------------------------------------

  async list(): Promise<SchedulesResponse> {
    const now = this.d.now();
    const os = await this.osScheduler();
    const out: ScheduleView[] = [];
    const all: { id: string; runs: Run[] }[] = [];
    for (const { stored, schedule } of await this.verified()) {
      const runs = (await readRuns(stored.id)).runs;
      all.push({ id: stored.id, runs });
      if (schedule) {
        const next = schedule.paused ? null : nextSlot(schedule, now);
        out.push({ ...schedule, runs, ...(next !== null ? { nextRunAt: new Date(next).toISOString() } : {}) });
      } else out.push({ ...looseSchedule(stored), invalid: true, runs });
    }
    this.refreshSessions(all);
    return {
      schedules: out,
      osScheduler: os?.kind ?? null,
      ...(os?.kind === 'schtasks' ? { experimental: true as const } : {}),
      ...(this.wakeFailed.size ? { wakeFailed: [...this.wakeFailed] } : {}),
      maxKeepRuns: MAX_KEEP,
    };
  }

  // ---- Changes from the app -----------------------------------------------------------------------------------

  private async validate(draft: unknown): Promise<ScheduleDraft> {
    const bad = draftProblems((draft ?? {}) as Partial<ScheduleDraft>);
    if (bad.length) throw new ScheduleError('invalid', bad);
    const d = cleanDraft(draft as ScheduleDraft);
    return { ...d, cwd: await this.d.checkFolder(d.cwd) };
  }

  async create(draft: unknown): Promise<Schedule> {
    const d = await this.validate(draft);
    const now = this.d.now();
    const iso = new Date(now).toISOString();
    const s: Schedule = { ...d, id: newId(), timezone: this.d.timezone(), paused: false, createdAt: iso, updatedAt: iso };
    const signed = await signSchedule(s);
    await withSchedulesLock(async () => {
      const list = await readSchedules();
      if (list.length >= MAX_SCHEDULES) throw new ScheduleError('too-many');
      const latest = latestSlot(s, now);
      await writeRuns(s.id, { lastSlot: latest === null ? null : new Date(latest).toISOString(), runs: [] });
      await writeSchedules([...list, signed]);
    });
    this.d.log(`schedules: created ${s.id}`);
    await this.installOs(s);
    this.d.onChange();
    return s;
  }

  async update(id: string, draft: unknown): Promise<Schedule> {
    const d = await this.validate(draft);
    const old = await this.validOne(id);
    const now = this.d.now();
    const s: Schedule = { ...d, id, timezone: old.timezone, paused: old.paused, createdAt: old.createdAt, updatedAt: new Date(now).toISOString() };
    const signed = await signSchedule(s);
    const timeChanged = old.time !== s.time || JSON.stringify(old.frequency) !== JSON.stringify(s.frequency);
    const gone = await withSchedulesLock(async () => {
      const list = await readSchedules();
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new ScheduleError('not-found');
      list[i] = signed;
      await writeSchedules(list);
      const f = await readRuns(id);
      if (timeChanged) {
        const latest = latestSlot(s, now);
        f.lastSlot = latest === null ? null : new Date(latest).toISOString();
      }
      const removed = trimRuns(f, s.keepRuns);
      await writeRuns(id, f);
      return removed;
    });
    await this.cleanup(s, gone);
    if (!s.paused) await this.installOs(s);
    this.d.log(`schedules: changed ${id}`);
    this.d.onChange();
    return s;
  }

  async remove(id: string): Promise<void> {
    if (!isScheduleId(id)) throw new ScheduleError('not-found');
    const { runs, stored } = await withSchedulesLock(async () => {
      const list = await readSchedules();
      const found = list.find((x) => x.id === id);
      if (!found) throw new ScheduleError('not-found');
      const f = await readRuns(id);
      await writeSchedules(list.filter((x) => x.id !== id));
      await removeRuns(id);
      return { runs: f.runs, stored: found };
    });
    const os = await this.osScheduler();
    await os?.remove(id).catch((e) => this.d.log(`schedules: removing the system entry of ${id} failed: ${(e as Error).message}`));
    this.wakeFailed.delete(id);
    await this.cleanup(typeof stored.cwd === 'string' ? looseSchedule(stored) : null, runs);
    this.d.log(`schedules: deleted ${id}`);
    this.d.onChange();
  }

  async setPaused(id: string, paused: boolean): Promise<Schedule> {
    const old = await this.validOne(id);
    const now = this.d.now();
    const s: Schedule = { ...old, paused, updatedAt: new Date(now).toISOString() };
    const signed = await signSchedule(s);
    await withSchedulesLock(async () => {
      const list = await readSchedules();
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new ScheduleError('not-found');
      list[i] = signed;
      await writeSchedules(list);
      if (!paused) {
        // The slots while paused are not missed runs.
        const f = await readRuns(id);
        const latest = latestSlot(s, now);
        f.lastSlot = latest === null ? null : new Date(latest).toISOString();
        await writeRuns(id, f);
      }
    });
    if (paused) {
      const os = await this.osScheduler();
      await os?.remove(id).catch((e) => this.d.log(`schedules: removing the system entry of ${id} failed: ${(e as Error).message}`));
      this.wakeFailed.delete(id);
    } else await this.installOs(s);
    this.d.onChange();
    return s;
  }

  async runNow(id: string): Promise<Run> {
    const s = await this.validOne(id);
    const run = await this.addRun(s, { trigger: 'manual' });
    void this.launch(s, run);
    return run;
  }

  async decideMissed(id: string, runId: string, action: 'run' | 'skip'): Promise<void> {
    if (!isRunId(runId)) throw new ScheduleError('not-missed');
    const s = await this.validOne(id);
    let fire: Run | null = null;
    const gone = await withSchedulesLock(async () => {
      const f = await readRuns(id);
      const m = f.runs.find((r) => r.id === runId);
      if (!m || m.status !== 'missed' || m.decision !== 'pending') throw new ScheduleError('not-missed');
      if (action === 'skip') m.decision = 'skipped';
      else {
        if (f.runs.some((r) => !isFinal(r.status))) throw new ScheduleError('busy');
        m.decision = 'ran';
        fire = { id: newId(), ...(m.slot ? { slot: m.slot } : {}), trigger: 'missed', firedAt: new Date(this.d.now()).toISOString(), status: 'starting' };
        f.runs.unshift(fire);
      }
      const removed = trimRuns(f, s.keepRuns);
      await writeRuns(id, f);
      return removed;
    });
    await this.cleanup(s, gone);
    if (fire) void this.launch(s, fire);
    this.d.onChange();
  }

  /** Adds a `starting` run now (Run now, a missed run run late), refused while another runs. */
  private async addRun(s: Schedule, o: { trigger: Run['trigger']; slot?: string }): Promise<Run> {
    const run: Run = { id: newId(), ...(o.slot ? { slot: o.slot } : {}), trigger: o.trigger, firedAt: new Date(this.d.now()).toISOString(), status: 'starting' };
    const gone = await withSchedulesLock(async () => {
      const f = await readRuns(s.id);
      if (f.runs.some((r) => !isFinal(r.status))) throw new ScheduleError('busy');
      f.runs.unshift(run);
      // Run now also answers a missed run of an earlier slot (the task is being done now).
      if (run.trigger === 'manual') coverMissed(f, run);
      const removed = trimRuns(f, s.keepRuns);
      await writeRuns(s.id, f);
      return removed;
    });
    await this.cleanup(s, gone);
    this.d.onChange();
    return run;
  }

  // ---- The OS entries -----------------------------------------------------------------------------------------

  private async installOs(s: Schedule): Promise<void> {
    const os = await this.osScheduler();
    if (!os) return;
    try {
      await this.d.writeWake();
      await os.install(s.id, wakeRule(s.frequency, s.time));
      this.wakeFailed.delete(s.id);
    } catch (e) {
      this.wakeFailed.add(s.id);
      this.d.log(`schedules: the system entry of ${s.id} could not be written: ${(e as Error).message}`);
    }
  }

  /** Every active, valid schedule has its OS entry; entries of this app with no such schedule go. */
  async syncOs(): Promise<void> {
    const os = await this.osScheduler();
    if (!os) return;
    try {
      await this.d.writeWake();
      const want = (await this.verified()).flatMap((v) => (v.schedule && !v.schedule.paused ? [v.schedule] : []));
      const have = new Set(await os.list());
      for (const s of want) if (!have.has(s.id)) await this.installOs(s);
      for (const id of have) if (!want.some((s) => s.id === id)) await os.remove(id).catch((e) => this.d.log(`schedules: removing the system entry of ${id} failed: ${(e as Error).message}`));
    } catch (e) {
      this.d.log(`schedules: system scheduler sync failed: ${(e as Error).message}`);
    }
  }

  // ---- Firing ------------------------------------------------------------------------------------------------

  /** Checks every schedule's slots once. Never throws. */
  async tick(): Promise<void> {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    const fires: { s: Schedule; run: Run }[] = [];
    let changed = false;
    try {
      const now = this.d.now();
      const nowIso = new Date(now).toISOString();
      const valid = (await this.verified()).flatMap((v) => (v.schedule ? [v.schedule] : []));
      for (const s of valid) {
        if (s.paused) continue;
        const gone = await withSchedulesLock(async () => {
          const f = await readRuns(s.id);
          const latest = latestSlot(s, now);
          const last = f.lastSlot ? Date.parse(f.lastSlot) : Date.parse(s.createdAt);
          if (latest === null || !(latest > last)) return null;
          const slot = new Date(latest).toISOString();
          const active = f.runs.some((r) => !isFinal(r.status));
          f.lastSlot = slot;
          if (now - latest > LATE_GRACE_MS) {
            const count = slotsBetween(s, last, now);
            const pending = f.runs.find((r) => r.status === 'missed' && r.decision === 'pending');
            // A manual run under way, or one that did the task after the slot: the slot needs no question.
            const cover = f.runs.find((r) => coversMissed(r) && (!isFinal(r.status) || Date.parse(r.firedAt) > latest));
            if (cover) {
              f.runs.unshift({ id: newId(), slot, trigger: 'schedule', firedAt: nowIso, status: 'missed', missedCount: count, decision: 'covered', coveredBy: cover.id, coveredAt: cover.firedAt });
            } else if (pending) {
              // Several missed runs of one schedule are one question.
              pending.slot = slot;
              pending.missedCount = (pending.missedCount ?? 1) + count;
            } else if (s.askMissed || active) {
              f.runs.unshift({ id: newId(), slot, trigger: 'schedule', firedAt: nowIso, status: 'missed', missedCount: count, decision: 'pending' });
            } else {
              const run: Run = { id: newId(), slot, trigger: 'late', firedAt: nowIso, status: 'starting' };
              f.runs.unshift(run);
              fires.push({ s, run });
            }
          } else if (active) {
            f.runs.unshift({ id: newId(), slot, trigger: 'schedule', firedAt: nowIso, status: 'skipped', error: 'already-running', endedAt: nowIso });
          } else {
            const run: Run = { id: newId(), slot, trigger: 'schedule', firedAt: nowIso, status: 'starting' };
            f.runs.unshift(run);
            fires.push({ s, run });
          }
          const removed = trimRuns(f, s.keepRuns);
          await writeRuns(s.id, f);
          return removed;
        });
        if (gone) {
          changed = true;
          await this.cleanup(s, gone);
        }
      }
    } catch (e) {
      this.d.log(`schedules: check failed: ${(e as Error).message}`);
    } finally {
      this.ticking = false;
    }
    for (const { s, run } of fires) {
      this.d.log(`schedules: ${s.id} fires (${run.trigger})`);
      void this.launch(s, run);
    }
    if (changed) this.d.onChange();
  }

  /** Starts the run's session (see start). Never throws. */
  private launch(s: Schedule, run: Run): Promise<void> {
    const p = this.startRun(s, run).finally(() => this.launches.delete(p));
    this.launches.add(p);
    return p;
  }

  /** Resolves once every start under way has ended (tests, and a hub that stops). */
  async settled(): Promise<void> {
    while (this.launches.size) await Promise.all([...this.launches]);
  }

  private async startRun(s: Schedule, run: Run): Promise<void> {
    this.inFlight.add(run.id);
    try {
      let cwd: string;
      try {
        cwd = await this.d.checkFolder(s.cwd);
      } catch (e) {
        const code = e instanceof ScheduleError && e.code === 'home-folder' ? 'home-folder' : 'folder-missing';
        await this.finish(s.id, run.id, 'failed', { error: code });
        return;
      }
      const configDir = await this.d.configDirOf(cwd).catch(() => undefined);
      let r: StartResult;
      try {
        r = await this.d.start({
          cwd,
          name: runSessionName(s.name),
          ...(s.model ? { model: s.model } : {}),
          ...(s.effort ? { effort: s.effort as NewSession['effort'] } : {}),
          permissionMode: s.mode,
          configDir,
        });
      } catch (e) {
        r = { ok: false, error: (e as Error).message };
      }
      if (!r.ok) {
        this.d.log(`schedules: ${s.id} run ${run.id} could not start: ${r.error}`);
        // The hub's own codes first (claude nowhere, the folder gone), then Claude Code's refusals by their text.
        const error: RunError =
          r.code ??
          (/not trusted|trust (this|the) folder|trust dialog/i.test(r.error)
            ? /home directory/i.test(r.error)
              ? 'home-folder'
              : 'untrusted'
            : /not found on the PATH/i.test(r.error)
              ? 'claude-missing'
              : 'start-failed');
        await this.finish(s.id, run.id, 'failed', { error });
        return;
      }
      if (!r.bgId) {
        this.d.log(`schedules: ${s.id} run ${run.id}: claude --bg showed no session id`);
        await this.finish(s.id, run.id, 'failed', { error: 'start-failed' });
        return;
      }
      await this.patchRun(s.id, run.id, (x) => {
        x.status = 'running';
        x.bgId = r.ok ? r.bgId : undefined;
      });
      this.sessions.byBg.set(r.bgId, s.id);
    } catch (e) {
      this.d.log(`schedules: ${s.id} run ${run.id} failed: ${(e as Error).message}`);
    } finally {
      this.inFlight.delete(run.id);
      this.d.onChange();
    }
  }

  private async patchRun(id: string, runId: string, fn: (r: Run) => void): Promise<Run | null> {
    return withSchedulesLock(async () => {
      const f = await readRuns(id);
      const r = f.runs.find((x) => x.id === runId);
      if (!r) return null;
      fn(r);
      await writeRuns(id, f);
      return r;
    });
  }

  private finish(id: string, runId: string, status: Run['status'], extra: Partial<Run> = {}): Promise<Run | null> {
    return withSchedulesLock(async () => {
      const f = await readRuns(id);
      const r = f.runs.find((x) => x.id === runId);
      if (!r) return null;
      Object.assign(r, extra);
      r.status = status;
      r.endedAt = new Date(this.d.now()).toISOString();
      // A run that ended without its task delivered did not do the missed runs it covered: ask them again.
      if (!r.deliveredAt) uncoverMissed(f, runId);
      await writeRuns(id, f);
      return r;
    });
  }

  /** Removes the sessions of runs dropped from a history. Never throws. */
  private async cleanup(s: Schedule | null, gone: Run[]): Promise<void> {
    for (const r of gone) {
      if (r.bgId) {
        const configDir = s ? await this.d.configDirOf(s.cwd).catch(() => undefined) : undefined;
        const res = await this.d.manage('rm', r.bgId, configDir).catch((e) => ({ ok: false as const, error: (e as Error).message }));
        if (!res.ok) this.d.log(`schedules: claude rm ${r.bgId} failed: ${res.error}`);
      }
      if (r.sessionId) await this.d.markRemoved(r.sessionId).catch(() => {});
    }
  }

  // ---- Following runs ------------------------------------------------------------------------------------------

  /** Moves every run under way one step. Never throws. */
  async pollRuns(): Promise<void> {
    if (this.stepping || this.stopped) return;
    this.stepping = true;
    let changed = false;
    try {
      const all: { id: string; runs: Run[]; schedule: Schedule | null }[] = [];
      for (const { stored, schedule } of await this.verified()) all.push({ id: stored.id, runs: (await readRuns(stored.id)).runs, schedule });
      // Before the steps: a step adds the session it finds to these maps.
      this.refreshSessions(all);
      for (const { runs, schedule } of all) {
        if (!schedule) continue;
        for (const run of runs) if (!isFinal(run.status) && (await this.step(schedule, run))) changed = true;
      }
    } catch (e) {
      this.d.log(`schedules: following runs failed: ${(e as Error).message}`);
    } finally {
      this.stepping = false;
    }
    if (changed) this.d.onChange();
  }

  /** One step of a run under way; true when its record changed. */
  private async step(s: Schedule, run: Run): Promise<boolean> {
    const now = this.d.now();
    const age = now - Date.parse(run.firedAt);
    if (run.status === 'starting') {
      if (this.inFlight.has(run.id) || age < START_STALE_MS) return false;
      await this.finish(s.id, run.id, 'failed', { error: 'interrupted' });
      return true;
    }
    if (!run.bgId) {
      await this.finish(s.id, run.id, 'failed', { error: 'start-failed' });
      return true;
    }
    let sid = run.sessionId;
    if (!sid) {
      const live = await this.d.listLive().catch(() => null);
      sid = live?.find((l) => l.bgId === run.bgId)?.sessionId;
      if (sid) {
        const found = sid;
        await this.patchRun(s.id, run.id, (r) => (r.sessionId = found));
        this.sessions.bySession.set(found, s.id);
      } else {
        if (age > CONNECT_TIMEOUT_MS) {
          await this.finish(s.id, run.id, 'failed', { error: 'not-connected' });
          return true;
        }
        return false;
      }
    }
    if (!run.deliveredAt) {
      if (!(await this.d.isConnected(sid).catch(() => false))) {
        if (age > CONNECT_TIMEOUT_MS) {
          await this.finish(s.id, run.id, 'failed', { error: 'not-connected' });
          return true;
        }
        return Boolean(!run.sessionId);
      }
      const target = sid;
      // Under the lock and only if no hub sent it yet: a hub swap mid-run never queues the task twice.
      let failed = false;
      await withSchedulesLock(async () => {
        const f = await readRuns(s.id);
        const r = f.runs.find((x) => x.id === run.id);
        if (!r || r.deliveredAt || isFinal(r.status)) return;
        try {
          const m = await this.d.send(target, s.prompt);
          r.messageId = m.id;
          r.deliveredAt = new Date(this.d.now()).toISOString();
          await writeRuns(s.id, f);
        } catch (e) {
          this.d.log(`schedules: ${s.id} run ${run.id}: the task could not be queued: ${(e as Error).message}`);
          failed = true;
        }
      });
      if (failed && age > CONNECT_TIMEOUT_MS) {
        await this.finish(s.id, run.id, 'failed', { error: 'send-failed' });
      }
      return true;
    }
    const view = await this.d.sessionView(sid).catch(() => undefined);
    if (!view || view.state === 'disconnected') {
      await this.finish(s.id, run.id, 'stopped');
      return true;
    }
    if (view.state === 'busy' && age > s.maxMinutes * 60_000) {
      const configDir = await this.d.configDirOf(s.cwd).catch(() => undefined);
      const r = await this.d.manage('stop', run.bgId, configDir).catch((e) => ({ ok: false as const, error: (e as Error).message }));
      if (!r.ok) this.d.log(`schedules: claude stop ${run.bgId} failed: ${r.error}`);
      await this.finish(s.id, run.id, 'timed-out');
      return true;
    }
    if (view.state === 'waiting' || view.needsInput) {
      if (run.status === 'waiting') return false;
      const q = view.pendingQuestion?.questions[0]?.question;
      await this.patchRun(s.id, run.id, (r) => {
        r.status = 'waiting';
        if (q) r.summary = firstLine(q);
      });
      return true;
    }
    if (view.state === 'idle' && run.messageId && !view.pendingAppMessageIds.includes(run.messageId)) {
      const events = await this.d.events(sid).catch(() => [] as ChatEvent[]);
      const at = events.findIndex((e) => e.kind === 'user' && e.appMessageId === run.messageId);
      const reply = at >= 0 ? events.slice(at + 1).filter((e): e is Extract<ChatEvent, { kind: 'assistant' }> => e.kind === 'assistant').at(-1) : undefined;
      if (reply) {
        await this.finish(s.id, run.id, 'done', { summary: firstLine(reply.text) });
        return true;
      }
    }
    if (run.status === 'waiting' && view.state === 'busy') {
      await this.patchRun(s.id, run.id, (r) => (r.status = 'running'));
      return true;
    }
    return false;
  }

  /** The hub must stay up: a run is starting or working, or a slot is near. */
  async holdsHub(): Promise<boolean> {
    const now = this.d.now();
    for (const { schedule } of await this.verified()) {
      if (!schedule) continue;
      const runs = (await readRuns(schedule.id)).runs;
      if (runs.some((r) => r.status === 'starting' || r.status === 'running')) return true;
      if (schedule.paused) continue;
      const next = nextSlot(schedule, now);
      if (next !== null && next - now <= HOLD_BEFORE_MS) return true;
    }
    return false;
  }
}

/** A view of a stored entry that failed its signature (or is malformed): only what can be shown safely. */
function looseSchedule(s: StoredSchedule): Schedule {
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  return {
    id: s.id,
    name: str(s.name, 80) || s.id,
    prompt: str(s.prompt, 2000),
    cwd: str(s.cwd, 4096),
    frequency: { kind: 'daily' },
    time: typeof s.time === 'string' && /^\d\d:\d\d$/.test(s.time) ? s.time : '00:00',
    mode: s.mode === 'manual' ? 'manual' : 'auto',
    maxMinutes: 30,
    keepRuns: 32,
    askMissed: true,
    notify: false,
    timezone: typeof s.timezone === 'string' ? s.timezone.slice(0, 64) : 'UTC',
    paused: true,
    createdAt: str(s.createdAt, 40),
    updatedAt: str(s.updatedAt, 40),
  };
}
