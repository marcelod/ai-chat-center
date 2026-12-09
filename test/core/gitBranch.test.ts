import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { projectOf, readGitBranch, readProjectRoot } from '../../src/core/gitBranch.js';
import { tmpDir } from '../helpers/tmp.js';

const HASH = 'abcdef0123456789abcdef0123456789abcdef01';

describe('readGitBranch', () => {
  it('reads the branch of the repo root', async () => {
    const d = tmpDir('acc-');
    fs.mkdirSync(path.join(d, '.git'));
    fs.writeFileSync(path.join(d, '.git', 'HEAD'), 'ref: refs/heads/feat/x\n');
    expect(await readGitBranch(d)).toBe('feat/x');
  });
  it('walks up from a subdirectory', async () => {
    const d = tmpDir('acc-');
    fs.mkdirSync(path.join(d, '.git'));
    fs.writeFileSync(path.join(d, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    fs.mkdirSync(path.join(d, 'a', 'b'), { recursive: true });
    expect(await readGitBranch(path.join(d, 'a', 'b'))).toBe('main');
  });
  it('follows gitdir: of a worktree (relative and absolute)', async () => {
    const d = tmpDir('acc-');
    const real = path.join(d, 'main', '.git', 'worktrees', 'w');
    fs.mkdirSync(real, { recursive: true });
    fs.writeFileSync(path.join(real, 'HEAD'), 'ref: refs/heads/wt\n');
    fs.mkdirSync(path.join(d, 'w1'));
    fs.writeFileSync(path.join(d, 'w1', '.git'), `gitdir: ${real}\n`);
    expect(await readGitBranch(path.join(d, 'w1'))).toBe('wt');
    fs.mkdirSync(path.join(d, 'w2'));
    fs.writeFileSync(path.join(d, 'w2', '.git'), 'gitdir: ../main/.git/worktrees/w\n');
    expect(await readGitBranch(path.join(d, 'w2'))).toBe('wt');
  });
  it('detached HEAD gives the first 7 chars', async () => {
    const d = tmpDir('acc-');
    fs.mkdirSync(path.join(d, '.git'));
    fs.writeFileSync(path.join(d, '.git', 'HEAD'), HASH + '\n');
    expect(await readGitBranch(d)).toBe('abcdef0');
  });
  it('no git, unreadable or garbage .git: null, no throw', async () => {
    const d = tmpDir('acc-');
    expect(await readGitBranch(d)).toBeNull();
    fs.mkdirSync(path.join(d, 'r', '.git'), { recursive: true }); // dir without HEAD
    expect(await readGitBranch(path.join(d, 'r'))).toBeNull();
    fs.mkdirSync(path.join(d, 'g'));
    fs.writeFileSync(path.join(d, 'g', '.git'), 'nonsense');
    expect(await readGitBranch(path.join(d, 'g'))).toBeNull();
    fs.mkdirSync(path.join(d, 'h', '.git'), { recursive: true });
    fs.writeFileSync(path.join(d, 'h', '.git', 'HEAD'), 'garbage');
    expect(await readGitBranch(path.join(d, 'h'))).toBeNull();
    expect(await readGitBranch('')).toBeNull();
    expect(await readGitBranch('/does/not/exist')).toBeNull();
  });
});

describe('readProjectRoot (group by project)', () => {
  /** A main checkout at `d/<name>` with a `.git` folder. */
  const repo = (d: string, name: string) => {
    const r = path.join(d, name);
    fs.mkdirSync(path.join(r, '.git'), { recursive: true });
    fs.writeFileSync(path.join(r, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    return r;
  };
  /** A linked worktree at `wt` of the repo `r`, as `git worktree add` writes it (gitdir absolute or relative). */
  const worktree = (r: string, wt: string, name: string, relative = false) => {
    const gitDir = path.join(r, '.git', 'worktrees', name);
    fs.mkdirSync(gitDir, { recursive: true });
    fs.writeFileSync(path.join(gitDir, 'HEAD'), `ref: refs/heads/${name}\n`);
    fs.mkdirSync(wt, { recursive: true });
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${relative ? path.relative(wt, gitDir) : gitDir}\n`);
  };

  it('a normal repository is its own project', async () => {
    const r = repo(tmpDir('acc-'), 'meetaone-v4');
    expect(await readProjectRoot(r)).toEqual({ root: r });
    expect(await readProjectRoot(r + path.sep)).toEqual({ root: r });
  });
  it('a subfolder that is not a worktree joins the project', async () => {
    const r = repo(tmpDir('acc-'), 'meetaone-v4');
    fs.mkdirSync(path.join(r, 'backend', 'app'), { recursive: true });
    expect(await readProjectRoot(path.join(r, 'backend'))).toEqual({ root: r });
    expect(await readProjectRoot(path.join(r, 'backend', 'app'))).toEqual({ root: r });
  });
  it('a worktree inside the project (.claude/worktrees/x) joins it', async () => {
    const r = repo(tmpDir('acc-'), 'sky-trigger-nice');
    const wt = path.join(r, '.claude', 'worktrees', 'docs-reprocesso-0812');
    worktree(r, wt, 'docs-reprocesso-0812');
    expect(await readProjectRoot(wt)).toEqual({ root: r, worktree: wt });
    fs.mkdirSync(path.join(wt, 'src'));
    expect(await readProjectRoot(path.join(wt, 'src'))).toEqual({ root: r, worktree: wt });
  });
  it('a worktree in a sibling folder joins the project', async () => {
    const d = tmpDir('acc-');
    const r = repo(d, 'meetaone-v4');
    const wt = path.join(d, 'meetaone-v4-investigacao-recebidas');
    worktree(r, wt, 'meetaone-v4-investigacao-recebidas');
    expect(await readProjectRoot(wt)).toEqual({ root: r, worktree: wt });
  });
  it('a relative gitdir resolves against the folder holding the .git file', async () => {
    const d = tmpDir('acc-');
    const r = repo(d, 'p');
    const wt = path.join(d, 'elsewhere', 'p-feat');
    worktree(r, wt, 'feat', true);
    fs.mkdirSync(path.join(wt, 'deep'));
    expect(await readProjectRoot(path.join(wt, 'deep'))).toEqual({ root: r, worktree: wt });
  });
  it('a folder without git is no project; a removed folder walks up', async () => {
    const d = tmpDir('acc-');
    expect(await readProjectRoot(d)).toBeNull();
    expect(await readProjectRoot('')).toBeNull();
    expect(await readProjectRoot('relative/path')).toBeNull();
    const r = repo(d, 'p');
    expect(await readProjectRoot(path.join(r, 'gone', 'away'))).toEqual({ root: r });
  });
  it('a submodule stays its own project, not the one above it', async () => {
    const r = repo(tmpDir('acc-'), 'super');
    fs.mkdirSync(path.join(r, '.git', 'modules', 'lib'), { recursive: true });
    const sub = path.join(r, 'vendor', 'lib');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, '.git'), 'gitdir: ../../.git/modules/lib\n');
    expect(await readProjectRoot(sub)).toEqual({ root: sub });
    // a submodule named "worktrees/x" is not a linked worktree either
    const odd = path.join(r, 'odd');
    fs.mkdirSync(odd);
    fs.writeFileSync(path.join(odd, '.git'), 'gitdir: ../.git/modules/worktrees/x\n');
    expect(await readProjectRoot(odd)).toEqual({ root: odd });
  });
  it('a garbage .git file gives no project', async () => {
    const d = tmpDir('acc-');
    fs.writeFileSync(path.join(d, '.git'), 'nonsense');
    expect(await readProjectRoot(d)).toBeNull();
  });
});

describe('projectOf on Windows paths', () => {
  const w = path.win32;
  it('a linked worktree with a forward-slash gitdir and another drive-letter case gives the main checkout', () => {
    const top = 'C:\\src\\proj-wt';
    expect(projectOf({ top, gitDir: w.resolve(top, 'c:/src/proj/.git/worktrees/proj-wt'), linked: true }, w)).toEqual({ root: 'C:\\src\\proj', worktree: top });
    expect(projectOf({ top: 'c:\\src\\proj\\', gitDir: 'c:\\src\\proj\\.git', linked: false }, w)).toEqual({ root: 'C:\\src\\proj' });
  });
  it('a relative gitdir inside the project, and a submodule', () => {
    const top = 'D:\\p\\.claude\\worktrees\\x';
    expect(projectOf({ top, gitDir: w.resolve(top, '../../../.git/worktrees/x'), linked: true }, w)).toEqual({ root: 'D:\\p', worktree: top });
    expect(projectOf({ top: 'D:\\p\\lib', gitDir: 'D:\\p\\.git\\modules\\lib', linked: true }, w)).toEqual({ root: 'D:\\p\\lib' });
  });
});
