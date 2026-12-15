import fs from 'node:fs/promises';
import path from 'node:path';
import type { Stats } from 'node:fs';
import type { StateReader } from '../core/fsAtomic.js';
import { paths } from '../core/paths.js';

/**
 * Reads the hub's small state files (registrations, markers, names, pins, meta, inbox listings) again only
 * when they changed (spec 2026-12-01-perf-hub). The hub builds its session list twice a second while the app
 * is open; most of these files never change, and most of them do not even exist (no custom name, no pin).
 *
 * A file's content is reused while its stat says nothing changed: same modification time, change time, size
 * and inode. File times are coarse on some file systems (FAT: 2 s, HFS+: 1 s), so a write in the same tick as
 * the last read would keep all four. Like git's racy-index rule, a cached content is trusted only when it
 * was read more than SETTLE_MS after the file's modification time; until then the file is read again on
 * every lookup. The state files are written by atomic rename (a new inode each time), which makes the inode
 * alone a strong signal on every platform.
 *
 * Whether a file under the state folder exists comes from its folder's listing, cached the same way (adding,
 * removing or renaming an entry changes the folder's times) and checked once per build (LISTING_MS): a
 * missing name file costs no call at all, instead of a failed open (or stat) per session per build.
 * On Windows a folder's times may not move for a long while after an entry is added (seen on NTFS in CI), so
 * there the stat of a folder is not trusted: its listing is read again on every check, at most every LISTING_MS.
 *
 * Safety net: a file system that keeps times when content changes (a network mount caching attributes, a
 * folder whose time does not move) would show a stale state for good. Every VERIFY_MS one build reads
 * everything again and compares; a difference the stat did not show turns the cache off for the hub's life
 * (plain reads, as before the cache), so such a system is wrong for VERIFY_MS at most, once.
 *
 * Why not fs.watch: it needs a watcher per folder (the per-session inbox and question folders come and go),
 * recursive watching is missing on Linux before Node 20, events are dropped on network and some virtual file
 * systems, and a missed event would leave a wrong state until the hub restarts. A stat cannot miss a change.
 */
export const SETTLE_MS = 2000;
/** How long one folder listing check serves (one build of the session list takes a few ms). */
export const LISTING_MS = 200;
/** How often one build reads every file again to check the cache (see the safety net above). */
export const VERIFY_MS = 10_000;

type Entry = { key: string; readAt: number; mtimeMs: number; value: unknown; gen: number };
type Listing = ReadonlySet<string> | null;

const keyOf = (st: Stats) => `${st.mtimeMs}:${st.ctimeMs}:${st.size}:${st.ino}`;

function same(a: unknown, b: unknown): boolean {
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every((x) => b.has(x));
  return JSON.stringify(a) === JSON.stringify(b);
}

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) deepFreeze(x);
  }
  return v;
}

export class FileCache implements StateReader {
  private entries = new Map<string, Entry>();
  private listings = new Map<string, { at: number; value: Promise<Listing> }>();
  private gen = 0;
  /** This build reads everything again and compares (see VERIFY_MS). */
  private verifying = false;
  private verifiedAt: number;
  /** Set when a check found a change the stat did not show: from then on every lookup reads. */
  disabled = false;
  /** For tests: how many files or folders were actually read. */
  reads = 0;

  /**
   * `now`: the wall clock, compared with file times (never a test's fake clock). `home`: the state folder,
   * whose files are looked up in their folder's listing first.
   */
  constructor(
    private readonly now: () => number = Date.now,
    private readonly home: () => string = () => paths().home,
    /** Told once when the cache turns itself off (see disabled). */
    private readonly onStale?: (file: string) => void,
    /** win32: folder listings are read again on every check, never trusted from the folder's stat. */
    private readonly platform: NodeJS.Platform = process.platform,
  ) {
    this.verifiedAt = now();
  }

  private underHome(p: string): boolean {
    return p.startsWith(this.home() + path.sep);
  }

  /** `trustStat` false: read on every lookup, whatever the stat says (a folder on Windows). */
  private async cached<T>(k: string, file: string, read: () => Promise<T>, missing: T, trustStat = true): Promise<T> {
    let st: Stats;
    try {
      st = await fs.stat(file);
    } catch {
      this.entries.delete(k);
      return missing;
    }
    const key = keyOf(st);
    const hit = this.entries.get(k);
    const trusted = trustStat && !!hit && hit.key === key && hit.readAt - hit.mtimeMs > SETTLE_MS;
    if (trusted && !this.verifying && !this.disabled) {
      hit!.gen = this.gen;
      return hit!.value as T;
    }
    const readAt = this.now();
    let value: T;
    try {
      value = await read();
    } catch {
      this.entries.delete(k);
      return missing;
    }
    this.reads++;
    if (trusted && !this.disabled && !same(hit!.value, value)) {
      // Not a write that landed between the stat and the read: the stat still says nothing changed.
      const again = await fs.stat(file).catch(() => null);
      if (again && keyOf(again) === key) {
        this.disabled = true;
        this.onStale?.(file);
      }
    }
    this.entries.set(k, { key, readAt, mtimeMs: st.mtimeMs, value, gen: this.gen });
    return value;
  }

  /** The names in `dir` (null: missing), checked at most every LISTING_MS. Under the state folder, a folder its parent does not list is missing. */
  private listing(dir: string, parentCheck = true): Promise<Listing> {
    const t = this.now();
    const memo = this.listings.get(dir);
    if (memo && t >= memo.at && t - memo.at < LISTING_MS) return memo.value;
    const value = (async (): Promise<Listing> => {
      if (parentCheck && this.underHome(dir)) {
        const up = await this.listing(path.dirname(dir), false);
        if (up !== null && !up.has(path.basename(dir))) {
          this.entries.delete(`dir:${dir}`);
          return null;
        }
      }
      return this.cached<Listing>(`dir:${dir}`, dir, async () => new Set(await fs.readdir(dir)), null, this.platform !== 'win32');
    })();
    this.listings.set(dir, { at: t, value });
    return value;
  }

  /** False when the file is surely missing (its folder under the state folder does not list it). */
  async has(file: string): Promise<boolean> {
    if (!this.underHome(file)) return true;
    const names = await this.listing(path.dirname(file));
    return names !== null && names.has(path.basename(file));
  }

  /** Parsed JSON (frozen: it is shared between lookups), or null when missing or invalid, like readJson. */
  async json<T>(file: string): Promise<T | null> {
    const k = `json:${file}`;
    if (!(await this.has(file))) {
      this.entries.delete(k);
      return null;
    }
    return this.cached<T | null>(k, file, async () => deepFreeze(JSON.parse(await fs.readFile(file, 'utf8')) as T), null);
  }

  /** The file's text, or null when it cannot be read. */
  async text(file: string): Promise<string | null> {
    const k = `text:${file}`;
    if (!(await this.has(file))) {
      this.entries.delete(k);
      return null;
    }
    return this.cached<string | null>(k, file, () => fs.readFile(file, 'utf8'), null);
  }

  /** The names in a folder (a new array each time); throws ENOENT when it is missing, like fs.readdir. */
  async dir(dir: string): Promise<string[]> {
    const names = await this.listing(dir);
    if (names === null) throw Object.assign(new Error(`ENOENT: no such directory, scandir '${dir}'`), { code: 'ENOENT' });
    return [...names];
  }

  /** Listings are checked again from now on (a lookup that took a while, like `claude agents`, ran in between). */
  forgetListings(): void {
    this.listings.clear();
  }

  /** Forgets the entries no lookup used since the previous sweep (removed sessions, delivered messages). */
  sweep(): void {
    for (const [k, e] of this.entries) if (e.gen !== this.gen) this.entries.delete(k);
    this.gen++;
    this.listings.clear();
    const t = this.now();
    this.verifying = !this.disabled && (t < this.verifiedAt || t - this.verifiedAt >= VERIFY_MS);
    if (this.verifying) this.verifiedAt = t;
  }

  /** For tests: the number of cached entries. */
  get size(): number {
    return this.entries.size;
  }
}
