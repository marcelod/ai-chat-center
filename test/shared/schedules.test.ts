import { describe, expect, it } from 'vitest';
import {
  cleanDraft,
  draftProblems,
  isTimeZone,
  latestSlot,
  nextSlot,
  slotsBetween,
  validFrequency,
  zonedInstant,
  type ScheduleDraft,
} from '../../src/shared/schedules.js';

// Spec 2026-12-12-scheduled-tasks: the rules of a schedule and the slots in a time zone.

const draft = (o: Partial<ScheduleDraft> = {}): ScheduleDraft => ({
  name: 'Changelog',
  prompt: 'Read the changelog',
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

describe('schedule rules', () => {
  it('a full draft passes; each bad field is named', () => {
    expect(draftProblems(draft())).toEqual([]);
    expect(draftProblems(draft({ name: ' x' }))).toEqual(['name']);
    expect(draftProblems(draft({ name: 'a\nb' }))).toEqual(['name']);
    expect(draftProblems(draft({ prompt: '   ' }))).toEqual(['prompt']);
    expect(draftProblems(draft({ time: '24:00' }))).toEqual(['time']);
    expect(draftProblems(draft({ time: '8:07' }))).toEqual(['time']);
    expect(draftProblems(draft({ model: 'opus; rm' }))).toEqual(['model']);
    expect(draftProblems(draft({ effort: 'huge' }))).toEqual(['effort']);
    expect(draftProblems(draft({ mode: 'bypassPermissions' as never }))).toEqual(['mode']);
    expect(draftProblems(draft({ maxMinutes: 4 }))).toEqual(['maxMinutes']);
    expect(draftProblems(draft({ keepRuns: 201 }))).toEqual(['keepRuns']);
    expect(draftProblems(draft({ askMissed: 'yes' as never }))).toEqual(['askMissed']);
  });

  it('frequencies: every day, distinct weekdays 0-6, a day of the month 1-28', () => {
    expect(validFrequency({ kind: 'daily' })).toBe(true);
    expect(validFrequency({ kind: 'weekdays', days: [1, 3, 5] })).toBe(true);
    expect(validFrequency({ kind: 'weekdays', days: [] })).toBe(false);
    expect(validFrequency({ kind: 'weekdays', days: [1, 1] })).toBe(false);
    expect(validFrequency({ kind: 'weekdays', days: [7] })).toBe(false);
    expect(validFrequency({ kind: 'monthly', day: 28 })).toBe(true);
    expect(validFrequency({ kind: 'monthly', day: 29 })).toBe(false);
    expect(validFrequency({ kind: 'daily', extra: 1 })).toBe(false);
    expect(validFrequency({ kind: 'cron', expr: '* * * * *' })).toBe(false);
  });

  it('cleanDraft keeps only the draft fields, weekdays sorted, empty options left out', () => {
    const d = cleanDraft({ ...draft({ frequency: { kind: 'weekdays', days: [5, 1] }, model: '', effort: '' }), extra: 'x' } as ScheduleDraft);
    expect(d).toEqual({ ...draft({ frequency: { kind: 'weekdays', days: [1, 5] } }) });
    expect('model' in d).toBe(false);
  });

  it('time zones are checked with Intl', () => {
    expect(isTimeZone('America/Sao_Paulo')).toBe(true);
    expect(isTimeZone('Not/AZone')).toBe(false);
    expect(isTimeZone('')).toBe(false);
  });
});

describe('slots in a time zone', () => {
  const rule = (o: Partial<{ frequency: ScheduleDraft['frequency']; time: string; timezone: string }> = {}) => ({ frequency: { kind: 'daily' } as ScheduleDraft['frequency'], time: '08:07', timezone: 'America/Sao_Paulo', ...o });

  it('wall clock in the zone (São Paulo is UTC-3)', () => {
    expect(new Date(zonedInstant({ y: 2026, m: 12, d: 12 }, 8, 7, 'America/Sao_Paulo')).toISOString()).toBe('2026-12-12T11:07:00.000Z');
  });

  it('daily: the latest slot at or before now, the next after it', () => {
    const now = Date.parse('2026-12-12T12:00:00Z'); // 09:00 in São Paulo
    expect(new Date(latestSlot(rule(), now)!).toISOString()).toBe('2026-12-12T11:07:00.000Z');
    expect(new Date(nextSlot(rule(), now)!).toISOString()).toBe('2026-12-13T11:07:00.000Z');
    expect(latestSlot(rule(), Date.parse('2026-12-12T11:07:00Z'))).toBe(Date.parse('2026-12-12T11:07:00Z'));
  });

  it('weekdays and a day of the month', () => {
    const sat = Date.parse('2026-12-12T12:00:00Z'); // Saturday
    const r = rule({ frequency: { kind: 'weekdays', days: [1, 5] }, time: '18:00' });
    expect(new Date(latestSlot(r, sat)!).toISOString()).toBe('2026-12-11T21:00:00.000Z'); // Friday 18:00
    expect(new Date(nextSlot(r, sat)!).toISOString()).toBe('2026-12-14T21:00:00.000Z'); // Monday
    const m = rule({ frequency: { kind: 'monthly', day: 1 }, time: '10:00' });
    expect(new Date(nextSlot(m, sat)!).toISOString()).toBe('2027-01-01T13:00:00.000Z');
    expect(new Date(latestSlot(m, sat)!).toISOString()).toBe('2026-12-01T13:00:00.000Z');
  });

  it('DST: a skipped time runs after the gap, a repeated one once, the offset follows the season', () => {
    const ny = { timezone: 'America/New_York' };
    // 2026-03-08 02:30 does not exist in New York (02:00 -> 03:00).
    const gap = zonedInstant({ y: 2026, m: 3, d: 8 }, 2, 30, 'America/New_York');
    expect(new Date(gap).toISOString()).toBe('2026-03-08T07:30:00.000Z'); // 03:30 EDT
    // 2026-11-01 01:30 happens twice: the first one (EDT).
    expect(new Date(zonedInstant({ y: 2026, m: 11, d: 1 }, 1, 30, 'America/New_York')).toISOString()).toBe('2026-11-01T05:30:00.000Z');
    // 08:00 is 13:00Z in winter and 12:00Z in summer.
    expect(new Date(nextSlot(rule({ ...ny, time: '08:00' }), Date.parse('2026-01-10T00:00:00Z'))!).toISOString()).toBe('2026-01-10T13:00:00.000Z');
    expect(new Date(nextSlot(rule({ ...ny, time: '08:00' }), Date.parse('2026-07-10T00:00:00Z'))!).toISOString()).toBe('2026-07-10T12:00:00.000Z');
    // Across the change, one slot per day.
    expect(slotsBetween(rule({ ...ny, time: '02:30' }), Date.parse('2026-03-07T00:00:00Z'), Date.parse('2026-03-10T00:00:00Z'))).toBe(3);
  });

  it('slotsBetween counts the slots in (after, upTo]', () => {
    const after = Date.parse('2026-12-09T11:07:00Z');
    expect(slotsBetween(rule(), after, Date.parse('2026-12-12T11:07:00Z'))).toBe(3);
    expect(slotsBetween(rule(), after, after)).toBe(0);
  });
});
