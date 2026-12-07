import { paths } from './paths.js';
import { plainReader, writeJsonAtomic, type StateReader } from './fsAtomic.js';
import { isContextWindow } from '../shared/context.js';

const EFFORT_RE = /^[a-z]{1,16}$/;
/** Claude Code permission modes are short camelCase words (default, acceptEdits, plan, auto, ...). */
const MODE_RE = /^[a-zA-Z]{1,24}$/;

type Meta = { effort?: unknown; mode?: unknown; contextWindow?: unknown; compactWindow?: unknown };

/** Per-session info recorded by the hooks and the status line (effort level, permission mode, context window size), in <home>/meta/<sid>.json. */
async function readMeta(sid: string, read: StateReader = plainReader): Promise<Meta> {
  const d = await read.json<Meta>(paths().metaFile(sid));
  return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
}

async function setField(sid: string, key: 'effort' | 'mode', value: string, re: RegExp): Promise<void> {
  paths().metaFile(sid); // validates the session id
  if (typeof value === 'string' && re.test(value)) await writeField(sid, key, value);
}

async function writeField(sid: string, key: keyof Meta, value: string | number): Promise<void> {
  const file = paths().metaFile(sid); // validates the session id
  const meta = await readMeta(sid);
  if (meta[key] === value) return;
  await writeJsonAtomic(file, { ...meta, [key]: value });
}

export async function getEffort(sid: string, read?: StateReader): Promise<string | null> {
  const { effort } = await readMeta(sid, read);
  return typeof effort === 'string' && EFFORT_RE.test(effort) ? effort : null;
}

/** The effort level, permission mode and context window size in one read (the hub's session list). */
export async function getSessionMeta(
  sid: string,
  read?: StateReader,
): Promise<{ effort: string | null; mode: string | null; contextWindow: number | null; compactWindow: number | null }> {
  const { effort, mode, contextWindow, compactWindow } = await readMeta(sid, read);
  return {
    effort: typeof effort === 'string' && EFFORT_RE.test(effort) ? effort : null,
    mode: typeof mode === 'string' && MODE_RE.test(mode) ? mode : null,
    contextWindow: isContextWindow(contextWindow) ? contextWindow : null,
    compactWindow: isContextWindow(compactWindow) ? compactWindow : null,
  };
}

/** Anything but a short lowercase word is ignored (nothing written). */
export async function setEffort(sid: string, level: string): Promise<void> {
  await setField(sid, 'effort', level, EFFORT_RE);
}

/** The permission mode Claude Code sent with the last hook (`permission_mode`). */
export async function getMode(sid: string, read?: StateReader): Promise<string | null> {
  const { mode } = await readMeta(sid, read);
  return typeof mode === 'string' && MODE_RE.test(mode) ? mode : null;
}

/** Anything but a short word of letters is ignored (nothing written). */
export async function setMode(sid: string, mode: string): Promise<void> {
  await setField(sid, 'mode', mode, MODE_RE);
}

/** The context window size Claude Code last reported to the status line for this session (see bin/statusline.ts). */
export async function getContextWindow(sid: string, read?: StateReader): Promise<number | null> {
  const { contextWindow } = await readMeta(sid, read);
  return isContextWindow(contextWindow) ? contextWindow : null;
}

/** The auto-compact window derived from the status line for this session, or null. */
export async function getCompactWindow(sid: string, read?: StateReader): Promise<number | null> {
  const { compactWindow } = await readMeta(sid, read);
  return isContextWindow(compactWindow) ? compactWindow : null;
}

/**
 * Records the window size and, when known, the auto-compact window. Anything but a plausible whole number of
 * tokens is ignored (nothing written); an unchanged value is not rewritten.
 */
export async function setContextWindow(sid: string, size: number, compact?: number): Promise<void> {
  const file = paths().metaFile(sid); // validates the session id
  if (!isContextWindow(size)) return;
  const meta = await readMeta(sid);
  const next: Meta = { ...meta, contextWindow: size };
  if (isContextWindow(compact) && compact <= size) next.compactWindow = compact;
  if (meta.contextWindow === next.contextWindow && meta.compactWindow === next.compactWindow) return;
  await writeJsonAtomic(file, next);
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/**
 * The auto-compact window behind Claude Code's `used_percentage`: the tokens in use (`current_usage`, else
 * `total_input_tokens`) over that percentage. Snapped to the full window when within 3% of it (auto-compact off,
 * or a Claude Code from before 2.1.336), else rounded to 1000 tokens. Undefined below 5%, where the rounding of
 * the percentage would make it too rough.
 */
export function compactWindowFrom(cw: Record<string, unknown>, size: number): number | undefined {
  const pct = num(cw.used_percentage);
  const cur = cw.current_usage && typeof cw.current_usage === 'object' ? (cw.current_usage as Record<string, unknown>) : null;
  const fromCurrent = cur ? (num(cur.input_tokens) ?? 0) + (num(cur.cache_creation_input_tokens) ?? 0) + (num(cur.cache_read_input_tokens) ?? 0) : 0;
  const used = fromCurrent > 0 ? fromCurrent : num(cw.total_input_tokens);
  if (pct === undefined || pct < 5 || pct > 100 || !used) return undefined;
  const base = (used * 100) / pct;
  if (Math.abs(base - size) <= size * 0.03) return size;
  const rounded = Math.round(base / 1000) * 1000;
  return isContextWindow(rounded) && rounded <= size ? rounded : undefined;
}

/**
 * The session, its window size and the auto-compact window in a status line input (`session_id`,
 * `context_window.context_window_size`, `used_percentage`, `current_usage`).
 */
export function contextWindowFromStatusInput(input: unknown): { sessionId: string; size: number; compact?: number } | null {
  if (!input || typeof input !== 'object') return null;
  const { session_id: sessionId, context_window: cw } = input as { session_id?: unknown; context_window?: unknown };
  const size = cw && typeof cw === 'object' ? (cw as { context_window_size?: unknown }).context_window_size : undefined;
  if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId) || !isContextWindow(size)) return null;
  const compact = compactWindowFrom(cw as Record<string, unknown>, size);
  return compact === undefined ? { sessionId, size } : { sessionId, size, compact };
}

const MODEL_RE = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

/** claude-opus-5-5 -> "Opus 5.5"; ids outside the pattern come back as they are. */
export function shortModel(id: string): string {
  const m = MODEL_RE.exec(id);
  if (!m) return id;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
}
