// Scheduled tasks in the app (spec 2026-12-12-scheduled-tasks): loading them, what the footer button counts, the
// missed runs to ask about, the notifications of runs, and the texts of a schedule (frequency, model, dates).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Frequency, Run, ScheduleView, SchedulesResponse } from '@shared/schedules';
import { FINAL_STATUSES } from '@shared/schedules';
import * as api from './api';
import type { Language } from './api';
import type { T } from './i18n';
import { notificationsEnabled, pageAttentive } from './notify';

/** How often the list is asked while the Schedules page is open, and otherwise (the badge, notifications, missed runs). */
export const SCHEDULES_POLL_OPEN_MS = 4_000;
export const SCHEDULES_POLL_MS = 20_000;

export type SchedulesState = { data: SchedulesResponse | null; failed: boolean; refresh: () => Promise<void> };

export function useSchedules(open: boolean): SchedulesState {
  const [data, setData] = useState<SchedulesResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const live = useRef(true);
  const refresh = useCallback(async () => {
    try {
      const r = await api.listSchedules();
      if (!live.current) return;
      // Anything but the expected shape (a hub that does not know the route answered something else): no data.
      setData(r && Array.isArray(r.schedules) ? r : null);
      setFailed(false);
    } catch (e) {
      // A hub without schedules (an older one during a swap) answers 404: nothing to show.
      if (live.current) setFailed((e as { status?: number } | null)?.status !== 404);
    }
  }, []);
  useEffect(() => {
    live.current = true;
    void refresh();
    const id = setInterval(() => void refresh(), open ? SCHEDULES_POLL_OPEN_MS : SCHEDULES_POLL_MS);
    return () => {
      live.current = false;
      clearInterval(id);
    };
  }, [open, refresh]);
  return { data, failed, refresh };
}

export const isActiveRun = (r: Run) => !FINAL_STATUSES.includes(r.status);
export const lastRun = (s: ScheduleView): Run | undefined => s.runs.find((r) => r.status !== 'missed' && r.status !== 'skipped') ?? s.runs[0];
export const pendingMissed = (s: ScheduleView): Run | undefined => s.runs.find((r) => r.status === 'missed' && r.decision === 'pending');

export type CardState = 'active' | 'running' | 'waiting' | 'failed' | 'paused' | 'invalid';

export function cardState(s: ScheduleView): CardState {
  if (s.invalid) return 'invalid';
  const active = s.runs.find(isActiveRun);
  if (active) return active.status === 'waiting' ? 'waiting' : 'running';
  if (s.paused) return 'paused';
  const last = s.runs.find((r) => r.status !== 'skipped' && r.status !== 'missed');
  if (last && (last.status === 'failed' || last.status === 'timed-out')) return 'failed';
  return 'active';
}

/** What the footer button counts: schedules that failed, wait for the person, have a missed run to decide, or are invalid. */
export function attentionCount(d: SchedulesResponse | null): number {
  if (!d) return 0;
  return d.schedules.filter((s) => {
    const c = cardState(s);
    return c === 'failed' || c === 'waiting' || c === 'invalid' || !!pendingMissed(s);
  }).length;
}

export type MissedItem = { schedule: ScheduleView; run: Run };
export const missedRuns = (d: SchedulesResponse | null): MissedItem[] =>
  (d?.schedules ?? []).flatMap((s) => {
    const run = s.invalid ? undefined : pendingMissed(s);
    return run ? [{ schedule: s, run }] : [];
  });

/** The run statuses a notification is shown for (when the schedule asks for one). */
export type RunAlert = 'done' | 'failed' | 'timed-out' | 'waiting' | 'stopped';

/** What changed in a run between two lists that calls the person, or null. */
export function runAlert(prev: Run | undefined, next: Run): RunAlert | null {
  if (!prev || prev.status === next.status) return null;
  if (next.status === 'done' || next.status === 'failed' || next.status === 'timed-out' || next.status === 'waiting' || next.status === 'stopped') return next.status;
  return null;
}

/**
 * One system notification per run that ends, fails or starts waiting, for schedules with "notify" on and only with
 * the app's notifications on and the person away. A fixed phrase and the schedule's name, nothing of the conversation.
 */
export function useScheduleNotifications(d: SchedulesResponse | null, t: T, onOpen: (s: ScheduleView, r: Run) => void): void {
  const prev = useRef<Map<string, Run> | null>(null);
  const tRef = useRef(t);
  const openRef = useRef(onOpen);
  useEffect(() => {
    tRef.current = t;
    openRef.current = onOpen;
  });
  useEffect(() => {
    if (!d) return;
    const before = prev.current;
    prev.current = new Map(d.schedules.flatMap((s) => s.runs.map((r) => [r.id, r] as const)));
    if (!before || !notificationsEnabled() || pageAttentive()) return;
    for (const s of d.schedules) {
      if (!s.notify || s.invalid) continue;
      for (const r of s.runs) {
        const alert = runAlert(before.get(r.id), r);
        if (!alert) continue;
        try {
          const n = new Notification(s.name.length > 60 ? `${s.name.slice(0, 59)}…` : s.name, { body: tRef.current(`ui.schedules.notify.${alert}`), tag: `acc-run-${r.id}` });
          n.onclick = () => {
            try {
              window.focus();
            } catch {
              /* refused */
            }
            openRef.current(s, r);
            n.close();
          };
        } catch {
          /* not allowed here */
        }
      }
    }
  }, [d]);
}

// ---- Texts ----------------------------------------------------------------------------------------------------

const REF_SUNDAY = Date.UTC(2026, 0, 4); // a Sunday
/** Short weekday names in the language, Sunday first. */
export function weekdayNames(lang: Language, style: 'short' | 'long' = 'short'): string[] {
  return Array.from({ length: 7 }, (_, i) => new Date(REF_SUNDAY + i * 86_400_000).toLocaleDateString(lang, { weekday: style, timeZone: 'UTC' }));
}

export function frequencyText(f: Frequency, time: string, lang: Language, t: T): string {
  if (f.kind === 'daily') return t('ui.schedules.freq.daily', { time });
  if (f.kind === 'monthly') return t('ui.schedules.freq.monthly', { day: f.day, time });
  const days = [...f.days].sort((a, b) => a - b);
  if (days.length === 5 && days.join() === '1,2,3,4,5') return t('ui.schedules.freq.workdays', { time });
  if (days.length === 7) return t('ui.schedules.freq.daily', { time });
  const names = weekdayNames(lang);
  return t('ui.schedules.freq.weekdays', { days: days.map((d) => names[d]).join(', '), time });
}

/** A model id as people read it: "opus" → "Opus" (the cards, the detail and the form show the same name). */
export const modelName = (m: string): string => m.charAt(0).toUpperCase() + m.slice(1);

export function modelText(s: Pick<ScheduleView, 'model' | 'effort'>, t: T): string {
  const model = s.model ? modelName(s.model) : t('ui.schedules.defaultModel');
  return s.effort ? `${model} · ${t(`ui.schedules.effort.${s.effort}`)}` : model;
}

/** "08:07": the local hour and minute of a time, or '' when it does not read. */
export function clockText(iso: string | undefined, lang: Language): string {
  const d = new Date(iso ?? '');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today 08:07", "yesterday 09:07", "tomorrow 08:07", "Sat 13/12 08:07". */
export function whenText(iso: string, lang: Language, t: T, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const days = Math.round((dayStart(d) - dayStart(now)) / 86_400_000);
  if (days === 0) return t('ui.schedules.today', { time });
  if (days === -1) return t('ui.schedules.yesterday', { time });
  if (days === 1) return t('ui.schedules.tomorrow', { time });
  const date = d.toLocaleDateString(lang, { weekday: 'short', day: '2-digit', month: '2-digit' });
  return t('ui.schedules.onDate', { date, time });
}

/** How long a run took (or has taken), or ''. */
export function runDuration(r: Run, now = Date.now()): number | null {
  const start = Date.parse(r.firedAt);
  const end = r.endedAt ? Date.parse(r.endedAt) : isActiveRun(r) ? now : NaN;
  return Number.isNaN(start) || Number.isNaN(end) ? null : end - start;
}

/** The second line of a run: Claude's summary, the error, or the missed decision. */
export function runDetail(r: Run, t: T, lang: Language = 'en'): string {
  if (r.status === 'missed') {
    const time = r.decision === 'covered' ? clockText(r.coveredAt, lang) : '';
    const base = r.decision === 'covered' && !time ? t('ui.schedules.run.missed.coveredNoTime') : t(`ui.schedules.run.missed.${r.decision ?? 'pending'}`, { time });
    return r.missedCount && r.missedCount > 1 ? `${base} · ${t('ui.schedules.run.times', { n: r.missedCount })}` : base;
  }
  if (r.error) return t(`ui.schedules.run.error.${r.error}`);
  if (r.summary) return r.summary;
  return t(`ui.schedules.run.status.${r.status}`);
}

/** The draft fields a hub error named, as form field ids. */
export const errorFields = (e: unknown): string[] => {
  const f = (e as { fields?: unknown } | null)?.fields;
  return Array.isArray(f) ? f.filter((x): x is string => typeof x === 'string') : [];
};

/** The hub said the missed run is no longer pending (a manual run covered it, or another tab decided it). */
export const isNotMissed = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === 'not-missed';

/** The translated message of a hub error on save or an action. */
export function scheduleErrorText(e: unknown, t: T): string {
  const code = (e as { code?: unknown } | null)?.code;
  const known = ['home-folder', 'folder-missing', 'folder-outside', 'busy', 'invalid-signature', 'too-many', 'invalid', 'not-missed'];
  return typeof code === 'string' && known.includes(code) ? t(`ui.schedules.errors.${code}`) : t('ui.schedules.errors.failed');
}

// ---- Windows notice -------------------------------------------------------------------------------------------

const WIN_KEY = 'acc.schedulesWindowsSeen';
export function windowsNoticeSeen(): boolean {
  try {
    return localStorage.getItem(WIN_KEY) === '1';
  } catch {
    return false;
  }
}
export function saveWindowsNoticeSeen(): void {
  try {
    localStorage.setItem(WIN_KEY, '1');
  } catch {
    /* lasts until reload */
  }
}
