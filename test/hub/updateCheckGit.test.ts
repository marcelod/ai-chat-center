import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn as realSpawn, spawnSync, type ChildProcess, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BATCH_SSH,
  OUTPUT_CAP,
  emptyHooksDir,
  gitConfigArgs,
  gitEnv,
  isCommitHash,
  isPlainVersion,
  isSafeRefName,
  makeRunGit,
  repoRelativePath,
  runGit,
  stripUserInfo,
  type Spawn,
} from '../../src/hub/updateCheck/git.js';

let home: string;
const savedHome = process.env.AI_CHAT_CENTER_HOME;
beforeAll(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acc-git-')));
  process.env.AI_CHAT_CENTER_HOME = path.join(home, 'state');
});
afterAll(() => {
  if (savedHome === undefined) delete process.env.AI_CHAT_CENTER_HOME;
  else process.env.AI_CHAT_CENTER_HOME = savedHome;
  fs.rmSync(home, { recursive: true, force: true });
});

describe('argument validation', () => {
  it('accepts plain remote and branch names only', () => {
    for (const s of ['origin', 'main', 'feature/x-1', 'up/stream', 'v1.2']) expect(isSafeRefName(s)).toBe(true);
    for (const s of ['', '-x', '--upload-pack=x', 'a..b', 'a b', '/a', 'a/', 'a//b', 'a.lock', 'a;b', 'a\nb', 'é', 42]) expect(isSafeRefName(s)).toBe(false);
  });
  it('accepts full commit hashes only', () => {
    expect(isCommitHash('a'.repeat(40))).toBe(true);
    expect(isCommitHash('0123456789abcdef'.repeat(4))).toBe(true);
    for (const s of ['a'.repeat(39), 'A'.repeat(40), 'HEAD', `${'a'.repeat(40)}\n`, 'g'.repeat(40)]) expect(isCommitHash(s)).toBe(false);
  });
  it('accepts x.y.z versions only', () => {
    expect(isPlainVersion('0.9.16')).toBe(true);
    for (const s of ['0.9', '1.0.0-beta', 'v1.0.0', ' 1.0.0', 1]) expect(isPlainVersion(s)).toBe(false);
  });
  it('gives a repository path for a folder inside the repository only', () => {
    expect(repoRelativePath('/r', '/r/plugin')).toBe('plugin');
    expect(repoRelativePath('/r', '/r')).toBe('');
    expect(repoRelativePath('/r', '/r/a/b')).toBe('a/b');
    expect(repoRelativePath('/r', '/other')).toBeNull();
    expect(repoRelativePath('/r/x', '/r')).toBeNull();
  });
  it('removes user info from URLs', () => {
    expect(stripUserInfo("fatal: unable to access 'https://user:tok3n@github.com/a/b.git/': 403")).toBe("fatal: unable to access 'https://github.com/a/b.git/': 403");
    expect(stripUserInfo('ssh://git@host/x and http://t@h/y')).toBe('ssh://host/x and http://h/y');
    expect(stripUserInfo('https://user:p@ss@host/x')).toBe('https://host/x');
  });
});

describe('gitEnv', () => {
  it('removes askpass and repository variables and sets the no-prompt ones', () => {
    const env = gitEnv({ PATH: '/bin', SSH_ASKPASS: '/usr/bin/ksshaskpass', GIT_DIR: '/x/.git', GIT_WORK_TREE: '/x', GIT_INDEX_FILE: '/i', DISPLAY: ':0' }, 'linux', false);
    expect(env.SSH_ASKPASS).toBeUndefined();
    expect(env.GIT_DIR).toBeUndefined();
    expect(env.GIT_WORK_TREE).toBeUndefined();
    expect(env.GIT_INDEX_FILE).toBeUndefined();
    expect(env).toMatchObject({ PATH: '/bin', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/bin/false', SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never', LC_ALL: 'C' });
    expect(env.GIT_SSH_COMMAND).toBeUndefined();
    expect(gitEnv({}, 'linux', true).GIT_SSH_COMMAND).toBe(BATCH_SSH);
  });
  it('uses a failing script under the state folder on Windows', () => {
    expect(gitEnv({}, 'win32', false).GIT_ASKPASS).toBe(path.join(home, 'state', 'git-askpass-fail.cmd'));
  });
  it('points core.hooksPath at the empty folder under the state folder', () => {
    expect(emptyHooksDir()).toBe(path.join(home, 'state', 'git-no-hooks'));
    expect(gitConfigArgs('/h')).toEqual(['-c', 'core.hooksPath=/h', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'fetch.recurseSubmodules=false']);
  });
});

type Plan = { stdout?: string; stderr?: string; code?: number; hang?: boolean; error?: string };
function fakeSpawn(plans: Plan[]) {
  const calls: { cmd: string; args: string[]; opts: SpawnOptions }[] = [];
  const spawn: Spawn = (cmd, args, opts) => {
    const plan = plans[calls.length] ?? { code: 0 };
    calls.push({ cmd, args, opts });
    const c = new EventEmitter() as ChildProcess & { stdout: PassThrough; stderr: PassThrough };
    c.stdout = new PassThrough();
    c.stderr = new PassThrough();
    Object.defineProperty(c, 'pid', { value: 4242 + calls.length });
    c.kill = (() => true) as ChildProcess['kill'];
    setImmediate(() => {
      if (plan.error) {
        c.emit('error', Object.assign(new Error(plan.error), { code: plan.error }));
        return;
      }
      if (plan.hang) return;
      if (plan.stdout) c.stdout.write(plan.stdout);
      if (plan.stderr) c.stderr.write(plan.stderr);
      c.stdout.end();
      c.stderr.end();
      setImmediate(() => c.emit('close', plan.code ?? 0));
    });
    return c;
  };
  return { spawn, calls };
}

const opts = { cwd: '/repo', timeoutMs: 1000 };
const prepare = async () => '/state/git-no-hooks';
const PREFIX = ['-c', 'core.hooksPath=/state/git-no-hooks', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'fetch.recurseSubmodules=false'];

describe('makeRunGit', () => {
  it('spawns git without a shell, detached, stdin closed, with the fixed -c options', async () => {
    const f = fakeSpawn([{ stdout: 'out', stderr: 'err', code: 3 }]);
    const run = makeRunGit({ spawn: f.spawn, prepare, env: () => ({ PATH: '/bin' }), platform: 'linux' });
    expect(await run(['status'], opts)).toEqual({ code: 3, stdout: 'out', stderr: 'err' });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].cmd).toBe('git');
    expect(f.calls[0].args).toEqual([...PREFIX, 'status']);
    expect(f.calls[0].opts).toMatchObject({ cwd: '/repo', shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    expect(f.calls[0].opts.env).toMatchObject({ GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });
    expect(f.calls[0].opts.env?.GIT_SSH_COMMAND).toBeUndefined();
  });

  it('a network command uses batch-mode ssh when the person has no ssh command', async () => {
    const f = fakeSpawn([{ code: 1 }, { code: 0 }]);
    const run = makeRunGit({ spawn: f.spawn, prepare, env: () => ({}), platform: 'linux' });
    await run(['fetch', '--end-of-options', 'origin', 'refs/heads/main'], opts);
    expect(f.calls.map((c) => c.args)).toEqual([
      [...PREFIX, 'config', '--get', 'core.sshCommand'],
      [...PREFIX, 'fetch', '--end-of-options', 'origin', 'refs/heads/main'],
    ]);
    expect(f.calls[1].opts.env?.GIT_SSH_COMMAND).toBe(BATCH_SSH);
  });

  it("keeps the person's core.sshCommand or GIT_SSH", async () => {
    const f = fakeSpawn([{ code: 0, stdout: 'ssh -i ~/.ssh/work\n' }, { code: 0 }]);
    await makeRunGit({ spawn: f.spawn, prepare, env: () => ({}), platform: 'linux' })(['fetch', 'origin'], opts);
    expect(f.calls[1].opts.env?.GIT_SSH_COMMAND).toBeUndefined();
    const g = fakeSpawn([{ code: 0 }]);
    await makeRunGit({ spawn: g.spawn, prepare, env: () => ({ GIT_SSH: 'plink' }), platform: 'linux' })(['fetch', 'origin'], opts);
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0].opts.env).toMatchObject({ GIT_SSH: 'plink' });
    expect(g.calls[0].opts.env?.GIT_SSH_COMMAND).toBeUndefined();
  });

  it('caps the output', async () => {
    const f = fakeSpawn([{ stdout: 'x'.repeat(OUTPUT_CAP + 5000) }]);
    const r = await makeRunGit({ spawn: f.spawn, prepare, env: () => ({}) })(['log'], opts);
    expect('code' in r && r.stdout.length).toBe(OUTPUT_CAP);
  });

  it('git missing', async () => {
    const f = fakeSpawn([{ error: 'ENOENT' }]);
    expect(await makeRunGit({ spawn: f.spawn, prepare, env: () => ({}) })(['status'], opts)).toEqual({ error: 'missing' });
    const throwing: Spawn = () => {
      throw new Error('spawn failed');
    };
    expect(await makeRunGit({ spawn: throwing, prepare, env: () => ({}) })(['status'], opts)).toEqual({ error: 'missing' });
  });

  it('does not run git when the empty hooks folder cannot be made', async () => {
    const f = fakeSpawn([]);
    const r = await makeRunGit({ spawn: f.spawn, prepare: async () => Promise.reject(new Error('EACCES')), env: () => ({}) })(['status'], opts);
    expect(r).toEqual({ error: 'missing' });
    expect(f.calls).toHaveLength(0);
  });

  it('kills the process group on timeout', async () => {
    const f = fakeSpawn([{ hang: true }]);
    const killed: number[] = [];
    const r = await makeRunGit({ spawn: f.spawn, prepare, env: () => ({}), killGroup: (pid) => killed.push(pid) })(['status'], { cwd: '/repo', timeoutMs: 20 });
    expect(r).toEqual({ error: 'timeout' });
    expect(killed).toEqual([4243]);
  });

  it('uses taskkill /T /F on Windows', async () => {
    const f = fakeSpawn([{ hang: true }, { code: 0 }]);
    const r = await makeRunGit({ spawn: f.spawn, prepare, env: () => ({}), platform: 'win32' })(['status'], { cwd: '/repo', timeoutMs: 20 });
    expect(r).toEqual({ error: 'timeout' });
    expect(f.calls[1].cmd).toBe('taskkill');
    expect(f.calls[1].args).toEqual(['/pid', '4243', '/T', '/F']);
  });
});

const hasGit = spawnSync('git', ['--version']).status === 0;
const posix = process.platform !== 'win32';

describe.skipIf(!posix)('timeout with real processes', () => {
  it("kills git's children too (the whole process group)", async () => {
    let grandchild = 0;
    // Stands in for git: a shell that starts a long child (as git starts git-remote-https or ssh) and waits.
    const spawn: Spawn = (_cmd, _args, o) => {
      const c = realSpawn('sh', ['-c', 'sleep 60 & echo $!; wait'], o);
      c.stdout?.on('data', (d: Buffer) => {
        grandchild ||= Number(String(d).trim());
      });
      return c;
    };
    const r = await makeRunGit({ spawn, prepare, env: () => process.env })(['status'], { cwd: os.tmpdir(), timeoutMs: 500 });
    expect(r).toEqual({ error: 'timeout' });
    expect(grandchild).toBeGreaterThan(0);
    const deadline = Date.now() + 5000;
    let alive = true;
    while (alive && Date.now() < deadline) {
      try {
        process.kill(grandchild, 0);
        await new Promise((res) => setTimeout(res, 50));
      } catch {
        alive = false;
      }
    }
    expect(alive).toBe(false);
  });
});

describe.skipIf(!hasGit)('runGit with real git', () => {
  it('runs git and creates the empty hooks folder under the state folder', async () => {
    const r = await runGit(['--version'], { cwd: home, timeoutMs: 10_000 });
    expect('code' in r && r.code).toBe(0);
    expect('code' in r && r.stdout).toMatch(/^git version /);
    expect(fs.readdirSync(path.join(home, 'state', 'git-no-hooks'))).toEqual([]);
  });

  it('a missing cwd does not throw', async () => {
    const r = await runGit(['status'], { cwd: path.join(home, 'nope'), timeoutMs: 10_000 });
    expect('error' in r || r.code !== 0).toBe(true);
  });
});
