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
/** A cache that trusts folder stats (not win32), so these tests run the same on every host; Windows has its own tests. */
const cache = (onStale?: (f: string) => void, platform: NodeJS.Platform = 'linux') => new FileCache(() => clock, () => home, onStale, platform);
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
    const before = fs.statSync(path.dirname(f));
    await writeJsonAtomic(f, { pinned: true });
    // On Windows (NTFS) the folder time may not move after the write: set it, as in the dir test below.
    fs.utimesSync(path.dirname(f), before.atime, new Date(before.mtimeMs + 2000));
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
    // The cache sees a new entry through the folder's stat. On Windows (NTFS) the folder time may not move
    // for a long while after the write (the cache does not trust folder stats there, see the Windows tests), so
    // set it here.
    fs.utimesSync(d, before.atime, new Date(before.mtimeMs + 2000));
    c.sweep();
    later();
    expect((await c.dir(d)).sort()).toEqual(['a.msg', 'b.msg']);
    await expect(c.dir(path.join(home, 'inbox', 'nope'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  /** Lists a folder, adds an entry while every folder's stat stays the same (NTFS), and lists it on the next build. */
  const listAfterSilentAdd = async (platform: NodeJS.Platform) => {
    const d = path.join(home, 'inbox', 's1');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'a.msg'), '{}');
    const c = cache(undefined, platform);
    expect(await c.dir(d)).toEqual(['a.msg']);
    const old = new Map([path.join(home, 'inbox'), d].map((p) => [p, fs.statSync(p)]));
    fs.writeFileSync(path.join(d, 'b.msg'), '{}');
    const real = fsp.stat;
    vi.spyOn(fsp, 'stat').mockImplementation(async (p, o) => old.get(String(p)) ?? real(p, o as never));
    c.sweep();
    later();
    return { c, d, names: (await c.dir(d)).sort() };
  };

  it('Windows: a folder listing is read again on every check, whatever the folder stat says', async () => {
    const { c, d, names } = await listAfterSilentAdd('win32');
    expect(names).toEqual(['a.msg', 'b.msg']);
    const reads = c.reads;
    c.sweep();
    later();
    await c.dir(d);
    expect(c.reads).toBe(reads + 2); // the inbox folder and its s1 folder, read again with nothing changed
    // The periodic check finds nothing the cache missed: it stays on.
    clock += VERIFY_MS;
    c.sweep();
    later();
    await c.dir(d);
    expect(c.disabled).toBe(false);
  });

  it('Windows: a new file shows on the next build, whatever the folder stat says', async () => {
    const d = path.join(home, 'pins');
    fs.mkdirSync(d);
    const f = path.join(d, 'a.json');
    const c = cache(undefined, 'win32');
    expect(await c.json(f)).toBeNull();
    const old = fs.statSync(d);
    await writeJsonAtomic(f, { pinned: true });
    const real = fsp.stat;
    vi.spyOn(fsp, 'stat').mockImplementation(async (p, o) => (p === d ? old : real(p, o as never)));
    c.sweep();
    later();
    expect(await c.json(f)).toEqual({ pinned: true });
  });

  it('elsewhere a folder listing follows the folder stat (the Windows case above would stay stale)', async () => {
    const { names } = await listAfterSilentAdd('linux');
    expect(names).toEqual(['a.msg']);
  });

  it('Windows: one listing check serves a build (at most every LISTING_MS)', async () => {
    const d = path.join(home, 'inbox', 's1');
    fs.mkdirSync(d, { recursive: true });
    const c = cache(undefined, 'win32');
    await c.dir(d);
    const reads = c.reads;
    await c.dir(d);
    await c.has(path.join(d, 'x.msg'));
    expect(c.reads).toBe(reads);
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
