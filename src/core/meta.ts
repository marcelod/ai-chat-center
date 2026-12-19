import { paths } from './paths.js';
import { plainReader, writeJsonAtomic, type StateReader } from './fsAtomic.js';
import { isContextWindow } from '../shared/context.js';
import { isCacheTtl, type CacheTtl, type PromptCacheRecord } from '../shared/promptCache.js';

const EFFORT_RE = /^[a-z]{1,16}$/;
/** Claude Code permission modes are short camelCase words (default, acceptEdits, plan, auto, ...). */
const MODE_RE = /^[a-zA-Z]{1,24}$/;

type Meta = { effort?: unknown; mode?: unknown; contextWindow?: unknown; compactWindow?: unknown; promptCache?: unknown };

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
): Promise<{ effort: string | null; mode: string | null; contextWindow: number | null; compactWindow: number | null; promptCache: PromptCacheRecord | null }> {
  const { effort, mode, contextWindow, compactWindow, promptCache } = await readMeta(sid, read);
  return {
    effort: typeof effort === 'string' && EFFORT_RE.test(effort) ? effort : null,
    mode: typeof mode === 'string' && MODE_RE.test(mode) ? mode : null,
    contextWindow: isContextWindow(contextWindow) ? contextWindow : null,
    compactWindow: isContextWindow(compactWindow) ? compactWindow : null,
    promptCache: validPromptCache(promptCache),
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

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isTokens = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000_000;

/** A recorded prompt cache state, re-validated (the file is outside the hub's control); null when not usable. */
function validPromptCache(v: unknown): PromptCacheRecord | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.warm !== 'boolean' || typeof r.observed !== 'boolean' || !isTime(r.at)) return null;
  if (r.expiresAt !== null && !isTime(r.expiresAt)) return null;
  if (r.recacheTokens !== null && !isTokens(r.recacheTokens)) return null;
  if (r.ttl !== null && !isCacheTtl(r.ttl)) return null;
  return { warm: r.warm, observed: r.observed, ttl: r.ttl as CacheTtl | null, expiresAt: r.expiresAt as number | null, recacheTokens: r.recacheTokens as number | null, at: r.at };
}

/** The prompt cache state recorded by the status line for this session (see bin/statusline.ts), or null. */
export async function getPromptCache(sid: string, read?: StateReader): Promise<PromptCacheRecord | null> {
  return validPromptCache((await readMeta(sid, read)).promptCache);
}

/**
 * Records the prompt cache state of the status line input. Rewritten only when something but the time of the
 * record changed (the status line runs often; each new request moves `expiresAt`, so the time stays that of the
 * latest request the record knows about).
 */
export async function setPromptCache(sid: string, rec: PromptCacheRecord): Promise<void> {
  const file = paths().metaFile(sid); // validates the session id
  if (!validPromptCache(rec)) return;
  const meta = await readMeta(sid);
  const prev = validPromptCache(meta.promptCache);
  if (prev && prev.warm === rec.warm && prev.observed === rec.observed && prev.ttl === rec.ttl && prev.expiresAt === rec.expiresAt && prev.recacheTokens === rec.recacheTokens) return;
  await writeJsonAtomic(file, { ...meta, promptCache: rec });
}

/** Epoch seconds (or ms) to ms; null for anything else. */
const epochMs = (v: unknown): number | null => (isTime(v) ? (v < 1e12 ? v * 1000 : v) : null);

/**
 * The session and its prompt cache state in a status line input (`prompt_cache`, Claude Code 2.1.251 and later:
 * `warm`, `ttl`, `expires_at` in epoch seconds, `recache_tokens_if_cold`, `caching_observed`). Null when the input
 * has none (an older Claude Code, or before the first reply) or no valid session id. Only these fields are kept:
 * the hit ratio and miss counts change on every request and the app does not show them.
 */
export function promptCacheFromStatusInput(input: unknown, now = Date.now()): { sessionId: string; record: PromptCacheRecord } | null {
  if (!input || typeof input !== 'object') return null;
  const { session_id: sessionId, prompt_cache: pc } = input as { session_id?: unknown; prompt_cache?: unknown };
  if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) return null;
  if (!pc || typeof pc !== 'object' || Array.isArray(pc)) return null;
  const c = pc as Record<string, unknown>;
  if (typeof c.warm !== 'boolean') return null;
  const recache = c.recache_tokens_if_cold;
  const record: PromptCacheRecord = {
    warm: c.warm,
    // Absent on a Claude Code that does not send it: caching assumed on.
    observed: c.caching_observed !== false,
    ttl: isCacheTtl(c.ttl) ? c.ttl : null,
    expiresAt: epochMs(c.expires_at),
    recacheTokens: isTokens(recache) ? recache : null,
    at: now,
  };
  return { sessionId, record };
}

/**
 * What the status line wrapper records per session (bin/statusline.ts): the context window and the prompt cache
 * state. Only for sessions connected to the app at some point (`isKnown`): no meta file for every other session.
 */
export async function recordSessionStatus(input: unknown, isKnown: (sid: string) => Promise<unknown>, now = Date.now()): Promise<void> {
  const cw = contextWindowFromStatusInput(input);
  const pc = promptCacheFromStatusInput(input, now);
  const sid = cw?.sessionId ?? pc?.sessionId;
  if (!sid || !(await isKnown(sid))) return;
  if (cw) await setContextWindow(cw.sessionId, cw.size, cw.compact);
  if (pc) await setPromptCache(pc.sessionId, pc.record);
}

const MODEL_RE = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

/** claude-opus-5-5 -> "Opus 5.5"; ids outside the pattern come back as they are. */
export function shortModel(id: string): string {
  const m = MODEL_RE.exec(id);
  if (!m) return id;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
}
