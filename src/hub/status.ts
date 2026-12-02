import { runClaudeAgentsJson } from '../core/claudeAgents.js';
import type { LiveSession, ParkedSession, StoppedBackground } from '../shared/types.js';
import { isBgId } from './bgSessions.js';

export type { LiveSession, ParkedSession };

/**
 * The running sessions of a lookup. `parked`: the background sessions Claude Code keeps stopped at "Needs
 * input" (no process), kept apart so that nothing reads them as running.
 */
export type LiveList = LiveSession[] & { parked?: ParkedSession[] };

function toLive(x: unknown): LiveSession | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (typeof o.sessionId !== 'string' || !o.sessionId) return null;
  if (typeof o.pid !== 'number' || typeof o.cwd !== 'string') return null;
  if (o.kind !== 'interactive' && o.kind !== 'background') return null;
  const live: LiveSession = {
    pid: o.pid,
    cwd: o.cwd,
    kind: o.kind,
    sessionId: o.sessionId,
    name: typeof o.name === 'string' ? o.name : '',
    // Presence never depends on status: unknown values degrade to idle.
    status: o.status === 'busy' || o.status === 'waiting' ? o.status : 'idle',
  };
  if (o.kind === 'background' && isBgId(o.id)) live.bgId = o.id;
  // Claude Code's own judgement of a background session (spec 2026-12-02-overview-panel): `blocked` is the
  // "Needs input" of the `claude agents` screen. Unknown values are dropped.
  if (o.state === 'done' || o.state === 'working' || o.state === 'blocked') live.state = o.state;
  return live;
}

/**
 * A background session with no process that Claude Code still marks `blocked` (its "Needs input"): seen live
 * without a status or a pid. A status of busy or waiting is not a stopped session: left out.
 */
function toParked(x: unknown): ParkedSession | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (o.kind !== 'background' || o.state !== 'blocked' || typeof o.pid === 'number') return null;
  if (o.status === 'busy' || o.status === 'waiting') return null;
  if (typeof o.sessionId !== 'string' || !o.sessionId || typeof o.cwd !== 'string') return null;
  const p: ParkedSession = { cwd: o.cwd, kind: 'background', sessionId: o.sessionId, name: typeof o.name === 'string' ? o.name : '', status: 'idle', state: 'blocked', stopped: true };
  if (isBgId(o.id)) p.bgId = o.id;
  return p;
}

/** An item of the known `claude agents` shape, running or not (a stopped background session has no pid). */
export function knownItem(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return typeof o.sessionId === 'string' && !!o.sessionId && (o.kind === 'interactive' || o.kind === 'background');
}

/** A short, fixed description of a failed command: the error code or signal only, never its text or output. */
function commandFailure(e: unknown): string {
  const { code, signal } = (e ?? {}) as { code?: unknown; signal?: unknown };
  if (typeof code === 'string' && /^E[A-Z0-9_]{1,30}$/.test(code)) return `command failed (${code})`;
  if (typeof code === 'number' && Number.isInteger(code)) return `command failed (exit ${code})`;
  if (typeof signal === 'string' && /^SIG[A-Z0-9]{1,10}$/.test(signal)) return `command failed (${signal})`;
  return 'command failed';
}

/**
 * Like listLiveSessions but returns null when the lookup itself failed (error, timeout, non-JSON, not a
 * list). A non-empty list in which no item has the known shape is a failure too: a new `claude agents`
 * output format must not read as "no sessions", or every session would be marked exited and its queue
 * cleared. `onFail` gets a short reason (never the output or the error text).
 */
export async function queryLiveSessions(
  run: () => Promise<string> = runClaudeAgentsJson,
  onFail?: (reason: string) => void,
): Promise<LiveList | null> {
  let out: string;
  try {
    out = await run();
  } catch (e) {
    onFail?.(commandFailure(e));
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    onFail?.('not JSON');
    return null;
  }
  if (!Array.isArray(parsed)) {
    onFail?.('not a list');
    return null;
  }
  const live = parsed.map(toLive).filter((s): s is LiveSession => s !== null);
  // A stopped background session (no pid) is a known item that is simply not running.
  if (parsed.length > 0 && !parsed.some(knownItem)) {
    onFail?.('unknown item shape');
    return null;
  }
  // A session that runs again (resumed) is not parked, even if an older entry of it still is.
  const running = new Set(live.map((l) => l.sessionId));
  const parked = parsed.map(toParked).filter((p): p is ParkedSession => p !== null && !running.has(p.sessionId));
  return parked.length > 0 ? Object.assign(live, { parked }) : live;
}

export interface LoggedLookupOptions {
  /** At most one log line per this interval. Default FAILED_LOOKUP_LOG_MS. */
  everyMs?: number;
  now?: () => number;
  run?: () => Promise<string>;
}

/** How often the hub notes failed `claude agents` lookups (they run every few seconds). */
export const FAILED_LOOKUP_LOG_MS = 5 * 60_000;

/** After failed lookups, the next one runs only after this long (then double, up to the last value). */
export const LOOKUP_BACKOFF_MS = [5000, 10_000, 20_000, 40_000, 60_000];

/** The hub's lookup: also says whether the last one failed because `claude` was not found (ENOENT). */
export type LiveLookup = (() => Promise<LiveList | null>) & { claudeMissing(): boolean };

/**
 * queryLiveSessions that logs failed lookups, at most once per `everyMs`, with the count held back. After a
 * failure it waits before running `claude` again (LOOKUP_BACKOFF_MS) and answers null meanwhile: the app polls
 * every half second, and without `claude` on the PATH every poll spawned one that failed.
 */
export function loggedLiveLookup(log: (m: string) => void, opts: LoggedLookupOptions = {}): LiveLookup {
  const everyMs = opts.everyMs ?? FAILED_LOOKUP_LOG_MS;
  const now = opts.now ?? Date.now;
  let lastAt: number | null = null;
  let held = 0;
  const note = (reason: string) => {
    const t = now();
    if (lastAt !== null && t - lastAt < everyMs) {
      held++;
      return;
    }
    log(`claude agents lookup failed: ${reason}${held ? ` (${held} more since the last note)` : ''}`);
    lastAt = t;
    held = 0;
  };
  let failures = 0;
  let retryAt = 0;
  let missing = false;
  const lookup = async () => {
    const t = now();
    if (failures > 0 && t < retryAt) return null;
    let reason: string | null = null;
    const r = await queryLiveSessions(opts.run, (why) => {
      reason = why;
      note(why);
    });
    if (r === null) {
      failures++;
      retryAt = t + LOOKUP_BACKOFF_MS[Math.min(failures, LOOKUP_BACKOFF_MS.length) - 1];
      missing = reason === 'command failed (ENOENT)';
    } else {
      failures = 0;
      missing = false;
    }
    return r;
  };
  return Object.assign(lookup, { claudeMissing: () => missing });
}

function toStopped(x: unknown): StoppedBackground | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  // A background session with a process is running; one without (seen live: `done`, `blocked`) is not.
  if (o.kind !== 'background' || typeof o.pid === 'number') return null;
  if (!isBgId(o.id) || typeof o.sessionId !== 'string' || !o.sessionId || typeof o.cwd !== 'string') return null;
  const s: StoppedBackground = { bgId: o.id, sessionId: o.sessionId, cwd: o.cwd, name: typeof o.name === 'string' ? o.name : '' };
  if (typeof o.state === 'string' && /^[a-z_-]{1,20}$/.test(o.state)) s.state = o.state;
  if (typeof o.startedAt === 'number' && Number.isFinite(o.startedAt)) s.startedAt = o.startedAt;
  return s;
}

/**
 * The background sessions `claude agents --json --all` lists that no longer run (spec
 * 2026-11-26-stop-respawn-rm); null when the lookup itself failed.
 */
export async function queryStoppedBackground(run: () => Promise<string> = () => runClaudeAgentsJson(process.platform, true)): Promise<StoppedBackground[] | null> {
  try {
    const parsed: unknown = JSON.parse(await run());
    if (!Array.isArray(parsed)) return null;
    return parsed.map(toStopped).filter((s): s is StoppedBackground => s !== null);
  } catch {
    return null;
  }
}

/** Runs `claude agents --json`. Any failure or non-JSON reply yields []; malformed items are dropped. */
export async function listLiveSessions(run?: () => Promise<string>): Promise<LiveSession[]> {
  return (await queryLiveSessions(run)) ?? [];
}
