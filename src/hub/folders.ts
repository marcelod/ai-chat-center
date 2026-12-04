// The folders the app offers for a new session (spec 2026-11-25-app-batch, item "nova sessão"): the folders
// of the sessions the user already ran, connected to the app or listed by `claude agents`. Only these may be
// used: the app never starts Claude Code in a folder the user did not work in.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Registration } from '../core/registry.js';
import type { LiveSession } from '../shared/types.js';
import { gitHeadFile } from '../core/gitBranch.js';

/** True when `cwd` is in a git repository (files only, no `git` process). */
export const isGitFolder = async (cwd: string): Promise<boolean> => (await gitHeadFile(cwd)) !== null;

/** `git`: the folder is in a git repository (a new session there may run in its own worktree). */
export type Folder = { cwd: string; lastUsed: string; git: boolean };
export const MAX_FOLDERS = 50;

const isDir = async (p: string) => {
  try {
    return (await fs.stat(p)).isDirectory();
  } catch {
    return false;
  }
};

/** Two session folders are the same: Windows paths ignore case (`c:\\x` and `C:\\x`). */
export function sameFolder(a: string, b: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** Known folders, most recently used first, only those that still exist. On Windows a folder spelled in two
 *  cases is listed once, with the spelling used last. */
export async function knownFolders(
  regs: Registration[],
  live: LiveSession[] | null,
  exists: (p: string) => Promise<boolean> = isDir,
  isGit: (p: string) => Promise<boolean> = isGitFolder,
  platform: NodeJS.Platform = process.platform,
): Promise<Folder[]> {
  const win = platform === 'win32';
  const isAbs = win ? path.win32.isAbsolute : path.posix.isAbsolute;
  const seen = new Map<string, Omit<Folder, 'git'>>();
  const add = (cwd: string | undefined, at: string) => {
    if (!cwd || !isAbs(cwd)) return;
    const key = win ? cwd.toLowerCase() : cwd;
    const prev = seen.get(key);
    if (!prev || prev.lastUsed < at) seen.set(key, { cwd, lastUsed: at });
  };
  for (const r of regs) add(r.cwd, r.disconnectedAt ?? r.connectedAt ?? '');
  const nowIso = new Date().toISOString();
  for (const l of live ?? []) add(l.cwd, nowIso);
  const all = [...seen.values()].sort((a, b) => (a.lastUsed < b.lastUsed ? 1 : a.lastUsed > b.lastUsed ? -1 : 0));
  const out: Folder[] = [];
  for (const f of all) {
    if (out.length >= MAX_FOLDERS) break;
    if (await exists(f.cwd)) out.push({ ...f, git: await isGit(f.cwd).catch(() => false) });
  }
  return out;
}

/** The config dir of the latest registration in `cwd` (undefined: the default). */
export function configDirOf(regs: Registration[], cwd: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const inDir = regs.filter((r) => sameFolder(r.cwd, cwd, platform)).sort((a, b) => (a.connectedAt < b.connectedAt ? 1 : -1));
  return inDir[0]?.configDir;
}
