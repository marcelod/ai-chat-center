import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkFolder, updateFolder } from '../../src/hub/updateCheck/folder.js';

// Folder check and update with real git on throwaway repositories: a bare "remote", a "dev" clone that publishes
// versions, and an "inst" clone that plays the plugin folder, all under a temp folder, over file:// URLs (no network).
// The author's git config is ignored (empty global config, no system config) so signing or URL rewrites can't apply.

const hasGit = spawnSync('git', ['--version']).status === 0;

let tmp: string;
const saved: Record<string, string | undefined> = {};
const ISOLATE: Record<string, string> = {};

/** Setup git, only ever inside the temp folder. */
function git(cwd: string, ...args: string[]): string {
  const rel = path.relative(tmp, cwd);
  if (!tmp || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`refusing to run git outside the temp folder: ${cwd}`);
  const env: NodeJS.ProcessEnv = { ...process.env, ...ISOLATE };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR']) delete env[k];
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function writeVersion(repo: string, version: string) {
  fs.writeFileSync(path.join(repo, 'plugin', '.claude-plugin', 'plugin.json'), `${JSON.stringify({ name: 'ai-chat-center', version }, null, 2)}\n`);
}

let n = 0;
/** remote.git at 0.9.16, inst cloned from it, then dev publishes `next` (0.9.17 adds plugin/new.txt; null: a docs commit). */
function fixture(next: string | null = '0.9.17') {
  const dir = path.join(tmp, `case-${++n}`);
  const remote = path.join(dir, 'remote.git');
  const dev = path.join(dir, 'dev');
  const inst = path.join(dir, 'inst');
  fs.mkdirSync(path.join(dev, 'plugin', '.claude-plugin'), { recursive: true });
  git(dir, 'init', '-q', '--bare', '-b', 'main', remote);
  git(dev, 'init', '-q', '-b', 'main');
  writeVersion(dev, '0.9.16');
  fs.writeFileSync(path.join(dev, 'README.md'), 'readme\n');
  git(dev, 'add', '-A');
  git(dev, 'commit', '-q', '-m', 'v0.9.16');
  git(dev, 'remote', 'add', 'origin', `file://${remote}`);
  git(dev, 'push', '-q', 'origin', 'main');
  git(dir, 'clone', '-q', `file://${remote}`, inst);
  if (next) {
    writeVersion(dev, next);
    fs.writeFileSync(path.join(dev, 'plugin', 'new.txt'), 'from upstream\n');
  } else {
    fs.writeFileSync(path.join(dev, 'README.md'), 'readme, edited\n');
  }
  git(dev, 'add', '-A');
  git(dev, 'commit', '-q', '-m', next ? `v${next}` : 'docs');
  git(dev, 'push', '-q', 'origin', 'main');
  const before = git(inst, 'rev-parse', 'HEAD');
  return { dir, inst, root: path.join(inst, 'plugin'), before, published: git(dev, 'rev-parse', 'HEAD') };
}

const tracking = (inst: string) => git(inst, 'rev-parse', 'refs/remotes/origin/main');
const head = (inst: string) => git(inst, 'rev-parse', 'HEAD');
const localVersion = (inst: string) => (JSON.parse(fs.readFileSync(path.join(inst, 'plugin', '.claude-plugin', 'plugin.json'), 'utf8')) as { version: string }).version;

describe.skipIf(!hasGit)('folder check and update with real git', () => {
  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acc-folder-git-')));
    const emptyConfig = path.join(tmp, 'gitconfig');
    fs.writeFileSync(emptyConfig, '');
    Object.assign(ISOLATE, {
      GIT_CONFIG_GLOBAL: emptyConfig,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
      AI_CHAT_CENTER_HOME: path.join(tmp, 'state'),
    });
    // The runner reads process.env at each call: isolate it the same way.
    for (const [k, v] of Object.entries(ISOLATE)) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });
  afterAll(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('the check fetches the tracked branch and reads the new version without touching the checkout', async () => {
    const f = fixture();
    expect(tracking(f.inst)).toBe(f.before);
    expect(await checkFolder({ kind: 'folder', root: f.root })).toEqual({ ok: true, latest: '0.9.17' });
    expect(tracking(f.inst)).toBe(f.published);
    expect(head(f.inst)).toBe(f.before);
    expect(localVersion(f.inst)).toBe('0.9.16');
    expect(fs.existsSync(path.join(f.root, 'new.txt'))).toBe(false);
    expect(fs.existsSync(path.join(f.inst, '.git', 'FETCH_HEAD'))).toBe(false);
  });

  it('a remote that cannot be reached: fetch-failed, no prompt', async () => {
    const f = fixture();
    git(f.inst, 'remote', 'set-url', 'origin', `file://${path.join(f.dir, 'gone.git')}`);
    const r = await checkFolder({ kind: 'folder', root: f.root });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.startsWith('fetch-failed:')).toBe(true);
  });

  it('updates with a fast-forward to the published commit, without running hooks', async () => {
    const f = fixture();
    const marker = path.join(f.dir, 'hook-ran');
    const hook = path.join(f.inst, '.git', 'hooks', 'post-merge');
    fs.writeFileSync(hook, `#!/bin/sh\ntouch '${marker}'\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(f.inst, 'notes.txt'), 'untracked, not in the update\n');
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'updated', from: '0.9.16', to: '0.9.17' });
    expect(head(f.inst)).toBe(f.published);
    expect(localVersion(f.inst)).toBe('0.9.17');
    expect(fs.readFileSync(path.join(f.inst, 'notes.txt'), 'utf8')).toBe('untracked, not in the update\n');
    expect(fs.existsSync(marker)).toBe(false);
    expect(git(f.inst, 'status', '--porcelain')).toBe('?? notes.txt');
  });

  it('an untracked file the update would overwrite: refused, nothing changed', async () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.root, 'new.txt'), 'mine\n');
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'refused' });
    expect(head(f.inst)).toBe(f.before);
    expect(fs.readFileSync(path.join(f.root, 'new.txt'), 'utf8')).toBe('mine\n');
    expect(localVersion(f.inst)).toBe('0.9.16');
  });

  it('a plugin folder outside any git repository: not-a-repo', async () => {
    const plain = path.join(tmp, `plain-${++n}`, 'plugin');
    fs.mkdirSync(path.join(plain, '.claude-plugin'), { recursive: true });
    fs.writeFileSync(path.join(plain, '.claude-plugin', 'plugin.json'), '{"version":"0.9.16"}\n');
    // git looks upward for a repository: never above the temp folder, even if it sat inside a real checkout.
    const ceiling = process.env.GIT_CEILING_DIRECTORIES;
    process.env.GIT_CEILING_DIRECTORIES = tmp;
    try {
      expect(await updateFolder({ kind: 'folder', root: plain })).toEqual({ outcome: 'blocked', reason: 'not-a-repo' });
      expect(await checkFolder({ kind: 'folder', root: plain })).toEqual({ ok: false, error: 'not-a-repo' });
    } finally {
      if (ceiling === undefined) delete process.env.GIT_CEILING_DIRECTORIES;
      else process.env.GIT_CEILING_DIRECTORIES = ceiling;
    }
  });

  it('tracked changes: dirty, before any fetch', async () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.inst, 'README.md'), 'local edit\n');
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'dirty' });
    expect(head(f.inst)).toBe(f.before);
    expect(tracking(f.inst)).toBe(f.before);
    expect(fs.readFileSync(path.join(f.inst, 'README.md'), 'utf8')).toBe('local edit\n');
  });

  it('a staged change is dirty too', async () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.inst, 'staged.txt'), 'x\n');
    git(f.inst, 'add', 'staged.txt');
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'dirty' });
  });

  it('a local commit: diverged, nothing changed', async () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.inst, 'local.txt'), 'x\n');
    git(f.inst, 'add', 'local.txt');
    git(f.inst, 'commit', '-q', '-m', 'local');
    const local = head(f.inst);
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'diverged' });
    expect(head(f.inst)).toBe(local);
  });

  it('commits without a version change: the check reads the same version and the update leaves the checkout', async () => {
    const f = fixture(null);
    expect(await checkFolder({ kind: 'folder', root: f.root })).toEqual({ ok: true, latest: '0.9.16' });
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'up-to-date' });
    expect(head(f.inst)).toBe(f.before);
  });

  it('a detached HEAD and a branch without upstream are blocked', async () => {
    const f = fixture();
    git(f.inst, 'checkout', '-q', '--detach');
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'detached' });
    expect(await checkFolder({ kind: 'folder', root: f.root })).toEqual({ ok: false, error: 'detached' });
    git(f.inst, 'checkout', '-q', '-b', 'solo');
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'no-upstream' });
  });

  it('a merge in progress is blocked', async () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.inst, '.git', 'MERGE_HEAD'), `${f.before}\n`);
    expect(await updateFolder({ kind: 'folder', root: f.root })).toEqual({ outcome: 'blocked', reason: 'in-progress' });
    expect(tracking(f.inst)).toBe(f.before);
  });
});
