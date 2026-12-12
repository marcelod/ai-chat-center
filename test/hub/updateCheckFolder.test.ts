import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GitRun, RunGit } from '../../src/hub/updateCheck/git.js';
import { CHECK_FETCH_TIMEOUT_MS, MERGE_TIMEOUT_MS, UPDATE_FETCH_TIMEOUT_MS, checkFolder, fetchReason, updateFolder } from '../../src/hub/updateCheck/folder.js';

// Folder check and update with an injected git: every command is scripted in order, and a test fails on any
// command it did not script (so "nothing ran after the stopping step" is checked by the exact list of calls).

const SHA = 'a'.repeat(40);
let tmp: string;
let top: string;
let root: string;
let gitDir: string;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acc-folder-')));
  top = path.join(tmp, 'repo');
  root = path.join(top, 'plugin');
  gitDir = path.join(top, '.git');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(gitDir, { recursive: true });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

type Result = GitRun | { error: 'timeout' | 'missing' };
type Step = [args: string[], result: Result];
const ok = (stdout = ''): GitRun => ({ code: 0, stdout, stderr: '' });
const fail = (code: number, stderr = ''): GitRun => ({ code, stdout: '', stderr });
const pj = (version: string) => JSON.stringify({ name: 'ai-chat-center', version });

function fakeGit(steps: Step[]) {
  const calls: { args: string[]; cwd: string; timeoutMs: number }[] = [];
  const unexpected: string[][] = [];
  const run: RunGit = async (args, opts) => {
    const i = calls.length;
    calls.push({ args, ...opts });
    const step = steps[i];
    if (!step || JSON.stringify(step[0]) !== JSON.stringify(args)) {
      unexpected.push(args);
      return fail(99, 'unscripted');
    }
    return step[1];
  };
  return { run, calls, unexpected, argv: () => calls.map((c) => c.args) };
}

const LOCATE: Step[] = [
  [['rev-parse', '--show-toplevel'], ok('')],
  [['symbolic-ref', '-q', '--short', 'HEAD'], ok('main\n')],
  [['config', '--get', 'branch.main.remote'], ok('origin\n')],
  [['config', '--get', 'branch.main.merge'], ok('refs/heads/main\n')],
];
const locate = (): Step[] => {
  const s = LOCATE.map(([a, r]) => [a, r] as Step);
  s[0] = [s[0][0], ok(`${top}\n`)];
  return s;
};
const FETCH = ['fetch', '--no-tags', '--no-write-fetch-head', '--quiet', '--end-of-options', 'origin', 'refs/heads/main'];
const UPSTREAM: Step = [['rev-parse', '--verify', '-q', '@{upstream}^{commit}'], ok(`${SHA}\n`)];
const showAt = (rev: string, result: Result): Step => [['show', '--end-of-options', `${rev}:plugin/.claude-plugin/plugin.json`], result];
const GITDIR = (): Step => [['rev-parse', '--absolute-git-dir'], ok(`${gitDir}\n`)];
const STATUS = ['--no-optional-locks', 'status', '--porcelain=v2', '--untracked-files=no'];
const COUNT = ['rev-list', '--left-right', '--count', '--end-of-options', `HEAD...${SHA}`];
const MERGE = ['merge', '--ff-only', '--quiet', '--end-of-options', SHA];

describe('fetchReason', () => {
  it('classifies git messages', () => {
    expect(fetchReason("fatal: could not read Username for 'https://github.com': terminal prompts disabled")).toBe('auth');
    expect(fetchReason('git@github.com: Permission denied (publickey).')).toBe('auth');
    expect(fetchReason('fatal: unable to access: Could not resolve host: github.com')).toBe('dns');
    expect(fetchReason('fatal: unable to access: Failed to connect to 127.0.0.1 port 9: Connection refused')).toBe('connect');
    expect(fetchReason('remote: Repository not found.\nfatal: repository not found')).toBe('not-found');
    expect(fetchReason('something else')).toBe('other');
  });
});

describe('checkFolder', () => {
  it('returns the version upstream (newer or the same: the caller compares)', async () => {
    for (const v of ['0.9.17', '0.9.16']) {
      const g = fakeGit([...locate(), [FETCH, ok()], UPSTREAM, showAt(SHA, ok(pj(v)))]);
      expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: true, latest: v });
      expect(g.unexpected).toEqual([]);
      expect(g.calls.every((c) => c.cwd === root)).toBe(true);
      expect(g.calls.find((c) => c.args[0] === 'fetch')?.timeoutMs).toBe(CHECK_FETCH_TIMEOUT_MS);
    }
  });

  it('fetches the branch the local branch tracks, not the local name', async () => {
    const steps = locate();
    steps[1] = [steps[1][0], ok('work\n')];
    steps[2] = [['config', '--get', 'branch.work.remote'], ok('up/stream\n')];
    steps[3] = [['config', '--get', 'branch.work.merge'], ok('refs/heads/release\n')];
    const g = fakeGit([...steps, [['fetch', '--no-tags', '--no-write-fetch-head', '--quiet', '--end-of-options', 'up/stream', 'refs/heads/release'], ok()], UPSTREAM, showAt(SHA, ok(pj('1.0.0')))]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: true, latest: '1.0.0' });
    expect(g.unexpected).toEqual([]);
  });

  it('reads plugin.json at the repository root when the plugin folder is the repository', async () => {
    const steps = locate();
    steps[0] = [steps[0][0], ok(`${root}\n`)];
    const g = fakeGit([...steps, [FETCH, ok()], UPSTREAM, [['show', '--end-of-options', `${SHA}:.claude-plugin/plugin.json`], ok(pj('2.0.0'))]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: true, latest: '2.0.0' });
    expect(g.unexpected).toEqual([]);
  });

  it('no network: fetch-failed with a short reason and nothing after the fetch', async () => {
    const notes: string[] = [];
    const g = fakeGit([...locate(), [FETCH, fail(128, 'fatal: unable to access \'https://user:s3cret@example.com/r.git/\': Could not resolve host: example.com')]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run, note: (l) => notes.push(l) })).toEqual({ ok: false, error: 'fetch-failed:dns' });
    expect(g.unexpected).toEqual([]);
    expect(g.calls.length).toBe(5);
    expect(notes.join('\n')).not.toContain('s3cret');
    expect(notes.join('\n')).not.toContain('user:');
  });

  it('a remote that asks for a password: fetch-failed:auth', async () => {
    const g = fakeGit([...locate(), [FETCH, fail(128, "fatal: could not read Username for 'https://github.com': terminal prompts disabled")]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: false, error: 'fetch-failed:auth' });
  });

  it('a fetch that times out: fetch-failed:timeout', async () => {
    const g = fakeGit([...locate(), [FETCH, { error: 'timeout' }]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: false, error: 'fetch-failed:timeout' });
    expect(g.calls.length).toBe(5);
  });

  it('git missing', async () => {
    const g = fakeGit([[['rev-parse', '--show-toplevel'], { error: 'missing' }]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: false, error: 'git-missing' });
  });

  it('detached HEAD and no upstream stop before the fetch', async () => {
    const det = fakeGit([locate()[0], [['symbolic-ref', '-q', '--short', 'HEAD'], fail(1)]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: det.run })).toEqual({ ok: false, error: 'detached' });
    expect(det.calls.length).toBe(2);
    const noUp = fakeGit([...locate().slice(0, 2), [['config', '--get', 'branch.main.remote'], fail(1)], [['config', '--get', 'branch.main.merge'], fail(1)]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: noUp.run })).toEqual({ ok: false, error: 'no-upstream' });
    expect(noUp.unexpected).toEqual([]);
    const dot = locate();
    dot[2] = [dot[2][0], ok('.\n')];
    const local = fakeGit(dot);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: local.run })).toEqual({ ok: false, error: 'no-upstream' });
    expect(local.calls.length).toBe(4);
  });

  it('rejects remote and branch names it cannot pass safely', async () => {
    for (const [remote, merge] of [
      ['--upload-pack=x', 'refs/heads/main'],
      ['origin', 'refs/heads/a..b'],
      ['origin', 'refs/tags/v1'],
      ['ori gin', 'refs/heads/main'],
    ]) {
      const s = locate();
      s[2] = [s[2][0], ok(remote)];
      s[3] = [s[3][0], ok(merge)];
      const g = fakeGit(s);
      expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: false, error: 'no-upstream' });
      expect(g.calls.length).toBe(4);
    }
  });

  it('a malformed or missing plugin.json upstream: no-version', async () => {
    for (const r of [ok('{not json'), ok(pj('0.9')), ok(pj('1.0.0-beta')), fail(128, 'fatal: path does not exist')]) {
      const g = fakeGit([...locate(), [FETCH, ok()], UPSTREAM, showAt(SHA, r)]);
      expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: false, error: 'no-version' });
    }
  });

  it('a plugin folder that does not exist or is not in a repository: not-a-repo', async () => {
    const none = fakeGit([]);
    expect(await checkFolder({ kind: 'folder', root: path.join(tmp, 'missing') }, { runGit: none.run })).toEqual({ ok: false, error: 'not-a-repo' });
    expect(none.calls).toEqual([]);
    const g = fakeGit([[['rev-parse', '--show-toplevel'], fail(128, 'fatal: not a git repository')]]);
    expect(await checkFolder({ kind: 'folder', root }, { runGit: g.run })).toEqual({ ok: false, error: 'not-a-repo' });
  });
});

describe('updateFolder', () => {
  const install = () => ({ kind: 'folder' as const, root });
  const upTo = (extra: Step[]): Step[] => [...locate(), GITDIR(), [STATUS, ok()], [FETCH, ok()], UPSTREAM, ...extra];

  it('fast-forwards to the commit read after the fetch', async () => {
    const g = fakeGit(upTo([[COUNT, ok('0\t5\n')], showAt(SHA, ok(pj('0.9.17'))), showAt('HEAD', ok(pj('0.9.16'))), [MERGE, ok()]]));
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'updated', from: '0.9.16', to: '0.9.17' });
    expect(g.unexpected).toEqual([]);
    expect(g.calls.length).toBe(12);
    expect(g.argv().at(-1)).toEqual(MERGE);
    expect(g.calls.find((c) => c.args[0] === 'fetch')?.timeoutMs).toBe(UPDATE_FETCH_TIMEOUT_MS);
  });

  it('detached and no upstream stop at step 1', async () => {
    const det = fakeGit([locate()[0], [['symbolic-ref', '-q', '--short', 'HEAD'], fail(1)]]);
    expect(await updateFolder(install(), { runGit: det.run })).toEqual({ outcome: 'blocked', reason: 'detached' });
    expect(det.calls.length).toBe(2);
    const s = locate();
    s[3] = [s[3][0], fail(1)];
    const noUp = fakeGit(s);
    expect(await updateFolder(install(), { runGit: noUp.run })).toEqual({ outcome: 'blocked', reason: 'no-upstream' });
    expect(noUp.calls.length).toBe(4);
  });

  it('an operation in progress stops at step 2', async () => {
    for (const name of ['MERGE_HEAD', 'rebase-merge', 'BISECT_LOG']) {
      const p = path.join(gitDir, name);
      if (name === 'rebase-merge') fs.mkdirSync(p);
      else fs.writeFileSync(p, '');
      try {
        const g = fakeGit([...locate(), GITDIR()]);
        expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'in-progress' });
        expect(g.calls.length).toBe(5);
        expect(g.unexpected).toEqual([]);
      } finally {
        fs.rmSync(p, { recursive: true, force: true });
      }
    }
  });

  it('tracked changes stop at step 3, before any fetch', async () => {
    const g = fakeGit([...locate(), GITDIR(), [STATUS, ok('1 .M N... 100644 100644 100644 abc abc plugin/x.ts\n')]]);
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'dirty' });
    expect(g.calls.length).toBe(6);
    expect(g.argv().some((a) => a[0] === 'fetch')).toBe(false);
  });

  it('a failed fetch stops at step 4', async () => {
    for (const r of [fail(128, 'fatal: could not read Username: terminal prompts disabled'), { error: 'timeout' as const }]) {
      const g = fakeGit([...locate(), GITDIR(), [STATUS, ok()], [FETCH, r]]);
      expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'fetch-failed' });
      expect(g.calls.length).toBe(7);
    }
  });

  it('local commits: diverged, no merge', async () => {
    const g = fakeGit(upTo([[COUNT, ok('1\t5\n')]]));
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'diverged' });
    expect(g.calls.length).toBe(9);
    expect(g.unexpected).toEqual([]);
  });

  it('nothing behind: up-to-date', async () => {
    const g = fakeGit(upTo([[COUNT, ok('0\t0\n')]]));
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'up-to-date' });
    expect(g.calls.length).toBe(9);
  });

  it('commits without a version change, or an older or unreadable version upstream: up-to-date, no merge', async () => {
    for (const remote of [ok(pj('0.9.16')), ok(pj('0.9.15')), ok('{'), fail(128)]) {
      const g = fakeGit(upTo([[COUNT, ok('0\t3\n')], showAt(SHA, remote), showAt('HEAD', ok(pj('0.9.16')))]));
      const r = await updateFolder(install(), { runGit: g.run });
      expect(r).toEqual({ outcome: 'blocked', reason: 'up-to-date' });
      expect(g.argv().some((a) => a[0] === 'merge')).toBe(false);
    }
  });

  it('git refuses the merge: refused', async () => {
    const notes: string[] = [];
    const g = fakeGit(upTo([
      [COUNT, ok('0\t5\n')],
      showAt(SHA, ok(pj('0.9.17'))),
      showAt('HEAD', ok(pj('0.9.16'))),
      [MERGE, fail(1, 'error: The following untracked working tree files would be overwritten by merge:\n\tplugin/new.txt')],
    ]));
    expect(await updateFolder(install(), { runGit: g.run, note: (l) => notes.push(l) })).toEqual({ outcome: 'blocked', reason: 'refused' });
    expect(g.unexpected).toEqual([]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('untracked working tree files');
  });

  it('git missing: git-missing, nothing run after', async () => {
    const g = fakeGit([[['rev-parse', '--show-toplevel'], { error: 'missing' }]]);
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'git-missing' });
    expect(g.calls.length).toBe(1);
  });

  it('not a repository (or a folder that is gone): not-a-repo', async () => {
    const g = fakeGit([[['rev-parse', '--show-toplevel'], fail(128, 'fatal: not a git repository (or any of the parent directories): .git')]]);
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'not-a-repo' });
    const none = fakeGit([]);
    expect(await updateFolder({ kind: 'folder', root: path.join(tmp, 'missing') }, { runGit: none.run })).toEqual({ outcome: 'blocked', reason: 'not-a-repo' });
    expect(none.calls.length).toBe(0);
  });

  it('a local command that times out before the merge: timeout, no merge', async () => {
    const g = fakeGit([...locate(), GITDIR(), [STATUS, { error: 'timeout' }]]);
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'timeout' });
    expect(g.argv().some((a) => a[0] === 'fetch' || a[0] === 'merge')).toBe(false);
  });

  it('the local plugin version is unreadable: no-version, no merge', async () => {
    const g = fakeGit(upTo([[COUNT, ok('0\t5\n')], showAt(SHA, ok(pj('0.9.17'))), showAt('HEAD', ok('{'))]));
    expect(await updateFolder(install(), { runGit: g.run })).toEqual({ outcome: 'blocked', reason: 'no-version' });
    expect(g.argv().some((a) => a[0] === 'merge')).toBe(false);
  });

  it('a failed status or rev-list: git-failed, no merge', async () => {
    const st = fakeGit([...locate(), GITDIR(), [STATUS, fail(128, 'fatal: index file corrupt')]]);
    expect(await updateFolder(install(), { runGit: st.run })).toEqual({ outcome: 'blocked', reason: 'git-failed' });
    const rl = fakeGit(upTo([[COUNT, fail(128, 'fatal: bad revision')]]));
    expect(await updateFolder(install(), { runGit: rl.run })).toEqual({ outcome: 'blocked', reason: 'git-failed' });
    expect(rl.argv().some((a) => a[0] === 'merge')).toBe(false);
  });

  it('a merge killed at its time limit: merge-timeout (never "nothing was changed"), with a note', async () => {
    const notes: string[] = [];
    const g = fakeGit(upTo([[COUNT, ok('0\t5\n')], showAt(SHA, ok(pj('0.9.17'))), showAt('HEAD', ok(pj('0.9.16'))), [MERGE, { error: 'timeout' }]]));
    expect(await updateFolder(install(), { runGit: g.run, note: (l) => notes.push(l) })).toEqual({ outcome: 'blocked', reason: 'merge-timeout' });
    expect(g.calls.find((c) => c.args[0] === 'merge')?.timeoutMs).toBe(MERGE_TIMEOUT_MS);
    expect(notes).toEqual(['folder update: merge-timeout (git merge: timeout)']);
  });

  it('a note never breaks the update', async () => {
    const g = fakeGit([locate()[0], [['symbolic-ref', '-q', '--short', 'HEAD'], fail(1)]]);
    const note = () => {
      throw new Error('log down');
    };
    expect(await updateFolder(install(), { runGit: g.run, note })).toEqual({ outcome: 'blocked', reason: 'detached' });
  });
});
