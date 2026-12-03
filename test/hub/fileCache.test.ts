import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { FileCache, LISTING_MS, SETTLE_MS, VERIFY_MS } from '../../src/hub/fileCache.js';
import { writeJsonAtomic } from '../../src/core/fsAtomic.js';
import { tmpDir } from '../helpers/tmp.js';

let home: string;
/** The cache's clock: far enough after every file time that a read counts as settled, unless a test says otherwise. */
let clock: number;
const cache = (onStale?: (f: string) => void) => new FileCache(() => clock, () => home, onStale);
const later = () => (clock += LISTING_MS + 1);

beforeEach(() => {
  home = tmpDir('acc-fc-');
  clock = Date.now() + 10 * SETTLE_MS;
});
afterEach(() => vi.restoreAllMocks());

describe('FileCache', () => {
  it('reads a settled file once and reuses it while its stat is unchanged', async () => {
    const f = path.join(home, 'names', 'a.json');
    await writeJsonAtomic(f, { name: 'x' });
    const c = cache();
    expect(await c.json(f)).toEqual({ name: 'x' });
    c.sweep();
    later();
    expect(await c.json(f)).toEqual({ name: 'x' });
    expect(c.reads).toBe(3); // home listing, names listing, the file; the second build only stats
  });

  it('sees an atomic rewrite on the next lookup', async () => {
    const f = path.join(home, 'names', 'a.json');
    await writeJsonAtomic(f, { name: 'x' });
    const c = cache();
    expect(await c.json(f)).toEqual({ name: 'x' });
    await writeJsonAtomic(f, { name: 'y' });
    c.sweep();
    later();
    expect(await c.json(f)).toEqual({ name: 'y' });
  });

  it('reads again while the file time is within SETTLE_MS of the read (coarse file times)', async () => {
    const f = path.join(home, 'meta', 'a.json');
    await writeJsonAtomic(f, { mode: 'plan' });
    clock = fs.statSync(f).mtimeMs + SETTLE_MS / 2;
    const c = cache();
    await c.json(f);
    const read = vi.spyOn(fsp, 'readFile');
    c.sweep();
    clock += 1;
    await c.json(f);
    expect(read.mock.calls.map((a) => a[0])).toEqual([f]);
  });

  it('a file its folder does not list is missing without a stat; a new one shows on the next build', async () => {
    fs.mkdirSync(path.join(home, 'pins'));
    const f = path.join(home, 'pins', 'a.json');
    const c = cache();
    const stat = vi.spyOn(fsp, 'stat');
    expect(await c.json(f)).toBeNull();
    expect(stat.mock.calls.map((a) => a[0])).not.toContain(f);
    await writeJsonAtomic(f, { pinned: true });
    c.sweep();
    later();
    expect(await c.json(f)).toEqual({ pinned: true });
  });

  it('dir lists a folder, sees an added entry on the next build, and throws ENOENT for a missing one', async () => {
    const d = path.join(home, 'inbox', 's1');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'a.msg'), '{}');
    const c = cache();
    expect(await c.dir(d)).toEqual(['a.msg']);
    const before = fs.statSync(d);
    fs.writeFileSync(path.join(d, 'b.msg'), '{}');
    // The cache sees a new entry through the folder's stat. On Windows (NTFS) that stat can move a moment
    // after the write; in the hub the VERIFY_MS check covers that gap. Wait for it here, as a build would.
    await vi.waitFor(() => {
      const st = fs.statSync(d);
      expect(st.mtimeMs !== before.mtimeMs || st.ctimeMs !== before.ctimeMs || st.size !== before.size).toBe(true);
    }, { timeout: 5000, interval: 10 });
    c.sweep();
    later();
    expect((await c.dir(d)).sort()).toEqual(['a.msg', 'b.msg']);
    await expect(c.dir(path.join(home, 'inbox', 'nope'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('values are frozen: a caller cannot change what the next lookup gets', async () => {
    const f = path.join(home, 'sessions', 'a.json');
    await writeJsonAtomic(f, { a: { b: 1 } });
    const v = (await cache().json<{ a: { b: number } }>(f))!;
    expect(Object.isFrozen(v) && Object.isFrozen(v.a)).toBe(true);
  });

  it('sweep forgets entries no lookup used', async () => {
    const f = path.join(home, 'names', 'a.json');
    await writeJsonAtomic(f, { name: 'x' });
    const c = cache();
    await c.json(f);
    expect(c.size).toBeGreaterThan(0);
    c.sweep();
    c.sweep();
    expect(c.size).toBe(0);
  });

  it('turns itself off when a check finds a change the stat did not show', async () => {
    const f = path.join(home, 'names', 'a.json');
    await writeJsonAtomic(f, { name: 'x' });
    const stale: string[] = [];
    const c = cache((file) => stale.push(file));
    await c.json(f);
    // A file system that keeps every time and the inode when the content changes (attribute caching).
    const old = fs.statSync(f);
    fs.writeFileSync(f, JSON.stringify({ name: 'y' }));
    vi.spyOn(fsp, 'stat').mockImplementation(async () => old);
    c.sweep();
    later();
    expect(await c.json(f)).toEqual({ name: 'x' }); // not seen yet: the stat says unchanged
    clock += VERIFY_MS;
    c.sweep(); // the next build checks
    later();
    expect(await c.json(f)).toEqual({ name: 'y' });
    expect(c.disabled).toBe(true);
    expect(stale).toEqual([f]);
  });

  it('a check does not turn the cache off for a write that lands between its stat and its read', async () => {
    const f = path.join(home, 'names', 'a.json');
    await writeJsonAtomic(f, { name: 'x' });
    const c = cache();
    await c.json(f);
    const old = fs.statSync(f);
    const real = fsp.stat;
    let first = true;
    // The first stat of the check still sees the old file; the write lands right after it.
    vi.spyOn(fsp, 'stat').mockImplementation(async (p, o) => {
      if (p === f && first) {
        first = false;
        await writeJsonAtomic(f, { name: 'y' });
        return old;
      }
      return real(p, o as never);
    });
    clock += VERIFY_MS;
    c.sweep();
    later();
    expect(await c.json(f)).toEqual({ name: 'y' });
    expect(c.disabled).toBe(false);
  });
});
