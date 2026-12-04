import type { LiveSession, ParkedSession } from '../shared/types.js';
import type { LiveList } from './status.js';

/**
 * How old the `claude agents` answer may be. The lookup spawns a claude process (~0.2 s of CPU), so it
 * runs every 5 s only while something can change soon: a session is busy, waiting or has a busy marker
 * (a prompt was just sent), or a connected session is missing from the list (exit detection). With
 * every session idle and listed, every 30 s.
 */
export const LIVE_TTL_MS = 5000;
export const LIVE_IDLE_TTL_MS = 30_000;
/** After expectLiveChange, how long `claude agents` is looked up every LIVE_TTL_MS whatever the sessions do. */
export const LIVE_CHANGE_MS = 30_000;

/** `parked`: background sessions stopped at "Needs input" (no process), never part of `list`. */
export type Live = { list: LiveSession[]; parked: ParkedSession[]; ok: boolean; fresh: boolean };

/** The `claude agents` lookup, cached for a TTL the caller picks; a failed lookup is never cached. */
export class LiveCache {
  private liveCache: { at: number; value: LiveList } | null = null;
  /** Until when the short lookup TTL holds (expectLiveChange). */
  private liveChangeUntil = 0;
  private lastGood: LiveList | null = null;

  constructor(
    private readonly listLive: () => Promise<LiveList | null>,
    private readonly now: () => number,
  ) {}

  async live(force = false, ttl = LIVE_TTL_MS): Promise<Live> {
    const t = this.now();
    if (!force && this.liveCache && t >= this.liveCache.at && t - this.liveCache.at < ttl) {
      return { list: this.liveCache.value, parked: this.liveCache.value.parked ?? [], ok: true, fresh: false };
    }
    const value = await this.listLive();
    if (value === null) return { list: this.lastGood ?? [], parked: this.lastGood?.parked ?? [], ok: false, fresh: false }; // never cache a failure
    this.liveCache = { at: t, value };
    this.lastGood = value;
    return { list: value, parked: value.parked ?? [], ok: true, fresh: true };
  }

  /** The last lookup kept and when it ran; null before the first one and after expectChange. */
  cached(): { at: number; value: LiveList } | null {
    return this.liveCache;
  }

  /** Something not connected was restarted: drop the cached answer and look up often for LIVE_CHANGE_MS. */
  expectChange(): void {
    this.liveCache = null;
    this.liveChangeUntil = this.now() + LIVE_CHANGE_MS;
  }

  /** Within LIVE_CHANGE_MS of expectChange. */
  changing(): boolean {
    return this.now() < this.liveChangeUntil;
  }

  /** The lookup says it cannot find the `claude` command. */
  claudeMissing(): boolean {
    return (this.listLive as Partial<{ claudeMissing(): boolean }>).claudeMissing?.() === true;
  }
}
