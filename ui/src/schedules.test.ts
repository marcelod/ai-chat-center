import { describe, expect, it } from 'vitest';
import type { Run, ScheduleView, SchedulesResponse } from '@shared/schedules';
import { translate } from './i18n';
import { attentionCount, cardState, frequencyText, isNotMissed, missedRuns, modelText, runAlert, runDetail, scheduleErrorText, weekdayNames, whenText } from './schedules';

// Spec 2026-12-12-scheduled-tasks: what the app derives from the schedule list.

const t = (k: string, v?: Record<string, string | number>) => translate('en', k, v);
const run = (o: Partial<Run> = {}): Run => ({ id: 'r1', trigger: 'schedule', firedAt: '2026-12-12T11:07:00Z', status: 'done', ...o });
const sched = (o: Partial<ScheduleView> = {}): ScheduleView => ({
  id: 'abc123def456',
  name: 'Changelog',
  prompt: 'Read it',
  cwd: '/home/u/proj',
  frequency: { kind: 'daily' },
  time: '08:07',
  mode: 'auto',
  maxMinutes: 30,
  keepRuns: 32,
  askMissed: true,
  notify: true,
  timezone: 'UTC',
  paused: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  runs: [],
  ...o,
});
const resp = (schedules: ScheduleView[]): SchedulesResponse => ({ schedules, osScheduler: 'systemd', maxKeepRuns: 200 });

describe('card state', () => {
  it('active, running, waiting, failed, paused, invalid', () => {
    expect(cardState(sched())).toBe('active');
    expect(cardState(sched({ runs: [run({ status: 'running' })] }))).toBe('running');
    expect(cardState(sched({ runs: [run({ status: 'waiting' })] }))).toBe('waiting');
    expect(cardState(sched({ runs: [run({ status: 'failed' }), run({ id: 'r0' })] }))).toBe('failed');
    expect(cardState(sched({ runs: [run({ status: 'skipped' }), run({ id: 'r0', status: 'timed-out' })] }))).toBe('failed');
    expect(cardState(sched({ paused: true, runs: [run({ status: 'failed' })] }))).toBe('paused');
    expect(cardState(sched({ invalid: true }))).toBe('invalid');
  });

  it('the footer counts failed, waiting, invalid and missed ones once each', () => {
    const missed = run({ status: 'missed', decision: 'pending' });
    expect(attentionCount(resp([sched(), sched({ runs: [run({ status: 'failed' })] }), sched({ runs: [missed] }), sched({ invalid: true }), sched({ runs: [missed, run({ id: 'x', status: 'failed' })] })]))).toBe(4);
    expect(attentionCount(null)).toBe(0);
  });

  it('missed runs to decide: pending only, never from an invalid schedule', () => {
    const pending = run({ status: 'missed', decision: 'pending' });
    const items = missedRuns(resp([sched({ runs: [pending] }), sched({ id: 'b', runs: [run({ status: 'missed', decision: 'skipped' })] }), sched({ id: 'c', invalid: true, runs: [pending] })]));
    expect(items.map((i) => i.schedule.id)).toEqual(['abc123def456']);
  });

  it('a missed run covered by a manual run is not asked nor counted (backlog 2026-12-16)', () => {
    const covered = run({ status: 'missed', decision: 'covered', coveredBy: 'man000000001', coveredAt: '2026-12-12T12:12:00Z' });
    const data = resp([sched({ runs: [run({ id: 'man000000001', trigger: 'manual' }), covered] })]);
    expect(missedRuns(data)).toEqual([]);
    expect(attentionCount(data)).toBe(0);
    expect(isNotMissed({ code: 'not-missed' })).toBe(true);
    expect(isNotMissed({ code: 'busy' })).toBe(false);
    expect(isNotMissed(null)).toBe(false);
  });
});

describe('texts', () => {
  it('frequency', () => {
    expect(frequencyText({ kind: 'daily' }, '08:07', 'en', t)).toBe('Every day 08:07');
    expect(frequencyText({ kind: 'weekdays', days: [1, 2, 3, 4, 5] }, '09:00', 'en', t)).toBe('Weekdays 09:00');
    expect(frequencyText({ kind: 'weekdays', days: [5] }, '18:00', 'en', t)).toBe(`${weekdayNames('en')[5]} 18:00`);
    expect(frequencyText({ kind: 'monthly', day: 1 }, '10:00', 'en', t)).toBe('Day 1 of each month 10:00');
    expect(frequencyText({ kind: 'daily' }, '08:07', 'pt-BR', (k, v) => translate('pt-BR', k, v))).toBe('Todo dia 08:07');
  });

  it('model and effort', () => {
    expect(modelText({ model: 'opus', effort: 'medium' }, t)).toBe('Opus · medium');
    expect(modelText({}, t)).toBe('Default model');
  });

  it('dates relative to today', () => {
    const now = new Date(2026, 11, 12, 10, 0);
    expect(whenText(new Date(2026, 11, 12, 8, 7).toISOString(), 'en', t, now)).toBe('today 08:07');
    expect(whenText(new Date(2026, 11, 11, 9, 7).toISOString(), 'en', t, now)).toBe('yesterday 09:07');
    expect(whenText(new Date(2026, 11, 13, 8, 7).toISOString(), 'en', t, now)).toBe('tomorrow 08:07');
    expect(whenText(new Date(2026, 11, 1, 8, 7).toISOString(), 'en', t, now)).toMatch(/08:07$/);
  });

  it('run detail: the summary, the error or the missed decision', () => {
    expect(runDetail(run({ summary: '5 versions' }), t)).toBe('5 versions');
    expect(runDetail(run({ status: 'failed', error: 'home-folder' }), t)).toMatch(/home folder/);
    expect(runDetail(run({ status: 'missed', decision: 'skipped', missedCount: 3 }), t)).toBe('The computer was off; you chose to skip · 3 times');
    expect(runDetail(run({ status: 'stopped' }), t)).toBe('The session ended');
    // Covered by a manual run: its local time (built in the machine's zone, as the dates above).
    const at = new Date(2026, 11, 16, 9, 12).toISOString();
    expect(runDetail(run({ status: 'missed', decision: 'covered', coveredAt: at }), t, 'en')).toBe('Covered by the manual run at 09:12');
    expect(runDetail(run({ status: 'missed', decision: 'covered', coveredAt: at, missedCount: 2 }), (k, v) => translate('pt-BR', k, v), 'pt-BR')).toBe('Coberta pela execução manual das 09:12 · 2 vezes');
    expect(runDetail(run({ status: 'missed', decision: 'covered' }), t)).toBe('Covered by a manual run');
  });

  it('hub errors become fixed texts', () => {
    expect(scheduleErrorText({ code: 'home-folder' }, t)).toMatch(/subfolder/);
    expect(scheduleErrorText({ code: 'weird' }, t)).toBe('That did not work. Try again.');
  });
});

describe('run alerts', () => {
  it('only a change to done, failed, timed out, waiting or stopped', () => {
    expect(runAlert(run({ status: 'running' }), run({ status: 'done' }))).toBe('done');
    expect(runAlert(run({ status: 'running' }), run({ status: 'waiting' }))).toBe('waiting');
    expect(runAlert(run({ status: 'starting' }), run({ status: 'running' }))).toBeNull();
    expect(runAlert(undefined, run({ status: 'done' }))).toBeNull();
    expect(runAlert(run({ status: 'done' }), run({ status: 'done' }))).toBeNull();
  });
});
