import { describe, expect, it, vi } from 'vitest';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { saveConfig } from '../../src/core/config.js';
import { tmpDir } from '../helpers/tmp.js';
import {
  BACKOFF_AFTER,
  CHECK_INTERVAL_MS,
  FIRST_TICK_MS,
  MAX_BACKOFF_MS,
  MAX_TICK_MS,
  createUpdateChecker,
  defaultEnabled,
  forLog,
  intervalAfter,
  startHubSwap,
  updateCheckOffByEnv,
  type UpdateCache,
  type UpdateCheckDeps,
} from '../../src/hub/updateCheck/index.js';
import type { CheckResult, PluginInstall } from '../../src/shared/updateCheck.js';

const HOUR = 3600_000;
const T0 = Date.parse('2026-12-11T12:00:00Z');
const MARKET: PluginInstall = { kind: 'marketplace', configDir: '/home/u/.claude', repo: 'marcelod/ai-chat-center', pluginPath: 'plugin' };
const FOLDER: PluginInstall = { kind: 'folder', root: '/home/u/src/ai-chat-center/plugin' };

/** A checker with everything injected: the clock, the timers, the cache, the setting and the checks. */
function setup(over: Partial<UpdateCheckDeps> & { cache?: unknown; on?: boolean; result?: CheckResult | (() => Promise<CheckResult>) } = {}) {
  let t = T0;
  const timers: { fn: () => void; ms: number }[] = [];
  const saved: UpdateCache[] = [];
  const logs: string[] = [];
  let cache: unknown = over.cache ?? null;
  const state = { on: over.on ?? true, result: over.result ?? ({ ok: true, latest: '1.1.0' } as CheckResult) };
  const run = () => (typeof state.result === 'function' ? state.result() : Promise.resolve(state.result));
  const checkMarketplace = vi.fn(run);
  const checkFolder = vi.fn(run);
  const changes = vi.fn();
  const c = createUpdateChecker({
    install: () => MARKET,
    installedVersion: () => undefined,
    checkMarketplace,
    checkFolder,
    enabled: async () => state.on,
    readCache: async () => cache,
    writeCache: async (x) => {
      saved.push(x);
      cache = x;
    },
    version: '1.0.0',
    now: () => t,
    setTimer: (fn, ms) => {
      const h = { fn, ms };
      timers.push(h);
      return h;
    },
    clearTimer: (h) => {
      const i = timers.indexOf(h as (typeof timers)[number]);
      if (i >= 0) timers.splice(i, 1);
    },
    log: (m) => logs.push(m),
    home: '/home/u',
    ...over,
  });
  c.onChange(changes);
  return {
    c,
    timers,
    saved,
    logs,
    changes,
    checkMarketplace,
    checkFolder,
    state,
    advance: (ms: number) => (t += ms),
    now: () => t,
  };
}

describe('update check: interval and backoff', () => {
  it('24 h, doubling from the third failure in a row, capped at 7 days', () => {
    expect(CHECK_INTERVAL_MS).toBe(24 * HOUR);
    expect(intervalAfter(0)).toBe(24 * HOUR);
    expect(intervalAfter(BACKOFF_AFTER - 1)).toBe(24 * HOUR);
    expect(intervalAfter(BACKOFF_AFTER)).toBe(48 * HOUR);
    expect(intervalAfter(BACKOFF_AFTER + 1)).toBe(96 * HOUR);
    expect(intervalAfter(50)).toBe(MAX_BACKOFF_MS);
    expect(MAX_BACKOFF_MS).toBeLessThan(2 ** 31);
  });
  it('the environment variable turns it off', () => {
    expect(updateCheckOffByEnv({})).toBe(false);
    expect(updateCheckOffByEnv({ AI_CHAT_CENTER_NO_UPDATE_CHECK: '1' })).toBe(true);
    expect(updateCheckOffByEnv({ AI_CHAT_CENTER_NO_UPDATE_CHECK: 'yes' })).toBe(true);
    expect(updateCheckOffByEnv({ AI_CHAT_CENTER_NO_UPDATE_CHECK: '' })).toBe(false);
    expect(updateCheckOffByEnv({ AI_CHAT_CENTER_NO_UPDATE_CHECK: '0' })).toBe(false);
    expect(updateCheckOffByEnv({ AI_CHAT_CENTER_NO_UPDATE_CHECK: 'false' })).toBe(false);
  });
  it('log lines lose the home folder and the user info of URLs', () => {
    const s = forLog('fetch https://user:ghp_secret@github.com/x.git failed in /home/u/src/repo\nfatal: ssh://git@host/r', '/home/u');
    expect(s).toBe('fetch https://github.com/x.git failed in ~/src/repo fatal: ssh://host/r');
    expect(s).not.toContain('ghp_secret');
    // A password that holds an @ loses all of it, not only the part before the first @.
    expect(forLog('fatal: https://me:p@ss@github.com/x.git', '/home/u')).toBe('fatal: https://github.com/x.git');
  });
});

describe('update check: scheduler', () => {
  it('no saved result: checks at the first tick (1 minute after start), then waits 24 h', async () => {
    const s = setup();
    await s.c.start();
    expect(s.timers.map((x) => x.ms)).toEqual([FIRST_TICK_MS]);
    expect(s.checkMarketplace).not.toHaveBeenCalled();
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledWith(MARKET);
    expect(s.saved).toEqual([{ checkedAt: T0, kind: 'marketplace', current: '1.0.0', latest: '1.1.0' }]);
    expect(s.c.newVersion()).toEqual({ version: '1.1.0', kind: 'marketplace' });
    // The next tick at most an hour later (the setting is read again), and no new check before 24 h.
    expect(s.timers.at(-1)!.ms).toBe(MAX_TICK_MS);
    s.advance(23 * HOUR);
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(1);
    expect(s.timers.at(-1)!.ms).toBe(HOUR);
    s.advance(HOUR);
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(2);
  });

  it('a saved result younger than 24 h: no check at start, and its notice shows at once', async () => {
    const s = setup({ cache: { checkedAt: T0 - 2 * HOUR, kind: 'marketplace', current: '1.0.0', latest: '1.2.0' } });
    await s.c.start();
    expect(s.c.newVersion()).toEqual({ version: '1.2.0', kind: 'marketplace' });
    expect(s.changes).toHaveBeenCalledTimes(1);
    await s.c.tick();
    expect(s.checkMarketplace).not.toHaveBeenCalled();
    s.advance(22 * HOUR);
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(1);
  });

  it('a saved result of another install kind, or from the future, does not count', async () => {
    const s = setup({ cache: { checkedAt: T0 - HOUR, kind: 'folder', current: '1.0.0', latest: '1.2.0' } });
    await s.c.start();
    expect(s.c.newVersion()).toBeUndefined();
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(1);
    const f = setup({ cache: { checkedAt: T0 + 48 * HOUR, kind: 'marketplace', current: '1.0.0' } });
    await f.c.start();
    await f.c.tick();
    expect(f.checkMarketplace).toHaveBeenCalledTimes(1);
  });

  it('one check at a time', async () => {
    let release!: (r: CheckResult) => void;
    const s = setup({ result: () => new Promise<CheckResult>((r) => (release = r)) });
    await s.c.start();
    const a = s.c.tick();
    const b = s.c.tick();
    await vi.waitFor(() => expect(s.checkMarketplace).toHaveBeenCalledTimes(1));
    release({ ok: true, latest: '1.1.0' });
    await Promise.all([a, b]);
    expect(s.checkMarketplace).toHaveBeenCalledTimes(1);
  });

  it('a failure keeps the previous answer, is saved with its count, logged without home or credentials, never thrown', async () => {
    const s = setup({ cache: { checkedAt: T0 - 25 * HOUR, kind: 'marketplace', current: '1.0.0', latest: '1.2.0' } });
    s.state.result = { ok: false, error: 'could not read https://bob:tok3n@example.com/r in /home/u/x' };
    await s.c.start();
    await s.c.tick();
    expect(s.c.newVersion()).toEqual({ version: '1.2.0', kind: 'marketplace' });
    expect(s.saved.at(-1)).toEqual({ checkedAt: T0, kind: 'marketplace', current: '1.0.0', latest: '1.2.0', failures: 1 });
    expect(s.logs.join('\n')).toContain('marketplace check failed (1 in a row): could not read https://example.com/r in ~/x');
    expect(s.logs.join('\n')).not.toMatch(/tok3n|\/home\/u/);
    // A thrown check counts as a failure too.
    s.state.result = () => Promise.reject(new Error('boom'));
    s.advance(24 * HOUR);
    await s.c.tick();
    expect(s.saved.at(-1)!.failures).toBe(2);
  });

  it('backoff: after 3 failures in a row the next check waits 48 h; a success resets it', async () => {
    const s = setup({ result: { ok: false, error: 'offline' } });
    await s.c.start();
    for (let i = 0; i < 3; i++) {
      await s.c.tick();
      s.advance(24 * HOUR);
    }
    expect(s.checkMarketplace).toHaveBeenCalledTimes(3);
    expect(s.saved.at(-1)!.failures).toBe(3);
    await s.c.tick(); // 24 h after the third failure: not yet
    expect(s.checkMarketplace).toHaveBeenCalledTimes(3);
    s.advance(24 * HOUR);
    s.state.result = { ok: true, latest: '1.0.0' };
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(4);
    expect(s.saved.at(-1)).toEqual({ checkedAt: s.now(), kind: 'marketplace', current: '1.0.0', latest: '1.0.0' });
  });

  it('a malformed version is a failure', async () => {
    const s = setup({ result: { ok: true, latest: '1.2.0; rm -rf' } });
    await s.c.start();
    await s.c.tick();
    expect(s.c.newVersion()).toBeUndefined();
    expect(s.saved.at(-1)!.failures).toBe(1);
  });

  it('same or older version: no notice; the change is sent only when the answer changes', async () => {
    const s = setup({ result: { ok: true, latest: '1.0.0' } });
    await s.c.start();
    await s.c.tick();
    expect(s.c.newVersion()).toBeUndefined();
    expect(s.changes).not.toHaveBeenCalled();
    s.state.result = { ok: true, latest: '0.9.0' };
    s.advance(24 * HOUR);
    await s.c.tick();
    expect(s.changes).not.toHaveBeenCalled();
    s.state.result = { ok: true, latest: '1.0.1' };
    s.advance(24 * HOUR);
    await s.c.tick();
    expect(s.changes).toHaveBeenCalledTimes(1);
    s.advance(24 * HOUR);
    await s.c.tick(); // the same answer again
    expect(s.changes).toHaveBeenCalledTimes(1);
  });

  it('the installed version on disk newer than the hub counts as current (an update already installed)', async () => {
    let disk: string | undefined = '1.1.0';
    const s = setup({ installedVersion: () => disk, result: { ok: true, latest: '1.1.0' } });
    await s.c.start();
    await s.c.tick();
    expect(s.c.current()).toBe('1.1.0');
    expect(s.c.newVersion()).toBeUndefined();
    // refresh() reads it again without any request: the notice of 1.2.0 goes once 1.2.0 is on disk.
    s.state.result = { ok: true, latest: '1.2.0' };
    disk = undefined;
    s.advance(24 * HOUR);
    await s.c.tick();
    expect(s.c.newVersion()).toEqual({ version: '1.2.0', kind: 'marketplace' });
    disk = '1.2.0';
    s.c.refresh();
    expect(s.c.newVersion()).toBeUndefined();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(2);
    expect(s.changes).toHaveBeenCalledTimes(2);
  });

  it('a folder install runs the folder check', async () => {
    const s = setup({ install: () => FOLDER });
    await s.c.start();
    await s.c.tick();
    expect(s.checkFolder).toHaveBeenCalledWith(FOLDER, expect.any(Function));
    expect(s.checkMarketplace).not.toHaveBeenCalled();
    expect(s.c.newVersion()).toEqual({ version: '1.1.0', kind: 'folder' });
    expect(s.logs).toContain('update check: the hub runs from a plugin folder (git)');
  });

  it("the folder check's note (git's error line) reaches the hub log without the home folder or URL credentials", async () => {
    const s = setup({
      install: () => FOLDER,
      checkFolder: vi.fn(async (_i: unknown, note: (line: string) => void) => {
        note('folder check: fetch-failed:auth (git fetch (exit 128): fatal: could not read from https://me:tok3n@github.com/o/r.git in /home/u/src/repo)');
        return { ok: false as const, error: 'fetch-failed:auth' };
      }),
    });
    await s.c.start();
    await s.c.tick();
    const line = s.logs.find((l) => l.includes('fetch-failed:auth ('));
    expect(line).toBe('update check: folder check: fetch-failed:auth (git fetch (exit 128): fatal: could not read from https://github.com/o/r.git in ~/src/repo)');
    expect(s.logs.join('\n')).not.toMatch(/tok3n|me:|\/home\/u/);
  });

  it('off by config: the tick reads only the setting (no check, no write) and the notice goes; on again checks', async () => {
    const s = setup({ cache: { checkedAt: T0 - 30 * HOUR, kind: 'marketplace', current: '1.0.0', latest: '1.2.0' }, on: false });
    await s.c.start();
    expect(s.c.newVersion()).toBeUndefined();
    await s.c.tick();
    expect(s.checkMarketplace).not.toHaveBeenCalled();
    expect(s.saved).toEqual([]);
    expect(s.timers.at(-1)!.ms).toBe(MAX_TICK_MS);
    s.state.on = true;
    await s.c.tick();
    expect(s.checkMarketplace).toHaveBeenCalledTimes(1);
    expect(s.c.newVersion()).toEqual({ version: '1.1.0', kind: 'marketplace' });
    s.state.on = false;
    await s.c.tick();
    expect(s.c.newVersion()).toBeUndefined();
    expect(s.changes).toHaveBeenCalledTimes(2);
  });

  it('off by the environment variable, whatever the config says', async () => {
    const prev = process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK;
    process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK = '1';
    try {
      const s = setup({ enabled: undefined });
      await s.c.start();
      await s.c.tick();
      expect(s.checkMarketplace).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK;
      else process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK = prev;
    }
  });

  it('no install (a hub run by hand): nothing is checked or scheduled, one log line', async () => {
    const s = setup({ install: () => null });
    await s.c.start();
    expect(s.timers).toEqual([]);
    await s.c.tick();
    expect(s.checkMarketplace).not.toHaveBeenCalled();
    expect(s.c.newVersion()).toBeUndefined();
    expect(s.logs).toEqual(['update check: the hub does not run from an installed plugin: nothing is checked']);
  });

  it('stop: no more ticks scheduled', async () => {
    const s = setup();
    await s.c.start();
    s.c.stop();
    expect(s.timers).toEqual([]);
    await s.c.tick();
    expect(s.timers).toEqual([]);
  });
});

describe('hub swap after a folder update', () => {
  it('starts the new hook.mjs hub-upgrade, detached, and logs a spawn error', () => {
    const handlers: Record<string, (e: Error) => void> = {};
    const child = { on: vi.fn((ev: string, fn: (e: Error) => void) => ((handlers[ev] = fn), child)), unref: vi.fn() };
    const spawnFn = vi.fn(() => child) as unknown as typeof import('node:child_process').spawn;
    const logs: string[] = [];
    startHubSwap({ kind: 'folder', root: '/r/plugin' }, (m) => logs.push(m), spawnFn);
    expect(spawnFn).toHaveBeenCalledWith(process.execPath, [path.join('/r/plugin', 'dist', 'hook.mjs'), 'hub-upgrade'], expect.objectContaining({ detached: true, stdio: 'ignore' }));
    expect(child.unref).toHaveBeenCalled();
    handlers.error(new Error('ENOENT'));
    expect(logs[0]).toContain('could not start: ENOENT');
  });
});

describe('update check: the real setting', () => {
  it('/cc updates off (config checkUpdates false) turns it off; the environment variable wins over on', async () => {
    const home = tmpDir('acc-upd-');
    const prev = process.env.AI_CHAT_CENTER_HOME;
    const prevEnv = process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK;
    process.env.AI_CHAT_CENTER_HOME = home;
    delete process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK;
    try {
      expect(await defaultEnabled()).toBe(true);
      await saveConfig({ checkUpdates: false });
      expect(await defaultEnabled()).toBe(false);
      await saveConfig({ checkUpdates: true });
      expect(await defaultEnabled()).toBe(true);
      process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK = '1';
      expect(await defaultEnabled()).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.AI_CHAT_CENTER_HOME;
      else process.env.AI_CHAT_CENTER_HOME = prev;
      if (prevEnv === undefined) delete process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK;
      else process.env.AI_CHAT_CENTER_NO_UPDATE_CHECK = prevEnv;
      await fsp.rm(home, { recursive: true, force: true });
    }
  });
});
