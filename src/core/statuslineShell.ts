// How the status line wrapper (bin/statusline.ts) runs the status line the user had before `usage on`: the
// way Claude Code runs it. On Windows that is Git Bash, not cmd.exe (a `~/.claude/statusline.sh` would fail in
// cmd.exe), found as Claude Code finds it: CLAUDE_CODE_GIT_BASH_PATH, the usual install folders, then next to
// a git.exe on the PATH; without Git Bash, Windows PowerShell. On any other system the shell runs it, as before.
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

/** Windows PowerShell, always installed with Windows (Claude Code's fallback when Git Bash is missing). */
function windowsPowerShell(env: Env, exists: (p: string) => boolean): string | null {
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
  if (!root || !path.win32.isAbsolute(root)) return null;
  const exe = path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return exists(exe) ? exe : null;
}

/**
 * How to start the user's original status line `command`, input on stdin. On Windows: Git Bash, or PowerShell
 * when there is no Git Bash or the status line says `shell: "powershell"` (as Claude Code does).
 */
export function originalStatuslineSpawn(
  command: string,
  platform: NodeJS.Platform = process.platform,
  env: Env = process.env,
  exists: (p: string) => boolean = isFile,
  shell?: unknown,
): SpawnPlan {
  if (platform === 'win32') {
    const bash = shell === 'powershell' ? null : findGitBash(env, exists);
    if (bash) return { file: bash, args: ['-c', command], shell: false };
    const ps = windowsPowerShell(env, exists);
    if (ps) return { file: ps, args: ['-NoProfile', '-Command', command], shell: false };
  }
  return { file: command, args: [], shell: true };
}
