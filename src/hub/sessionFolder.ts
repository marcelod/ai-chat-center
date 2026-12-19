// The folder a session runs in when the one it was registered with is gone (backlog "Retomar falhou com claude not
// found on the PATH", 0.11.9). A session that entered a worktree Claude Code made (`<repo>/.claude/worktrees/<name>`)
// may have it recorded as its folder, and that worktree is often deleted afterwards. Resume then runs in the folder
// of the transcript's last line, or walks back to the main checkout (`<repo>`), where `claude --resume` finds the
// conversation. Never in the home folder: `--bg --resume` there would open the conversation in the wrong folder
// (and Claude Code may refuse it).
import fs from 'node:fs/promises';
import path from 'node:path';
import { sameFolder } from './folders.js';

/** Whether a folder exists (async, as the routes' `folderExists`). */
export type FolderCheck = (p: string) => Promise<boolean>;

export const isFolder: FolderCheck = async (p) => {
  try {
    return (await fs.stat(p)).isDirectory();
  } catch {
    return false;
  }
};

/** `<repo>` for a path inside `<repo>/.claude/worktrees/<name>` (the innermost such worktree), else null. */
export function mainCheckoutOf(p: string, platform: NodeJS.Platform = process.platform): string | null {
  const pp = platform === 'win32' ? path.win32 : path.posix;
  if (!pp.isAbsolute(p)) return null;
  const parts = pp.normalize(p).split(pp.sep);
  for (let i = parts.length - 3; i >= 1; i--) {
    if (parts[i] === '.claude' && parts[i + 1] === 'worktrees' && parts[i + 2]) {
      const repo = parts.slice(0, i).join(pp.sep);
      return repo === '' || /^[A-Za-z]:$/.test(repo) ? repo + pp.sep : repo;
    }
  }
  return null;
}

/**
 * The first existing main checkout walking back from `p` (`<repo>/.claude/worktrees/a/.claude/worktrees/b/x` tries
 * `<repo>/.claude/worktrees/a`, then `<repo>`), never the home folder; null when none exists.
 */
export async function walkBackToCheckout(p: string, isDir: FolderCheck, home: string, platform: NodeJS.Platform = process.platform): Promise<string | null> {
  let c = mainCheckoutOf(p, platform);
  for (let n = 0; c && n < 8; n++) {
    if (!sameFolder(c, home, platform) && (await isDir(c))) return c;
    c = mainCheckoutOf(c, platform);
  }
  return null;
}

/** Where a folder was found: the registered one, the transcript's last one, or a main checkout walked back to. */
export type FolderSource = 'registered' | 'transcript' | 'main-checkout';

/**
 * The folder to resume a session in: the registered one when it exists; else the one of the transcript's last line
 * (`transcriptCwd`, read only when needed); else the main checkout of either, walking back out of worktrees. Neither
 * of the fallbacks is ever the home folder. Null when no folder exists.
 */
export async function resumeFolder(
  registered: string,
  transcriptCwd: () => Promise<string | undefined>,
  o: { isDir: FolderCheck; home: string; platform?: NodeJS.Platform },
): Promise<{ cwd: string; from: FolderSource } | null> {
  const platform = o.platform ?? process.platform;
  const isAbs = platform === 'win32' ? path.win32.isAbsolute : path.posix.isAbsolute;
  if (await o.isDir(registered)) return { cwd: registered, from: 'registered' };
  const last = await transcriptCwd().catch(() => undefined);
  const fromTranscript = last && isAbs(last) && !sameFolder(last, o.home, platform) ? last : undefined;
  if (fromTranscript && !sameFolder(fromTranscript, registered, platform) && (await o.isDir(fromTranscript))) return { cwd: fromTranscript, from: 'transcript' };
  for (const p of [registered, fromTranscript]) {
    if (!p) continue;
    const c = await walkBackToCheckout(p, o.isDir, o.home, platform);
    if (c) return { cwd: c, from: 'main-checkout' };
  }
  return null;
}
