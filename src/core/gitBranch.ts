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

/**
 * The HEAD file of the git repository holding `cwd`, read from files only (no `git` process): walks up to the
 * first `.git`, follows `gitdir:` for worktrees. Null when there is none or on any failure.
 */
export async function gitHeadFile(cwd: string, read: StateReader = plainReader): Promise<string | null> {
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
        let gitDir = dotGit;
        if (st.isFile()) {
          const target = /^gitdir:\s*(.+?)\s*$/m.exec((await read.text(dotGit)) ?? '')?.[1];
          if (!target) return null;
          gitDir = path.resolve(dir, target);
        }
        return path.join(gitDir, 'HEAD');
      }
      const parent = path.dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  } catch {
    return null;
  }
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
