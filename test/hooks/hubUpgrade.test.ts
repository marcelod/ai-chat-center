import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../../src/core/paths.js';
import { saveConfig } from '../../src/core/config.js';
import { replaceOlderHub, type EnsureHubOptions } from '../../src/hooks/ensureHub.js';
import { hubUpgradeDue, runHubUpgrade, spawnUpgradeHelper, UPGRADE_RETRY_MS } from '../../src/hooks/hubUpgrade.js';
import { EventEmitter } from 'node:events';
import { tmpDir } from '../helpers/tmp.js';

beforeEach(() => {
  process.env.AI_CHAT_CENTER_HOME = tmpDir('acc-up-');
});

const writeHub = (rec: { port: number; pid: number; version?: string }, token = 'tok') => {
  fs.mkdirSync(paths().home, { recursive: true });
  fs.writeFileSync(paths().hubJson, JSON.stringify(rec));
  fs.writeFileSync(paths().token, token);
};
const proofOf = (token: string, challenge: string, port: number, pid: number, version: string) =>
  crypto.createHmac('sha256', token).update(`${challenge}|${port}|${pid}|${version}`).digest('hex');

/**
 * A fake world with one hub at a time: health answers like the real hub recorded in hub.json; spawning
 * writes a hub of the spawning copy's version (with its version in hub.json, as main.ts does).
 */
function world(start: { version: string; pid: number; port: number }) {
  const w = { hub: { ...start, token: 'tok0' }, spawned: [] as string[], killed: [] as number[], nextPid: 5000 };
  writeHub({ port: start.port, pid: start.pid, version: start.version }, 'tok0');
  const deps = (version: string): EnsureHubOptions => ({
    version,
    health: async (port, challenge) =>
      port === w.hub.port ? { ok: true as const, version: w.hub.version, pid: w.hub.pid, proof: proofOf(w.hub.token, challenge, port, w.hub.pid, w.hub.version) } : 'refused',
    kill: (pid) => void w.killed.push(pid),
    isAlive: () => false,
    spawnHub: () => {
      w.spawned.push(version);
      const pid = w.nextPid++;
      w.hub = { version, pid, port: w.hub.port + 1, token: `tok${pid}` };
      writeHub({ port: w.hub.port, pid, version }, w.hub.token);
    },
    pollMs: 5,
    timeoutMs: 500,
  });
  return { w, deps };
}

describe('hubUpgradeDue (the cheap check of every prompt hook)', () => {
  const alive = () => true;
  it('no hub.json: nothing to replace (an idle-exited hub is not brought back)', () => {
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive })).toBe(false);
  });
  it('a hub of the same or a newer version: nothing to do, without asking the hub', () => {
    writeHub({ port: 7777, pid: 10, version: '1.2.0' });
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive })).toBe(false);
    writeHub({ port: 7777, pid: 10, version: '1.10.0' });
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive })).toBe(false);
  });
  it('an older hub (or one that records no version) is due once per hub and version', () => {
    writeHub({ port: 7777, pid: 10, version: '1.1.9' });
    let now = 1_000_000;
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive, now: () => now })).toBe(true);
    // Recorded: the next hooks do not start another helper, even if the swap failed.
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive, now: () => now + 1000 })).toBe(false);
    now += UPGRADE_RETRY_MS + 1;
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive, now: () => now })).toBe(true);
    // Another hub (new pid): due at once.
    writeHub({ port: 7777, pid: 11 });
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: alive, now: () => now })).toBe(true);
  });
  it('a hub.json whose pid is dead: nothing to replace', () => {
    writeHub({ port: 7777, pid: 10, version: '0.0.1' });
    expect(hubUpgradeDue({ version: '1.2.0', isAlive: () => false })).toBe(false);
  });
});

describe('spawnUpgradeHelper', () => {
  it('starts `hook.mjs hub-upgrade` detached with no output, and a spawn failure is only logged', () => {
    const calls: Array<{ cmd: string; args: string[]; opts: Record<string, unknown> }> = [];
    const child = new EventEmitter() as EventEmitter & { unref: () => void };
    let unrefs = 0;
    child.unref = () => void unrefs++;
    const fake = ((cmd: string, args: string[], opts: Record<string, unknown>) => (calls.push({ cmd, args, opts }), child)) as unknown as typeof import('node:child_process').spawn;
    const logged: string[] = [];
    spawnUpgradeHelper((m) => void logged.push(m), fake);
    expect(calls).toHaveLength(1);
    expect(calls[0].cmd).toBe(process.execPath);
    expect(path.basename(calls[0].args[0])).toBe('hook.mjs');
    expect(calls[0].args[1]).toBe('hub-upgrade');
    expect(calls[0].opts).toMatchObject({ detached: true, stdio: 'ignore' });
    expect(unrefs).toBe(1);
    child.emit('error', new Error('spawn ENOENT'));
    expect(logged.join('\n')).toContain('spawn ENOENT');
  });
});

describe('replaceOlderHub (replace-only ensureHub)', () => {
  it('replaces a proven older hub and returns the new url', async () => {
    const { w, deps } = world({ version: '1.0.0', pid: 100, port: 7000 });
    const seen: number[] = [];
    const url = await replaceOlderHub({ ...deps('1.1.0'), beforeReplace: async (h) => void seen.push(h.port) });
    expect(w.killed).toEqual([100]);
    expect(w.spawned).toEqual(['1.1.0']);
    expect(seen).toEqual([7000]);
    expect(url).toBe(`http://127.0.0.1:7001/#token=${w.hub.token}`);
  });
  it('never starts a hub when none runs, nor replaces a same or newer one', async () => {
    let spawned = 0;
    expect(await replaceOlderHub({ version: '1.0.0', spawnHub: () => void spawned++, health: async () => 'refused', pollMs: 5 })).toBeNull();
    writeHub({ port: 7000, pid: 100, version: '1.0.0' });
    expect(await replaceOlderHub({ version: '1.0.0', spawnHub: () => void spawned++, health: async () => 'refused', pollMs: 5 })).toBeNull();
    const { w, deps } = world({ version: '2.0.0', pid: 100, port: 7000 });
    expect(await replaceOlderHub(deps('1.0.0'))).toBeNull();
    expect(await replaceOlderHub(deps('2.0.0'))).toBeNull();
    expect(spawned).toBe(0);
    expect(w.spawned).toEqual([]);
    expect(w.killed).toEqual([]);
  });
  it('a hub that cannot prove the token is never replaced nor given the token', async () => {
    writeHub({ port: 7000, pid: 100, version: '0.1.0' });
    let spawned = 0;
    let before = 0;
    const r = await replaceOlderHub({
      version: '1.0.0',
      health: async () => ({ ok: true as const, version: '0.1.0', pid: 100, proof: 'f'.repeat(64) }),
      identify: async () => null,
      spawnHub: () => void spawned++,
      beforeReplace: async () => void before++,
      pollMs: 5,
    });
    expect(r).toBeNull();
    expect(spawned).toBe(0);
    expect(before).toBe(0);
  });
});

describe('runHubUpgrade (the detached helper)', () => {
  it('two plugin copies never replace each other in a loop: only the strictly newer one swaps, once', async () => {
    const { w, deps } = world({ version: '1.0.0', pid: 100, port: 7000 });
    const run = (version: string) =>
      runHubUpgrade({ version, replace: (o) => replaceOlderHub({ ...deps(version), ...o }), windowOpen: async () => false, openWindow: async () => {}, log: () => {} });
    // Older copy A (1.0.0) and newer copy B (1.1.0) take turns, as two open sessions would.
    const results: string[] = [];
    for (let i = 0; i < 4; i++) {
      results.push(await run('1.0.0'));
      results.push(await run('1.1.0'));
    }
    expect(w.spawned).toEqual(['1.1.0']);
    expect(w.killed).toEqual([100]);
    expect(results.filter((r) => r === 'upgraded')).toHaveLength(1);
    expect(w.hub.version).toBe('1.1.0');
    // And the cheap check agrees: neither copy is due any more.
    expect(hubUpgradeDue({ version: '1.0.0', isAlive: () => true })).toBe(false);
    expect(hubUpgradeDue({ version: '1.1.0', isAlive: () => true })).toBe(false);
  });

  it('reopens the app window on the new hub when one was open on the old hub and the window setting is on', async () => {
    await saveConfig({ openWindow: true });
    const { w, deps } = world({ version: '1.0.0', pid: 100, port: 7000 });
    const asked: Array<{ port: number; token: string }> = [];
    const opened: string[] = [];
    const r = await runHubUpgrade({
      version: '1.1.0',
      replace: (o) => replaceOlderHub({ ...deps('1.1.0'), ...o }),
      windowOpen: async (port, token) => (asked.push({ port, token }), true),
      openWindow: async (url) => void opened.push(url),
      log: () => {},
    });
    expect(r).toBe('upgraded');
    // Asked of the OLD hub, before it is stopped, with its proven token.
    expect(asked).toEqual([{ port: 7000, token: 'tok0' }]);
    expect(opened).toEqual([`http://127.0.0.1:7001/#token=${w.hub.token}`]);
  });

  it('opens nothing when no page was open, or when the window setting is off', async () => {
    const opened: string[] = [];
    for (const [open, setting] of [[false, true], [true, false]] as const) {
      await saveConfig({ openWindow: setting });
      const { deps } = world({ version: '1.0.0', pid: 100, port: 7000 });
      expect(
        await runHubUpgrade({
          version: '1.1.0',
          replace: (o) => replaceOlderHub({ ...deps('1.1.0'), ...o }),
          windowOpen: async () => open,
          openWindow: async (url) => void opened.push(url),
          log: () => {},
        }),
      ).toBe('upgraded');
    }
    expect(opened).toEqual([]);
  });

  it('one swap at a time: a helper that finds the lock held does nothing', async () => {
    fs.mkdirSync(paths().home, { recursive: true });
    fs.writeFileSync(path.join(paths().home, 'hub-upgrade.lock'), JSON.stringify({ pid: process.pid, ts: new Date().toISOString() }));
    let replaced = 0;
    const r = await runHubUpgrade({ version: '1.1.0', replace: async () => (replaced++, null), windowOpen: async () => false, openWindow: async () => {}, log: () => {} });
    expect(r).toBe('busy');
    expect(replaced).toBe(0);
  });

  it('never throws: a failure is logged and reported as failed', async () => {
    const logged: string[] = [];
    const r = await runHubUpgrade({ version: '1.1.0', replace: async () => { throw new Error('hub did not start'); }, windowOpen: async () => false, openWindow: async () => {}, log: (m) => void logged.push(m) });
    expect(r).toBe('failed');
    expect(logged.join('\n')).toContain('hub did not start');
    // The lock is released.
    expect(fs.existsSync(path.join(paths().home, 'hub-upgrade.lock'))).toBe(false);
  });
});
