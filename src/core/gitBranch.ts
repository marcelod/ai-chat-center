import fs from 'node:fs/promises';
import path from 'node:path';
import { plainReader, type StateReader } from './fsAtomic.js';

const HASH_RE = /^[0-9a-f]{40,64}$/i;

function parseHead(head: string): string | null {
  const text = head.trim();
  const ref = /^ref:\s*(\S+)$/.exec(text)?.[1];
  if (ref) return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) || null : ref;
  return HASH_RE.test(text) ? text.slice(0, 7) : null;
}

/** Where the walk up from a folder found `.git`: the folder holding it and the git directory it names. */
export type GitDotFound = { top: string; gitDir: string; linked: boolean };

/**
 * Walks up from `cwd` to the first `.git` (files only, no `git` process). A `.git` folder is the git directory;
 * a `.git` file (`gitdir: <dir>`: a linked worktree or a submodule) names it, relative to the folder holding the
 * file. A folder that no longer exists is walked through. Null when there is none or on any failure.
 */
export async function findDotGit(cwd: string, read: StateReader = plainReader): Promise<GitDotFound | null> {
  try {
    if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return null;
    let dir = path.resolve(cwd);
    for (;;) {
      const dotGit = path.join(dir, '.git');
      let st;
      try {
        st = await fs.stat(dotGit);
      } catch {
        st = null;
      }
      if (st) {
        if (!st.isFile()) return { top: dir, gitDir: dotGit, linked: false };
        const target = /^gitdir:\s*(.+?)\s*$/m.exec((await read.text(dotGit)) ?? '')?.[1];
        if (!target) return null;
        return { top: dir, gitDir: path.resolve(dir, target), linked: true };
      }
      const parent = path.dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  } catch {
    return null;
  }
}

/**
 * The HEAD file of the git repository holding `cwd`, read from files only (no `git` process): walks up to the
 * first `.git`, follows `gitdir:` for worktrees. Null when there is none or on any failure.
 */
export async function gitHeadFile(cwd: string, read: StateReader = plainReader): Promise<string | null> {
  const found = await findDotGit(cwd, read);
  return found === null ? null : path.join(found.gitDir, 'HEAD');
}

/** The project a folder belongs to (group by project): the main checkout, and the linked worktree the folder sits in. */
export type ProjectRoot = {
  /** The main checkout of the repository (for a linked worktree, the folder holding its `<repo>/.git`). */
  root: string;
  /** The top folder of the linked worktree the folder sits in; absent in the main checkout. */
  worktree?: string;
};

type PathApi = Pick<typeof path, 'resolve' | 'dirname' | 'basename' | 'sep'>;

/** The folder resolved, without trailing separators, with an upper-case drive letter on Windows (one string per folder). */
export function normalizeFolder(dir: string, p: PathApi = path): string {
  const r = p.resolve(dir);
  return p.sep === '\\' ? r.replace(/^[a-z]:/, (d) => d.toUpperCase()) : r;
}

/**
 * The project of a `.git` found at `top`: a git directory `<repo>/.git/worktrees/<name>` is a linked worktree of
 * `<repo>` (inside it, as `.claude/worktrees/x`, or anywhere else); anything else (a `.git` folder, a submodule's
 * `.git/modules/...`, a separate git dir) is its own project at `top`, so a submodule never joins the project
 * above it. Pure, with the path API given (the tests pass path.win32).
 */
export function projectOf(found: GitDotFound, p: PathApi = path): ProjectRoot {
  const top = normalizeFolder(found.top, p);
  if (found.linked) {
    const wtDir = p.dirname(p.resolve(found.gitDir));
    const dotGit = p.dirname(wtDir);
    if (p.basename(wtDir) === 'worktrees' && p.basename(dotGit) === '.git') {
      const root = normalizeFolder(p.dirname(dotGit), p);
      return root === top ? { root } : { root, worktree: top };
    }
  }
  return { root: top };
}

/** The project of `cwd` (see projectOf); null outside a repository or on any failure. */
export async function readProjectRoot(cwd: string, read: StateReader = plainReader): Promise<ProjectRoot | null> {
  const found = await findDotGit(cwd, read);
  return found === null ? null : projectOf(found);
}

/** The branch a HEAD file names (detached: the first 7 hash chars), or null. */
export async function branchOfHead(headFile: string, read: StateReader = plainReader): Promise<string | null> {
  const head = await read.text(headFile);
  return head === null ? null : parseHead(head);
}

/** Current git branch of `cwd` (see gitHeadFile). Detached HEAD gives the first 7 hash chars. Any failure gives null. */
export async function readGitBranch(cwd: string, read: StateReader = plainReader): Promise<string | null> {
  const head = await gitHeadFile(cwd, read);
  return head === null ? null : branchOfHead(head, read);
}
