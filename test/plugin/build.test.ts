import { describe, it, expect, beforeAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../helpers/tmp.js';

const root = path.resolve(__dirname, '..', '..');
const dist = path.join(root, 'plugin', 'dist');
const stdin = JSON.stringify({ session_id: 'x', transcript_path: '', cwd: '.' });

function tmpHome(): string {
  return tmpDir('acc-build-');
}

function run(script: string, args: string[], home: string) {
  return spawnSync(process.execPath, [path.join(dist, script), ...args], {
    input: stdin,
    encoding: 'utf8',
    timeout: 15_000,
    env: { ...process.env, AI_CHAT_CENTER_HOME: home },
  });
}

describe('plugin bundle', () => {
  beforeAll(() => {
    const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'build.mjs')], {
      cwd: root,
      encoding: 'utf8',
    });
    if (r.status !== 0) throw new Error(`build failed:\n${r.stdout}\n${r.stderr}`);
  }, 180_000);

  it('produces the bundles and the UI', () => {
    for (const f of ['hook.mjs', 'waiter.mjs', 'hub.mjs', path.join('ui', 'index.html')]) {
      expect(fs.existsSync(path.join(dist, f)), f).toBe(true);
    }
    for (const f of ['hook.js', 'waiter.js', 'hub.js']) expect(fs.existsSync(path.join(dist, f)), f).toBe(false);
  });

  it("carries CHANGELOG.md next to hub.mjs for the app's What's new", () => {
    const shipped = path.join(dist, 'CHANGELOG.md');
    expect(fs.existsSync(shipped)).toBe(true);
    expect(fs.readFileSync(shipped, 'utf8')).toBe(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'));
  });

  // Spec 2026-12-02-next-message-suggestion: the hooks module runs inside Claude Code, with no Node and no
  // `require`, and `claude plugin validate` wants `register` declared at the top of the file.
  it('suggestion.mjs is a plain ES module with no Node import and a top-level register function', async () => {
    const src = fs.readFileSync(path.join(dist, 'suggestion.mjs'), 'utf8');
    expect(src).not.toMatch(/\brequire\(|from ['"]node:|import\(/);
    expect(src).toMatch(/^function register\(/m);
    const mod = (await import(path.join(dist, 'suggestion.mjs'))) as { register?: unknown };
    expect(typeof mod.register).toBe('function');
  });

  it('hook.mjs prompt-submit is silent for an unconnected session', () => {
    const r = run('hook.mjs', ['prompt-submit'], tmpHome());
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('');
  });

  // Review 2026-11-27: the status line wrapper runs the recorded command only when the record is signed.
  it('statusline.mjs runs the recorded command only from a signed record', async () => {
    const home = tmpHome();
    const marker = path.join(home, 'ran');
    const command = `${JSON.stringify(process.execPath)} -e "require('fs').writeFileSync(process.argv[1], 'x')" ${JSON.stringify(marker)}`;
    fs.writeFileSync(path.join(home, 'statusline.json'), JSON.stringify({ original: { type: 'command', command } }));
    expect(run('statusline.mjs', [], home).status).toBe(0);
    expect(fs.existsSync(marker)).toBe(false); // unsigned: not run
    process.env.AI_CHAT_CENTER_HOME = home;
    const { writeStatuslineState } = await import('../../src/core/statuslineState.js');
    await writeStatuslineState({ type: 'command', command });
    expect(run('statusline.mjs', [], home).status).toBe(0);
    expect(fs.existsSync(marker)).toBe(true);
  });

  it('waiter.mjs exits quickly and silently for an unconnected session', () => {
    const t = Date.now();
    const r = run('waiter.mjs', ['stop'], tmpHome());
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(Date.now() - t).toBeLessThan(10_000);
  });

  it('hub.mjs serves health and the UI', async () => {
    const home = tmpHome();
    const child = spawn(process.execPath, [path.join(dist, 'hub.mjs')], {
      // The new version check off: a hub built from this repository may find its folder install and run git fetch.
      env: { ...process.env, AI_CHAT_CENTER_HOME: home, AI_CHAT_CENTER_PORT: '0', AI_CHAT_CENTER_NO_UPDATE_CHECK: '1' },
      stdio: 'ignore',
    });
    try {
      const hubJson = path.join(home, 'hub.json');
      let port = 0;
      for (let i = 0; i < 100 && !port; i++) {
        try {
          port = JSON.parse(fs.readFileSync(hubJson, 'utf8')).port;
        } catch {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      expect(port).toBeGreaterThan(0);
      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(await health.json()).toMatchObject({ ok: true });
      const page = await fetch(`http://127.0.0.1:${port}/`);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('<html');
      // What's new: the bundled hub serves the CHANGELOG.md copied next to it.
      const token = fs.readFileSync(path.join(home, 'token'), 'utf8').trim();
      const changelog = await fetch(`http://127.0.0.1:${port}/api/changelog`, { headers: { authorization: `Bearer ${token}` } });
      expect(changelog.status).toBe(200);
      const entries = (await changelog.json()) as { version: string }[];
      expect(entries.length).toBeGreaterThan(0);
      expect(entries[0].version).toMatch(/^\d+\.\d+\.\d+/);
    } finally {
      child.kill();
    }
  });

  // The new version notice: the built hub infers its plugin root from its own location (<root>/dist/hub.mjs). Run
  // from plugin/dist with a fake home whose ~/.claude names this repository as a directory marketplace, it must find
  // plugin/ as a folder install; without that record, no install. The check itself stays off (no git, no network):
  // only the hub log's line about the install is read.
  async function installLine(withMarketplace: boolean): Promise<string> {
    const fakeHome = tmpHome();
    const state = path.join(fakeHome, 'acc');
    if (withMarketplace) {
      const plugins = path.join(fakeHome, '.claude', 'plugins');
      fs.mkdirSync(plugins, { recursive: true });
      const known = { 'ai-chat-center': { source: { source: 'directory', path: root }, installLocation: root, lastUpdated: '2026-12-11T00:00:00.000Z' } };
      fs.writeFileSync(path.join(plugins, 'known_marketplaces.json'), JSON.stringify(known));
    }
    // The system variables stay (Windows needs SystemRoot); the home is the fake one and PATH holds only node, so
    // no `claude` is found.
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(path|home|userprofile|homedrive|homepath|claude_config_dir|ai_chat_center_.*)$/i.test(k)) env[k] = v;
    Object.assign(env, {
      HOME: fakeHome,
      USERPROFILE: fakeHome,
      PATH: path.dirname(process.execPath),
      AI_CHAT_CENTER_HOME: state,
      AI_CHAT_CENTER_PORT: '0',
      AI_CHAT_CENTER_NO_UPDATE_CHECK: '1',
    });
    const child = spawn(process.execPath, [path.join(dist, 'hub.mjs')], { env, stdio: 'ignore' });
    try {
      const log = path.join(state, 'logs', 'hub.log');
      for (let i = 0; i < 150; i++) {
        const line = (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '').split('\n').find((l) => l.includes('update check: the hub '));
        if (line) return line;
        await new Promise((r) => setTimeout(r, 100));
      }
      return '';
    } finally {
      child.kill();
    }
  }

  it('hub.mjs run from plugin/dist finds plugin/ as a folder install when a directory marketplace points at the repository', async () => {
    expect(await installLine(true)).toContain('update check: the hub runs from a plugin folder (git)');
    expect(await installLine(false)).toContain('update check: the hub does not run from an installed plugin');
  });
});
