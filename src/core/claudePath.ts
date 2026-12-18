import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths } from './paths.js';

// Where `claude` is. Started by a session's /cc the hub inherits that session's PATH; started by the launcher icon
// it gets the desktop's PATH (on GNOME, through `systemd --user`), which usually lacks ~/.local/bin, where Claude
// Code's own installer puts it. So main() adds the usual install folders to the end of its PATH (the user's PATH
// still wins) and drops every relative entry.
//
// Every `claude` the hub and the hooks run goes by its full path (resolveClaude, backlog "Retomar falhou com claude
// not found on the PATH", 0.11.9): never by name, which the child would look up in the PATH after its chdir into
// the session's project, so a relative PATH entry (`.`, `node_modules/.bin`) would run a `claude` of the project.
// The same holds for `script` (resolveScript), which runs `claude attach` in a pseudo-terminal.

/** Folders where Claude Code is commonly installed, in order; only the ones that exist are added. */
export function claudeDirs(home: string, platform: NodeJS.Platform, execPath: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const dirs: string[] = [];
  if (platform === 'win32') {
    dirs.push(path.win32.join(home, '.local', 'bin'));
    if (env.APPDATA) dirs.push(path.win32.join(env.APPDATA, 'npm'));
  } else {
    dirs.push(path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), path.join(home, '.npm-global', 'bin'));
    dirs.push(path.join(home, '.bun', 'bin'), path.join(home, '.volta', 'bin'), path.join(home, 'bin'));
    // nvm: the Node that runs the hub first (a global npm install of claude lives next to it), then the others,
    // newest first.
    dirs.push(path.dirname(execPath));
    const nvm = path.join(home, '.nvm', 'versions', 'node');
    try {
      const versions = fs
        .readdirSync(nvm)
        .filter((v) => /^v\d+\.\d+\.\d+$/.test(v))
        .sort((a, b) => {
          const pa = a.slice(1).split('.').map(Number);
          const pb = b.slice(1).split('.').map(Number);
          return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2];
        });
      for (const v of versions) dirs.push(path.join(nvm, v, 'bin'));
    } catch {
      // no nvm
    }
    if (platform === 'darwin') dirs.push('/opt/homebrew/bin');
    dirs.push('/usr/local/bin');
  }
  return dirs;
}

const isDirectory = (d: string) => {
  try {
    return fs.statSync(d).isDirectory();
  } catch {
    return false;
  }
};

/** `PATH` with the existing install folders that it lacks added at the end. */
export function withClaudeDirs(PATH: string | undefined, dirs: string[], platform: NodeJS.Platform): string {
  const sep = platform === 'win32' ? ';' : ':';
  const have = (PATH ?? '').split(sep).filter(Boolean);
  const norm = (d: string) => (platform === 'win32' ? d.toLowerCase() : d);
  const seen = new Set(have.map(norm));
  for (const d of dirs) {
    if (!path.isAbsolute(d) || seen.has(norm(d)) || !isDirectory(d)) continue;
    have.push(d);
    seen.add(norm(d));
  }
  return have.join(sep);
}

/** The first `claude` executable on `PATH`, or null. */
export function findClaude(PATH: string | undefined, platform: NodeJS.Platform): string | null {
  const sep = platform === 'win32' ? ';' : ':';
  const names = platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude.bat'] : ['claude'];
  for (const dir of (PATH ?? '').split(sep)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    for (const n of names) {
      const f = path.join(dir, n);
      try {
        const st = fs.statSync(f);
        if (!st.isFile()) continue;
        if (platform !== 'win32') fs.accessSync(f, fs.constants.X_OK);
        return f;
      } catch {
        // not here
      }
    }
  }
  return null;
}

const pathFor = (platform: NodeJS.Platform) => (platform === 'win32' ? path.win32 : path.posix);

/**
 * `PATH` without its empty and relative entries (`.`, `bin`, `node_modules/.bin`, a stray `:`), and the ones it
 * dropped. A child looks up a bare name after its chdir into the session's project, where a relative entry would
 * point inside the project. main() applies it before withClaudeDirs, so every child of the hub (the shell of
 * `script -c`, a terminal, the wake script of the schedules) gets only absolute entries.
 */
export function absolutePathEntries(PATH: string | undefined, platform: NodeJS.Platform): { PATH: string; dropped: string[] } {
  const sep = platform === 'win32' ? ';' : ':';
  const p = pathFor(platform);
  const kept: string[] = [];
  const dropped: string[] = [];
  for (const d of (PATH ?? '').split(sep)) {
    if (!d) continue;
    if (p.isAbsolute(d)) kept.push(d);
    else dropped.push(d);
  }
  return { PATH: kept.join(sep), dropped };
}

/** What a full path needs to be usable as `claude` or `script`: a regular file (the link followed) the user may run. */
export interface ExecFs {
  /** fs.statSync: follows a symbolic link. */
  stat(p: string): { isFile(): boolean };
  /** fs.accessSync(p, X_OK): throws when it may not run (not asked on Windows). */
  access(p: string): void;
}

const realFs: ExecFs = { stat: (p) => fs.statSync(p), access: (p) => fs.accessSync(p, fs.constants.X_OK) };

/**
 * Characters cmd.exe reads as syntax even in a quoted path (`%` and `!` expand, `"` ends the quote) or that break
 * the single quoted word `cmd /k` and Windows Terminal take (`& ( ) ^ ; < > |`). A `claude.cmd` (npm) runs only
 * through cmd.exe, so one in such a folder cannot be run safely; refused, never escaped.
 */
export const CMD_UNSAFE = /[&()^%!";<>|\x00-\x1f]/;

/** A path that may be run as an executable: absolute, a regular file (following a link), executable (not on Windows). */
export function isUsableExecutable(p: string, platform: NodeJS.Platform, xfs: ExecFs = realFs): boolean {
  // eslint-disable-next-line no-control-regex
  if (!p || !pathFor(platform).isAbsolute(p) || /[\x00-\x1f]/.test(p)) return false;
  if (platform === 'win32') {
    const ext = path.win32.extname(p).toLowerCase();
    if (p.includes('"') || p.includes('%')) return false;
    if (ext === '.cmd' || ext === '.bat') {
      if (CMD_UNSAFE.test(p)) return false;
    } else if (ext !== '.exe') return false;
  }
  try {
    if (!xfs.stat(p).isFile()) return false;
    if (platform !== 'win32') xfs.access(p);
    return true;
  } catch {
    return false;
  }
}

/** The executable of a running Claude Code: `claude`, or the native installer's `…/claude/versions/<version>`. */
export function isClaudeExecutable(p: string, platform: NodeJS.Platform): boolean {
  const pp = pathFor(platform);
  if (/^claude(\.exe)?$/i.test(pp.basename(p))) return true;
  const dir = pp.dirname(p);
  return pp.basename(dir) === 'versions' && pp.basename(pp.dirname(dir)) === 'claude';
}

export interface ClaudeSearch {
  PATH?: string;
  platform: NodeJS.Platform;
  /** The usual install folders, after the PATH (default: claudeDirs). */
  dirs: string[];
  /** The pids of Claude Code sessions believed to run (the last resort, see exeOf). */
  livePids?: () => number[];
  /** The executable of a process, or null (Linux: the /proc/<pid>/exe link; macOS: `ps -o comm=`). */
  exeOf?: (pid: number) => string | null;
  fs?: ExecFs;
}

/** Where a found `claude` came from (for the hub log). */
export type ClaudeSource = 'path' | 'install-folder' | 'running-session';

/**
 * The full path of `claude`: the absolute PATH entries first (relative ones are ignored), then the usual install
 * folders, last the executable of a running session. The link a folder holds is kept, not its target: the native
 * installer's link (~/.local/bin/claude) follows updates, its target (…/versions/<version>) is gone after the next
 * one. That is also why a running session's executable is only the last resort.
 */
export function searchClaude(o: ClaudeSearch): { path: string; source: ClaudeSource } | null {
  const pp = pathFor(o.platform);
  const sep = o.platform === 'win32' ? ';' : ':';
  const names = o.platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude.bat'] : ['claude'];
  const inDirs = (dirs: string[]) => {
    for (const d of dirs) {
      if (!d || !pp.isAbsolute(d)) continue;
      for (const n of names) {
        const f = pp.join(d, n);
        if (isUsableExecutable(f, o.platform, o.fs)) return f;
      }
    }
    return null;
  };
  const onPath = inDirs((o.PATH ?? '').split(sep));
  if (onPath) return { path: onPath, source: 'path' };
  const inFolder = inDirs(o.dirs);
  if (inFolder) return { path: inFolder, source: 'install-folder' };
  for (const pid of o.livePids?.() ?? []) {
    let exe: string | null = null;
    try {
      exe = o.exeOf?.(pid) ?? null;
    } catch {
      exe = null;
    }
    if (exe && isClaudeExecutable(exe, o.platform) && isUsableExecutable(exe, o.platform, o.fs)) return { path: exe, source: 'running-session' };
  }
  return null;
}

/** While `claude` is not found, a new search runs at most this often. */
export const CLAUDE_SEARCH_EVERY_MS = 5 * 60_000;

/**
 * A full path found once and kept in memory: checked (stat) before each use, searched again at once when it is no
 * longer usable, and, while nothing is found, searched again at most every CLAUDE_SEARCH_EVERY_MS.
 */
export class ExecutableLocator {
  private found: string | null = null;
  private missAt: number | null = null;

  constructor(
    private readonly search: () => { path: string; source?: string } | null,
    private readonly usable: (p: string) => boolean,
    private readonly now: () => number = Date.now,
    private readonly note: (found: { path: string; source?: string } | null) => void = () => {},
  ) {}

  get(): string | null {
    if (this.found !== null) {
      if (this.usable(this.found)) return this.found;
      this.found = null; // gone (an update, an uninstall): search again now
      this.missAt = null;
    }
    const t = this.now();
    if (this.missAt !== null && t >= this.missAt && t - this.missAt < CLAUDE_SEARCH_EVERY_MS) return null;
    let r: { path: string; source?: string } | null = null;
    try {
      r = this.search();
    } catch {
      r = null;
    }
    this.found = r?.path ?? null;
    this.missAt = r ? null : t;
    this.note(r);
    return this.found;
  }
}

/** The pids of the sessions the registry has as connected (read only when `claude` is found nowhere else). */
function registeredPids(): number[] {
  const dir = paths().sessionsDir;
  const pids: number[] = [];
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  } catch {
    return pids;
  }
  for (const n of names.slice(0, 500)) {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) as { pid?: unknown; disconnectedAt?: unknown };
      if (!r.disconnectedAt && Number.isInteger(r.pid) && (r.pid as number) > 1) pids.push(r.pid as number);
    } catch {
      /* unreadable: skip */
    }
  }
  return pids;
}

/** The executable of a process: Linux /proc/<pid>/exe, macOS `ps -o comm=` (the full path there). */
function processExe(pid: number, platform: NodeJS.Platform): string | null {
  try {
    if (platform === 'linux') return fs.readlinkSync(`/proc/${pid}/exe`);
    if (platform === 'darwin') {
      const out = execFileSync('/bin/ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      return out || null;
    }
  } catch {
    /* gone, or not ours */
  }
  return null;
}

/** Where a lookup's result goes (the hub log); the hooks set none: they never write to stderr. */
let claudeNote: (msg: string) => void = () => {};

/** The hub's log for what resolveClaude finds (once per search, so at most every few minutes when it finds nothing). */
export function setClaudeLog(log: (msg: string) => void): void {
  claudeNote = log;
}

const defaultClaude = new ExecutableLocator(
  () =>
    searchClaude({
      PATH: process.env.PATH,
      platform: process.platform,
      dirs: claudeDirs(os.homedir(), process.platform, process.execPath),
      livePids: process.platform === 'win32' ? undefined : registeredPids,
      exeOf: (pid) => processExe(pid, process.platform),
    }),
  (p) => isUsableExecutable(p, process.platform),
  Date.now,
  (r) =>
    claudeNote(
      r
        ? `claude: using ${r.path}${r.source === 'running-session' ? ' (the executable of a running session: not on the PATH nor in the usual install folders)' : ''}`
        : `claude not found in the absolute PATH entries, the usual install folders or a running session: background sessions and session status will not work (PATH=${process.env.PATH ?? ''})`,
    ),
);

/** The full path of `claude` for this process, or null when it is nowhere (then nothing runs: never the bare name). */
export const resolveClaude = (): string | null => defaultClaude.get();

/** Finds the full path of `claude` (injectable for tests). */
export type ClaudeResolver = () => string | null;

/** `script` (util-linux, BSD): only in absolute PATH entries, then /usr/bin and /bin. */
export function searchScript(PATH: string | undefined, platform: NodeJS.Platform, xfs: ExecFs = realFs): string | null {
  if (platform === 'win32') return null;
  const dirs = [...(PATH ?? '').split(':').filter((d) => path.posix.isAbsolute(d)), '/usr/bin', '/bin'];
  for (const d of dirs) {
    const f = path.posix.join(d, 'script');
    if (isUsableExecutable(f, platform, xfs)) return f;
  }
  return null;
}

const defaultScript = new ExecutableLocator(
  () => {
    const p = searchScript(process.env.PATH, process.platform);
    return p ? { path: p } : null;
  },
  (p) => isUsableExecutable(p, process.platform),
  Date.now,
  (r) => {
    if (!r) claudeNote('script not found in the absolute PATH entries, /usr/bin or /bin: typing commands and terminal mode will not work');
  },
);

/** The full path of `script`, or null. */
export const resolveScript = (): string | null => defaultScript.get();

/** The message of a `claude` that could not be found (the routes answer `claude-missing`, 503). */
export const CLAUDE_MISSING = 'claude not found on the PATH';

/** `claude` (or `script`, which runs it) could not be found: nothing was run. */
export class ClaudeMissingError extends Error {
  readonly code = 'claude-missing';
  constructor(what: 'claude' | 'script' = 'claude') {
    super(what === 'claude' ? CLAUDE_MISSING : 'script not found');
    this.name = 'ClaudeMissingError';
  }
}

/** Quotes one argument for the Windows command line. Only ever given values checked by the validators of the callers. */
export function winQuote(a: string): string {
  return /^[\w:./-]+$/.test(a) ? a : `"${a}"`;
}

/** cmd.exe by its full path, from %SystemRoot% (never ComSpec, nor a bare `cmd.exe` searched in the current folder). */
export function winCmdExe(env: NodeJS.ProcessEnv): string | null {
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
  return root && path.win32.isAbsolute(root) ? path.win32.join(root, 'System32', 'cmd.exe') : null;
}

/** How to start `claude <argv>` given its full path: the file, its arguments and the shell (false: none). */
export type ClaudeCommand = { file: string; args: string[]; shell: false | string };

/**
 * The spawn of `claude <argv>` by its full path. Linux and macOS, and Windows' native `claude.exe`: the file itself,
 * no shell. Windows' npm `claude.cmd`: only cmd.exe runs it, so the quoted path and the arguments go as ONE command
 * line (args combined with a shell print DEP0190 on stderr, which a hook must never do) to %SystemRoot%'s cmd.exe;
 * the path has no character cmd.exe would read (isUsableExecutable), and the arguments are validated by the callers.
 * Throws when cmd.exe cannot be named (no SystemRoot).
 */
export function claudeCommand(claude: string, argv: string[], platform: NodeJS.Platform, env: NodeJS.ProcessEnv = process.env): ClaudeCommand {
  if (platform !== 'win32' || path.win32.extname(claude).toLowerCase() === '.exe') return { file: claude, args: argv, shell: false };
  const cmd = winCmdExe(env);
  if (!cmd) throw new Error('SystemRoot is not set: cmd.exe cannot be found');
  return { file: [`"${claude}"`, ...argv.map(winQuote)].join(' '), args: [], shell: cmd };
}
