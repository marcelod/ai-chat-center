// How the status line wrapper (bin/statusline.ts) runs the status line the user had before `usage on`: the
// way Claude Code runs it. On Windows that is Git Bash, not cmd.exe (a `~/.claude/statusline.sh` would fail in
// cmd.exe), found as Claude Code finds it: CLAUDE_CODE_GIT_BASH_PATH, the usual install folders, then next to
// a git.exe on the PATH. Without Git Bash, or on any other system, the system shell runs it, as before.
import fs from 'node:fs';
import path from 'node:path';

type Env = Record<string, string | undefined>;

const isFile = (p: string) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

const DEFAULT_BASH = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'];

/** Git Bash's bash.exe on Windows, or null. Only absolute paths are taken (never one relative to the cwd). */
export function findGitBash(env: Env = process.env, exists: (p: string) => boolean = isFile): string | null {
  const win = path.win32;
  const set = env.CLAUDE_CODE_GIT_BASH_PATH;
  if (set && win.isAbsolute(set) && exists(set)) return set;
  for (const p of DEFAULT_BASH) if (exists(p)) return p;
  // git.exe is in Git\cmd (the installer's PATH entry) or Git\mingw64\bin; bash.exe in Git\bin.
  for (const dir of (env.PATH ?? env.Path ?? '').split(';')) {
    if (!dir || !win.isAbsolute(dir) || !exists(win.join(dir, 'git.exe'))) continue;
    for (const up of [['..'], ['..', '..']]) {
      const bash = win.join(dir, ...up, 'bin', 'bash.exe');
      if (exists(bash)) return bash;
    }
  }
  return null;
}

export type SpawnPlan = { file: string; args: string[]; shell: boolean };

/** How to start the user's original status line `command`, input on stdin. */
export function originalStatuslineSpawn(
  command: string,
  platform: NodeJS.Platform = process.platform,
  env: Env = process.env,
  exists: (p: string) => boolean = isFile,
): SpawnPlan {
  if (platform === 'win32') {
    const bash = findGitBash(env, exists);
    if (bash) return { file: bash, args: ['-c', command], shell: false };
  }
  return { file: command, args: [], shell: true };
}
