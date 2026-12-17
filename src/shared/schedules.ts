// Scheduled tasks (spec 2026-12-12-scheduled-tasks): the types the hub and the app share, the rules a schedule must
// pass (checked again by the hub on every save), and the slot arithmetic in a time zone (DST-safe, no library).
import { MAX_MESSAGE_TEXT } from './limits.js';

export type Frequency = { kind: 'daily' } | { kind: 'weekdays'; days: number[] } | { kind: 'monthly'; day: number };
/** `manual`: Claude Code asks before every action that needs a permission; `auto`: it approves what is safe. */
export type ScheduleMode = 'auto' | 'manual';
export const SCHEDULE_MODES: readonly ScheduleMode[] = ['auto', 'manual'];

/** What the person fills in (the form, or the draft Claude proposes). */
export type ScheduleDraft = {
  name: string;
  prompt: string;
  cwd: string;
  frequency: Frequency;
  /** HH:MM, 24 h, in the schedule's time zone. */
  time: string;
  model?: string;
  effort?: string;
  mode: ScheduleMode;
  /** Minutes a run may work before it is stopped. */
  maxMinutes: number;
  /** Runs kept in the history (older ones are removed, with their sessions). */
  keepRuns: number;
  /** Ask before running a missed run (else it runs at once, late). */
  askMissed: boolean;
  /** A system notification when a run ends, fails or waits for the person. */
  notify: boolean;
};

export type Schedule = ScheduleDraft & {
  id: string;
  /** IANA time zone the time is read in (the hub's when saved). */
  timezone: string;
  paused: boolean;
  createdAt: string;
  updatedAt: string;
};

export type RunStatus = 'starting' | 'running' | 'waiting' | 'done' | 'failed' | 'timed-out' | 'stopped' | 'skipped' | 'missed';
export const FINAL_STATUSES: readonly RunStatus[] = ['done', 'failed', 'timed-out', 'stopped', 'skipped', 'missed'];
export const isFinal = (s: RunStatus) => FINAL_STATUSES.includes(s);

/**
 * A manual run that covers a missed slot (its task done by hand): one still under way, or one whose task was
 * delivered. A run that ended without its task delivered (it never started or connected) covers nothing.
 */
export const coversMissed = (r: Run) => r.trigger === 'manual' && !(isFinal(r.status) && !r.deliveredAt);

/** Why a run failed or was skipped: a fixed code the app translates (never claude's own text). */
export type RunError =
  | 'home-folder'
  | 'folder-missing'
  | 'untrusted'
  | 'claude-missing'
  | 'start-failed'
  | 'not-connected'
  | 'send-failed'
  | 'interrupted'
  | 'already-running'
  | 'invalid-signature';

export type Run = {
  id: string;
  /** The slot this run stands for (ISO); absent for "Run now". */
  slot?: string;
  trigger: 'schedule' | 'manual' | 'missed' | 'late';
  firedAt: string;
  status: RunStatus;
  bgId?: string;
  sessionId?: string;
  /** The task prompt was queued (inbox message id). */
  messageId?: string;
  deliveredAt?: string;
  endedAt?: string;
  /** First line of Claude's last reply (done) or what it asks (waiting), short. */
  summary?: string;
  error?: RunError;
  /**
   * A missed record: how many slots it stands for, and what the person decided. `covered`: a manual run that started
   * after the slot did the task, so nothing is asked (`coveredBy` is that run's id, `coveredAt` its start).
   */
  missedCount?: number;
  decision?: 'pending' | 'skipped' | 'ran' | 'covered';
  coveredBy?: string;
  coveredAt?: string;
};

/** What GET /api/schedules gives for each schedule. */
export type ScheduleView = Schedule & {
  /** The signature did not check out: never run, only deletable. */
  invalid?: true;
  nextRunAt?: string;
  runs: Run[];
};

export type OsSchedulerKind = 'systemd' | 'cron' | 'launchd' | 'schtasks';

export type SchedulesResponse = {
  schedules: ScheduleView[];
  /** The system scheduler that wakes the hub, or null when none was found (runs only while the hub is up). */
  osScheduler: OsSchedulerKind | null;
  /** Windows: Task Scheduler support is not tested on a real machine yet. */
  experimental?: true;
  /** The OS entry of these schedules could not be written (ids). */
  wakeFailed?: string[];
  maxKeepRuns: number;
};

export const MAX_NAME = 80;
export const MAX_PROMPT = MAX_MESSAGE_TEXT;
export const MIN_MINUTES = 5;
export const MAX_MINUTES = 720;
export const DEFAULT_MINUTES = 30;
export const DEFAULT_KEEP = 32;
export const MAX_KEEP = 200;
/** Model aliases and efforts the form offers ('' keeps Claude Code's default), as the "+" dialog. */
export const SCHEDULE_MODELS = ['', 'opus', 'sonnet', 'haiku', 'fable'] as const;
export const SCHEDULE_EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\x00-\x1f\x7f]/;

export const isScheduleId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{12}$/.test(v);
export const isRunId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{12}$/.test(v);
export const validTime = (v: unknown): v is string => typeof v === 'string' && TIME_RE.test(v);
export const validScheduleName = (v: unknown): v is string => typeof v === 'string' && v.trim() === v && v.length >= 1 && v.length <= MAX_NAME && !CONTROL_RE.test(v);
export const validPrompt = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= MAX_PROMPT;
export const validModel = (v: unknown): boolean => v === undefined || (typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}(\[1m\])?$/.test(v));
export const validEffort = (v: unknown): boolean => v === undefined || (typeof v === 'string' && ['low', 'medium', 'high', 'xhigh', 'max'].includes(v));

export function validFrequency(f: unknown): f is Frequency {
  if (!f || typeof f !== 'object') return false;
  const x = f as Record<string, unknown>;
  if (x.kind === 'daily') return Object.keys(x).length === 1;
  if (x.kind === 'weekdays') {
    const d = x.days;
    return Array.isArray(d) && d.length >= 1 && d.length <= 7 && d.every((n) => Number.isInteger(n) && n >= 0 && n <= 6) && new Set(d).size === d.length;
  }
  if (x.kind === 'monthly') return Number.isInteger(x.day) && (x.day as number) >= 1 && (x.day as number) <= 28;
  return false;
}

const intIn = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** The fields of a draft that fail the rules (empty: valid). The folder is checked by the hub on its own. */
export function draftProblems(d: Partial<ScheduleDraft>): (keyof ScheduleDraft)[] {
  const bad: (keyof ScheduleDraft)[] = [];
  if (!validScheduleName(d.name)) bad.push('name');
  if (!validPrompt(d.prompt)) bad.push('prompt');
  if (typeof d.cwd !== 'string' || d.cwd === '') bad.push('cwd');
  if (!validFrequency(d.frequency)) bad.push('frequency');
  if (!validTime(d.time)) bad.push('time');
  if (!validModel(d.model)) bad.push('model');
  if (!validEffort(d.effort)) bad.push('effort');
  if (!SCHEDULE_MODES.includes(d.mode as ScheduleMode)) bad.push('mode');
  if (!intIn(d.maxMinutes, MIN_MINUTES, MAX_MINUTES)) bad.push('maxMinutes');
  if (!intIn(d.keepRuns, 1, MAX_KEEP)) bad.push('keepRuns');
  if (typeof d.askMissed !== 'boolean') bad.push('askMissed');
  if (typeof d.notify !== 'boolean') bad.push('notify');
  return bad;
}

/** Only the draft fields, in a fixed order, with sorted weekdays; optional ones left out when empty. */
export function cleanDraft(d: ScheduleDraft): ScheduleDraft {
  const frequency: Frequency =
    d.frequency.kind === 'weekdays' ? { kind: 'weekdays', days: [...d.frequency.days].sort((a, b) => a - b) } : d.frequency.kind === 'monthly' ? { kind: 'monthly', day: d.frequency.day } : { kind: 'daily' };
  return {
    name: d.name,
    prompt: d.prompt,
    cwd: d.cwd,
    frequency,
    time: d.time,
    ...(d.model ? { model: d.model } : {}),
    ...(d.effort ? { effort: d.effort } : {}),
    mode: d.mode,
    maxMinutes: d.maxMinutes,
    keepRuns: d.keepRuns,
    askMissed: d.askMissed,
    notify: d.notify,
  };
}

// ---- Time in a zone -------------------------------------------------------------------------------------------

export const isTimeZone = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export type LocalDate = { y: number; m: number; d: number };

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(instant: number, tz: string): { y: number; m: number; d: number; h: number; mi: number; s: number } {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    formatters.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(instant))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour === 24 ? 0 : p.hour, mi: p.minute, s: p.second };
}

/** Milliseconds the zone is ahead of UTC at `instant`. */
function offsetAt(instant: number, tz: string): number {
  const p = partsIn(instant, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(instant / 1000) * 1000;
}

/**
 * The instant of wall-clock `h:mi` on local date `date` in `tz`. A time that does not exist (the spring DST gap)
 * lands after the gap; a repeated one (autumn) gives its first occurrence.
 */
export function zonedInstant(date: LocalDate, h: number, mi: number, tz: string): number {
  const wall = Date.UTC(date.y, date.m - 1, date.d, h, mi);
  const first = wall - offsetAt(wall, tz);
  const second = wall - offsetAt(first, tz);
  if (second === first) return first;
  // The offset changed between the guesses: try both and keep the earliest that shows this wall time.
  const options = [first, second].filter((t) => {
    const p = partsIn(t, tz);
    return p.y === date.y && p.m === date.m && p.d === date.d && p.h === h && p.mi === mi;
  });
  return options.length ? Math.min(...options) : Math.max(first, second);
}

export function localDateOf(instant: number, tz: string): LocalDate {
  const p = partsIn(instant, tz);
  return { y: p.y, m: p.m, d: p.d };
}

/** The local date `n` days after `date` (calendar arithmetic, no zone involved). */
export function addDays(date: LocalDate, n: number): LocalDate {
  const t = new Date(Date.UTC(date.y, date.m - 1, date.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const weekday = (date: LocalDate) => new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay();

export function runsOn(f: Frequency, date: LocalDate): boolean {
  if (f.kind === 'daily') return true;
  if (f.kind === 'weekdays') return f.days.includes(weekday(date));
  return date.d === f.day;
}

type SlotRule = { frequency: Frequency; time: string; timezone: string };

function slotOn(rule: SlotRule, date: LocalDate): number {
  const [h, mi] = rule.time.split(':').map(Number);
  return zonedInstant(date, h, mi, rule.timezone);
}

/** The latest slot at or before `now` (within the last 62 days), or null. */
export function latestSlot(rule: SlotRule, now: number): number | null {
  const today = localDateOf(now, rule.timezone);
  for (let i = 0; i <= 62; i++) {
    const date = addDays(today, -i);
    if (!runsOn(rule.frequency, date)) continue;
    const t = slotOn(rule, date);
    if (t <= now) return t;
  }
  return null;
}

/** The first slot after `now` (within the next 62 days), or null. */
export function nextSlot(rule: SlotRule, now: number): number | null {
  const today = localDateOf(now, rule.timezone);
  for (let i = -1; i <= 62; i++) {
    const date = addDays(today, i);
    if (!runsOn(rule.frequency, date)) continue;
    const t = slotOn(rule, date);
    if (t > now) return t;
  }
  return null;
}

/** How many slots fall in (after, upTo]; at most `cap`. */
export function slotsBetween(rule: SlotRule, after: number, upTo: number, cap = 400): number {
  let n = 0;
  let t = after;
  while (n < cap) {
    const s = nextSlot(rule, t);
    if (s === null || s > upTo) break;
    n++;
    t = s;
  }
  return n;
}
