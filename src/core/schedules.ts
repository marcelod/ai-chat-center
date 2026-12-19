// The scheduled tasks on disk (spec 2026-12-12-scheduled-tasks): ~/.ai-chat-center/schedules/schedules.json (each
// schedule signed with the install secret) and runs/<id>.json (history and the last slot handled), all 0600 and
// changed only under schedules.lock, so two hubs never fire the same slot.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from './paths.js';
import { ensureDir, readJson, writeJsonAtomic } from './fsAtomic.js';
import { withLock } from './lock.js';
import { installSecret } from './secret.js';
import { cleanDraft, draftProblems, isRunId, isScheduleId, isTimeZone, type Run, type Schedule } from '../shared/schedules.js';

export const scheduleDir = () => path.join(paths().home, 'schedules');
const schedulesFile = () => path.join(scheduleDir(), 'schedules.json');
const runsFile = (id: string) => {
  if (!isScheduleId(id)) throw new Error('invalid schedule id');
  return path.join(scheduleDir(), 'runs', `${id}.json`);
};
const lockFile = () => path.join(scheduleDir(), 'schedules.lock');

/** How long a change waits for the lock before it runs anyway (a stuck holder must not stop the scheduler). */
const LOCK_WAIT_MS = 5000;

/** A stored schedule: the fields and their signature. */
export type StoredSchedule = Schedule & { sig?: string };
export type RunsFile = { lastSlot: string | null; runs: Run[] };

export const newId = () => {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(12);
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
};

/** The signed text: a version tag and every field but the signature, in a fixed order. */
export function canonicalSchedule(s: Schedule): string {
  const d = cleanDraft(s);
  return `sched1|${JSON.stringify([s.id, s.timezone, s.paused, s.createdAt, s.updatedAt, d.name, d.prompt, d.cwd, d.frequency, d.time, d.model ?? null, d.effort ?? null, d.mode, d.maxMinutes, d.keepRuns, d.askMissed, d.notify])}`;
}

const mac = (secret: string, s: Schedule) => crypto.createHmac('sha256', secret).update(canonicalSchedule(s)).digest('hex');

/** The schedule with only its own fields and a fresh signature. */
export async function signSchedule(s: Schedule): Promise<StoredSchedule> {
  const plain = plainSchedule(s);
  return { ...plain, sig: mac(await installSecret(), plain) };
}

/** True only for a well-formed schedule signed with `secret`. */
export function verifySchedule(s: StoredSchedule, secret: string): boolean {
  if (!wellFormed(s) || typeof s.sig !== 'string') return false;
  const want = Buffer.from(mac(secret, plainSchedule(s)));
  const got = Buffer.from(s.sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export function plainSchedule(s: Schedule): Schedule {
  return { id: s.id, timezone: s.timezone, paused: s.paused, createdAt: s.createdAt, updatedAt: s.updatedAt, ...cleanDraft(s) };
}

function wellFormed(s: unknown): s is Schedule {
  if (!s || typeof s !== 'object') return false;
  const x = s as Schedule;
  return (
    isScheduleId(x.id) &&
    isTimeZone(x.timezone) &&
    typeof x.paused === 'boolean' &&
    typeof x.createdAt === 'string' &&
    typeof x.updatedAt === 'string' &&
    draftProblems(x).length === 0
  );
}

/** Every stored entry with an id (well-formed or not, signed or not); the caller verifies. */
export async function readSchedules(): Promise<StoredSchedule[]> {
  const j = await readJson<{ schedules?: unknown }>(schedulesFile());
  const list = Array.isArray(j?.schedules) ? j!.schedules : [];
  return list.filter((s): s is StoredSchedule => !!s && typeof s === 'object' && isScheduleId((s as Schedule).id));
}

export async function writeSchedules(list: StoredSchedule[]): Promise<void> {
  await ensureDir(scheduleDir());
  await writeJsonAtomic(schedulesFile(), { schedules: list });
}

const goodRun = (r: unknown): r is Run => !!r && typeof r === 'object' && isRunId((r as Run).id) && typeof (r as Run).status === 'string' && typeof (r as Run).firedAt === 'string';

export async function readRuns(id: string): Promise<RunsFile> {
  const j = await readJson<Partial<RunsFile>>(runsFile(id));
  return {
    lastSlot: typeof j?.lastSlot === 'string' ? j.lastSlot : null,
    runs: Array.isArray(j?.runs) ? j!.runs.filter(goodRun) : [],
  };
}

export async function writeRuns(id: string, f: RunsFile): Promise<void> {
  await ensureDir(path.dirname(runsFile(id)));
  await writeJsonAtomic(runsFile(id), f);
}

export async function removeRuns(id: string): Promise<void> {
  await fs.rm(runsFile(id), { force: true });
}

/** Runs `fn` under the schedules lock (every read-modify-write of these files). */
export async function withSchedulesLock<T>(fn: () => Promise<T>): Promise<T> {
  await ensureDir(scheduleDir());
  return withLock(lockFile(), LOCK_WAIT_MS, fn);
}
