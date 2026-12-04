// The account's rate-limit usage (the 5-hour and 7-day windows). Only Claude Code's status line input carries
// it (`rate_limits`), so the status line wrapper (statusline.ts) records it here and the hub shows it in the app.
import type { Usage, UsageWindow } from '../shared/types.js';
import { paths } from './paths.js';
import { plainReader, writeJsonAtomic, type StateReader } from './fsAtomic.js';

/** resets_at comes as Unix seconds; an ISO date is accepted too. Anything else is no date. */
function toIso(v: unknown): string | null {
  let ms: number;
  if (typeof v === 'number') ms = v < 1e12 ? v * 1000 : v;
  else if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v)) ms = Number(v) * 1000;
  else if (typeof v === 'string') ms = Date.parse(v);
  else return null;
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

function toWindow(raw: unknown): UsageWindow | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { used_percentage?: unknown; resets_at?: unknown };
  const pct = typeof r.used_percentage === 'string' ? Number(r.used_percentage) : r.used_percentage;
  const resetsAt = toIso(r.resets_at);
  if (typeof pct !== 'number' || !Number.isFinite(pct) || resetsAt === null) return undefined;
  return { usedPercentage: Math.min(100, Math.max(0, Math.round(pct * 10) / 10)), resetsAt };
}

/** The usage in a status line input, or null when it carries none (API key users, older Claude Code). */
export function usageFromStatusInput(input: unknown, now = new Date()): Usage | null {
  const limits = (input as { rate_limits?: { five_hour?: unknown; seven_day?: unknown } } | null)?.rate_limits;
  if (!limits || typeof limits !== 'object') return null;
  const fiveHour = toWindow(limits.five_hour);
  const sevenDay = toWindow(limits.seven_day);
  if (!fiveHour && !sevenDay) return null;
  return { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}), updatedAt: now.toISOString() };
}

const sameWindow = (a?: UsageWindow, b?: UsageWindow) =>
  a?.usedPercentage === b?.usedPercentage && a?.resetsAt === b?.resetsAt;

/** How long an unchanged value is not rewritten: the status line runs often, the app only needs "still current". */
const REWRITE_AFTER_MS = 60_000;

/** Records the usage unless the file already says the same and is recent (keeps disk writes rare). */
export async function recordUsage(u: Usage): Promise<boolean> {
  const prev = await readUsage();
  if (
    prev &&
    sameWindow(prev.fiveHour, u.fiveHour) &&
    sameWindow(prev.sevenDay, u.sevenDay) &&
    Date.parse(u.updatedAt) - Date.parse(prev.updatedAt) < REWRITE_AFTER_MS
  )
    return false;
  await writeJsonAtomic(paths().usageFile, u);
  return true;
}

/** A status line whose command runs the copied wrapper (any node path: the user may move node). */
export function isWrapperStatusLine(sl: unknown): boolean {
  return !!sl && typeof sl === 'object' && typeof (sl as { command?: unknown }).command === 'string' &&
    ((sl as { command: string }).command).includes(paths().statuslineScript.replace(/\\/g, '/'));
}

/**
 * True when `settingsFile` was read and its status line is not the wrapper: the usage record stops updating
 * (another tool or session replaced the status line after `usage on`). False when unknown (no file, bad JSON).
 */
export async function statuslineDetached(settingsFile: string, read: StateReader = plainReader): Promise<boolean> {
  const s = await read.json<{ statusLine?: unknown }>(settingsFile);
  return !!s && typeof s === 'object' && !isWrapperStatusLine(s.statusLine);
}

/** The recorded usage, re-validated (the file is outside the hub's control). */
export async function readUsage(read: StateReader = plainReader): Promise<Usage | null> {
  const d = await read.json<{ fiveHour?: unknown; sevenDay?: unknown; updatedAt?: unknown }>(paths().usageFile);
  if (!d || typeof d !== 'object' || typeof d.updatedAt !== 'string' || Number.isNaN(Date.parse(d.updatedAt))) return null;
  const valid = (w: unknown): UsageWindow | undefined => {
    if (!w || typeof w !== 'object') return undefined;
    const { usedPercentage, resetsAt } = w as { usedPercentage?: unknown; resetsAt?: unknown };
    if (typeof usedPercentage !== 'number' || !Number.isFinite(usedPercentage) || usedPercentage < 0 || usedPercentage > 100) return undefined;
    if (typeof resetsAt !== 'string' || Number.isNaN(Date.parse(resetsAt))) return undefined;
    return { usedPercentage, resetsAt: new Date(resetsAt).toISOString() };
  };
  const fiveHour = valid(d.fiveHour);
  const sevenDay = valid(d.sevenDay);
  if (!fiveHour && !sevenDay) return null;
  return { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}), updatedAt: new Date(d.updatedAt).toISOString() };
}
