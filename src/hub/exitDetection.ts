import { sameConfigDir, type Registration } from '../core/registry.js';
import type { Live } from './liveCache.js';

const GRACE_MS = 15_000;
const MISSES_TO_EXIT = 3;
/**
 * After `claude respawn` from the app, how long the session may be missing from `claude agents` (its process
 * is being replaced) before the usual exit rule applies again (spec 2026-11-26-stop-respawn-rm).
 */
export const RESTART_GRACE_MS = 90_000;

/**
 * Whether a connected session has exited: missing from MISSES_TO_EXIT fresh `claude agents` lookups in a row,
 * past the grace period after it connected, and not alive under its own pid nor being restarted.
 */
export class ExitTracker {
  private misses = new Map<string, { connectedAt: string; count: number }>();

  /** `restarting`: sessions being restarted (`claude respawn`), until when their absence is not an exit. */
  constructor(
    private readonly now: () => number,
    private readonly alive: (pid: number) => boolean,
    private readonly restarting: Map<string, number>,
  ) {}

  shouldMarkExited(reg: Registration, live: Live): boolean {
    const { sessionId: sid, connectedAt } = reg;
    // `claude agents` only lists sessions of the hub's own Claude config dir (audit S4-U3).
    if (!sameConfigDir(reg)) return false;
    let m = this.misses.get(sid);
    if (!m || m.connectedAt !== connectedAt) {
      m = { connectedAt, count: 0 };
      this.misses.set(sid, m);
    }
    if (!live.ok) return false;
    const until = this.restarting.get(sid);
    if (until !== undefined) {
      if (this.now() < until && !live.list.some((l) => l.sessionId === sid)) {
        m.count = 0;
        return false;
      }
      this.restarting.delete(sid);
    }
    // Claude Code sometimes leaves a session out of `claude agents` for its whole life (its entry in
    // ~/.claude/sessions was never written). Its claude process, known from the hook's parent, still
    // runs and is listed under no other session: it is alive, not exited. Listed under another session
    // id, it was replaced (/clear) and the usual rule applies.
    if (reg.pid !== null && this.alive(reg.pid) && !live.list.some((l) => l.pid === reg.pid)) {
      m.count = 0;
      return false;
    }
    if (live.fresh) m.count++;
    const age = this.now() - (Date.parse(connectedAt) || 0);
    return m.count >= MISSES_TO_EXIT && age > GRACE_MS;
  }

  /** Listed again, or just marked exited: its misses start over. */
  forget(sid: string): void {
    this.misses.delete(sid);
  }

  expectRestart(sid: string): void {
    this.restarting.set(sid, this.now() + RESTART_GRACE_MS);
    this.misses.delete(sid);
  }

  /** Forgets the sessions no longer registered; a restart mark also ends with its grace. */
  prune(known: Set<string>): void {
    for (const sid of [...this.misses.keys()]) if (!known.has(sid)) this.misses.delete(sid);
    // A restart mark ends with its grace, whether or not the session ever left the list.
    for (const [sid, until] of [...this.restarting]) if (!known.has(sid) || this.now() >= until) this.restarting.delete(sid);
  }
}
