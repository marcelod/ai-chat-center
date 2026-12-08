// Size-capped logs under ~/.ai-chat-center/logs (spec 2026-11-30-small-fixes-b). Writers live in the hub, the
// hooks and the waiter, sometimes several processes on one file: nothing here throws or writes to stderr.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';
import { DIR_MODE, FILE_MODE } from './fsAtomic.js';
import { redactSecretShapes } from '../shared/redact.js';

/** A log that passes this size is renamed to `<name>.1` (replacing the old one) and started fresh. */
export const LOG_MAX_BYTES = 5 * 1024 * 1024;
/** Without a rotation due, the real size is read again every this many writes (other processes append too). */
export const LOG_CHECK_EVERY = 200;

export interface LogWriterOptions {
  maxBytes?: number;
  checkEvery?: number;
  now?: () => Date;
}

function sizeOf(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

/**
 * A line writer for one log file: `<ISO time> <line>\n`, appended synchronously. The size is read when the first
 * line is written, then estimated, and read again every `checkEvery` writes or when the estimate passes the limit,
 * so a line costs one append. Rotation is best effort: two processes may rotate at once and lose part of `.1`.
 * Every line has the secrets in their known shapes masked (redactSecretShapes: an app link's token or pairing code,
 * a connection key), whatever wrote it; a writer that knows a secret's value masks it before (the hub's token).
 */
export function createLogWriter(file: string, opts: LogWriterOptions = {}): (line: string) => void {
  const maxBytes = opts.maxBytes ?? LOG_MAX_BYTES;
  const checkEvery = opts.checkEvery ?? LOG_CHECK_EVERY;
  const now = opts.now ?? (() => new Date());
  let size: number | null = null;
  let writes = 0;
  const rotateIfDue = () => {
    if (size === null || size >= maxBytes || writes >= checkEvery) {
      size = sizeOf(file);
      writes = 0;
    }
    if (size < maxBytes) return;
    try {
      fs.renameSync(file, `${file}.1`);
    } catch {
      /* another process rotated it first, or the file is busy: write on */
    }
    size = sizeOf(file);
  };
  return (line: string) => {
    try {
      rotateIfDue();
      const text = `${now().toISOString()} ${redactSecretShapes(line)}\n`;
      fs.appendFileSync(file, text, { mode: FILE_MODE });
      size = (size ?? 0) + Buffer.byteLength(text);
      writes++;
    } catch {
      /* logging must never break the process */
    }
  };
}

const writers = new Map<string, (line: string) => void>();

/** Appends a line to `~/.ai-chat-center/logs/<name>` (created if missing), capped as createLogWriter. Never throws. */
export function logLine(name: string, line: string): void {
  try {
    const dir = paths().logDir;
    const file = path.join(dir, name);
    let w = writers.get(file);
    if (!w) {
      fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
      w = createLogWriter(file);
      writers.set(file, w);
    }
    w(line);
  } catch {
    /* nothing to show it on */
  }
}

/** The text of an error for a log line: the stack when there is one. */
export function errorText(e: unknown): string {
  return e instanceof Error ? (e.stack ?? e.message) : String(e);
}

export interface RepeatFilterOptions {
  /** While the same line keeps coming, the count is noted at most this often. */
  everyMs?: number;
  now?: () => number;
}

/**
 * Drops immediate repeats of the same line, noting "(previous line repeated N more times)" when another line comes,
 * or at most once per `everyMs` while the same one keeps coming (an error in a loop).
 */
export function repeatFilter(log: (m: string) => void, opts: RepeatFilterOptions = {}): (m: string) => void {
  const everyMs = opts.everyMs ?? 60_000;
  const now = opts.now ?? Date.now;
  let last: string | null = null;
  let held = 0;
  let notedAt = 0;
  const note = () => {
    if (held > 0) log(`(previous line repeated ${held} more times)`);
    held = 0;
  };
  return (m: string) => {
    const t = now();
    if (m === last) {
      held++;
      if (t - notedAt >= everyMs) {
        note();
        notedAt = t;
      }
      return;
    }
    note();
    log(m);
    last = m;
    notedAt = t;
  };
}
