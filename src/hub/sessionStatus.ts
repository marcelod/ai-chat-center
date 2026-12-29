import fs from 'node:fs/promises';
import type { ChatEvent, LiveSession, SessionsResponse, SessionView } from '../shared/types.js';
import { busyAge, busySince, clearBusy } from '../core/busy.js';
import type { WaitingKind } from '../core/waiting.js';
import { paths } from '../core/paths.js';
import type { FileCache } from './fileCache.js';

/** A busy marker this old while the session is idle was left by a turn that ended without Stop (interrupt). */
const STALE_BUSY_MS = 10_000;
/** A waiter refreshes its lock every 10 s: a lock older than this has no live waiter behind it. */
const WAITER_HEARTBEAT_STALE_MS = 30_000;
/** Queued this long for an idle session with no live waiter: delivery is stalled (see deliveryStalled). */
const STALLED_AFTER_MS = 15_000;

/** Epoch ms of the last user message among the events (the turn a suggestion must be newer than). */
export function lastUserTime(events: readonly ChatEvent[]): number | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!;
    if (ev.kind !== 'user') continue;
    const t = Date.parse(ev.ts);
    if (Number.isFinite(t)) return t;
  }
  return undefined;
}

/**
 * The state shown for a session. Live status is the source of truth when the lookup succeeded; the waiting file
 * only decides when there is no live data for this session (failed lookup). A pending question always wins.
 * `busy`: the age of the hub's turn marker (null: none).
 */
export function deriveState(o: {
  disconnected: boolean;
  liveOk: boolean;
  l: LiveSession | undefined;
  busy: number | null;
  waiting: { kind: WaitingKind } | null;
  pendingQuestion: unknown;
}): { state: SessionView['state']; waitingKind: SessionView['waitingKind'] } {
  const { disconnected, l, busy, waiting, pendingQuestion } = o;
  let state: SessionView['state'];
  let waitingKind: SessionView['waitingKind'];
  if (disconnected) state = 'disconnected';
  else if (o.liveOk && l) {
    // `claude agents` says busy while a background task (shell, monitor) runs after the turn ended: busy
    // needs the hub's turn marker too, otherwise the session is idle.
    state = l.status === 'busy' && busy === null ? 'idle' : l.status;
    if (l.status === 'waiting') waitingKind = waiting?.kind ?? 'permission';
  } else if (waiting) {
    state = 'waiting';
    waitingKind = waiting.kind;
  } else state = l?.status ?? 'idle';
  if (pendingQuestion) {
    state = 'waiting';
    waitingKind = 'question';
  }
  return { state, waitingKind };
}

/** The hub's turn marker (busy.ts) and the waiter lock, as the session list reads them. */
export class TurnMarkers {
  constructor(
    private readonly files: FileCache,
    private readonly now: () => number,
  ) {}

  /** The turn marker's age (busy.ts), null when absent; its folder's listing spares a failed stat per idle session. */
  async busyAge(sid: string): Promise<number | null> {
    const at = await this.busyStart(sid);
    return at === null ? null : this.now() - at;
  }

  /** When the turn marker was written (epoch ms), null when absent; one stat, as busyAge. */
  async busyStart(sid: string): Promise<number | null> {
    return (await this.files.has(paths().busyFile(sid))) ? busySince(sid) : null;
  }

  /**
   * A turn ended by Esc or an error fires no Stop hook, so its busy marker stays; with a background task
   * still running, `claude agents` keeps saying busy and the session showed "working" for good. The
   * transcript shows the end: a marker written before it is dropped (one written after is the next turn).
   * `age`: the marker's age just read (null: none). Returns the age left (null once dropped).
   */
  async dropEndedBusy(sid: string, endedAt: string, age: number | null): Promise<number | null> {
    const ended = Date.parse(endedAt);
    if (!Number.isFinite(ended) || age === null) return age;
    if (this.now() - age < ended) {
      await clearBusy(sid);
      return null;
    }
    return age;
  }

  /** `age`: the marker's age read earlier in the cycle; checked again right before the drop (a new turn may have begun). */
  async dropStaleBusy(sid: string, age: number | null): Promise<void> {
    if (age === null || age <= STALE_BUSY_MS) return;
    const now = await busyAge(sid, this.now());
    if (now !== null && now > STALE_BUSY_MS) await clearBusy(sid);
  }

  /**
   * Messages have waited a while for an idle session and no waiter holds a fresh lock: nothing will
   * deliver them until the next turn (a waiter that hit its 24 h budget, or one that died). The app then
   * tells the user to send any prompt in the terminal.
   */
  async deliveryStalled(sid: string, queued: { createdAt: string }[]): Promise<boolean> {
    const oldest = Math.min(...queued.map((m) => Date.parse(m.createdAt)).filter((n) => !Number.isNaN(n)));
    if (!Number.isFinite(oldest) || this.now() - oldest < STALLED_AFTER_MS) return false;
    try {
      return this.now() - (await fs.stat(paths().waiterLock(sid))).mtimeMs > WAITER_HEARTBEAT_STALE_MS;
    } catch {
      return true; // no lock: no waiter
    }
  }
}

/** What of the list a poll compares to tell the app it changed (see poll). */
export function sessionsSignature({ connected, others, usage }: SessionsResponse): string {
  return JSON.stringify({
    others,
    // updatedAt left out: an unchanged value refreshed every minute is not a change worth a refetch.
    usage: usage ? [usage.fiveHour ?? null, usage.sevenDay ?? null] : null,
    connected: connected.map((s) => [
      s.sessionId,
      s.state,
      s.waitingKind ?? null,
      s.needsInput ?? false,
      s.liveBusy ?? false,
      s.busySince ?? null,
      s.pendingQuestion?.toolUseId ?? null,
      s.name,
      s.originalName ?? null,
      s.lastEvent?.id ?? null,
      s.pendingAppMessageIds,
      (s.pendingAppMessages ?? []).filter((m) => m.now).map((m) => m.id),
      (s.editingAppMessages ?? []).map((m) => m.id),
      s.deliveryStalled ?? false,
      s.transcriptMissing ?? false,
      s.transcriptUnrecognized ?? false,
      s.undeliveredUnsigned ?? 0,
      s.branch ?? null,
      s.projectRoot ?? null,
      s.worktreeRoot ?? null,
      s.model ?? null,
      s.effort ?? null,
      s.mode ?? null,
      s.background ?? null,
      s.pinned ?? false,
      s.bgId ?? null,
      s.context ?? null,
      s.resuming ?? false,
      s.resumeError ?? null,
      s.resumeErrorCode ?? null,
      s.continuedAs ?? null,
      s.continuedFrom ?? null,
      s.agentsWorking ?? 0,
      s.suggestion ?? null,
      s.coldCache?.tokens ?? null,
      s.scheduleId ?? null,
      s.rejectedCommand ?? null,
      s.sideQuestions ?? null,
      s.role ?? null,
      s.skills ?? null,
    ]),
  });
}
