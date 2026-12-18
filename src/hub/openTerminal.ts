// "Open in terminal" (backlog 2026-11-25): opens the system terminal in the session's folder running
// `claude attach <bgId>`, so a background session can be answered where the app cannot (a permission, a
// dialog, an interactive command). Closing that terminal detaches only: the session keeps running.
// No shell is ever given text: every process gets an argument array, and the only variable values are the
// 8-hex id (validated) and the session's folder (from the registry, absolute, passed as its own argument
// or as the process cwd). `claude` goes by its full path (resolveClaude), never by name: the terminal's shell would
// look it up after its chdir into the project, where a relative PATH entry points inside it.
import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanEnv, configDirFor, isBgId, type Spawn } from './bgSessions.js';
import { CLAUDE_MISSING, CMD_UNSAFE, resolveClaude, winCmdExe, type ClaudeResolver } from '../core/claudePath.js';
import { isExecutableFile } from '../hooks/openWindow.js';
import { shQuote } from '../hooks/launcherMac.js';

type Env = Record<string, string | undefined>;

/** A terminal command line: the program and its arguments (the folder is also the process cwd). */
export interface TerminalCommand {
  cmd: string;
  args: string[];
}

type ArgsFor = (cwd: string, run: string[]) => string[];

/**
 * Linux terminals in the order tried (those with a known syntax first), each with the arguments that run `claude attach <id>` in `cwd`.
 * Where a terminal has a working-directory option it is used (gnome-terminal, Ptyxis and Console open their
 * windows from a server process, whose own cwd is not ours); the process cwd is set as well for the others.
 * The command always goes as separate arguments after the terminal's own "run this" marker, never as one string.
 */
const LINUX_TERMINALS: [string, ArgsFor][] = [
  ['gnome-terminal', (cwd, run) => [`--working-directory=${cwd}`, '--', ...run]],
  // Ptyxis (Ubuntu's default terminal since 25.10): `-d` applies to --new-window/-x; the arguments after
  // `--` are the command's argv. Its `-x` takes ONE string it parses itself, so it is not used.
  ['ptyxis', (cwd, run) => ['--new-window', '--working-directory', cwd, '--', ...run]],
  // GNOME Console (kgx): the arguments after `--` are the command's argv.
  ['kgx', (cwd, run) => ['--working-directory', cwd, '--', ...run]],
  ['konsole', (cwd, run) => ['--workdir', cwd, '-e', ...run]],
  ['xfce4-terminal', (cwd, run) => [`--working-directory=${cwd}`, '-x', ...run]],
  ['kitty', (cwd, run) => ['--directory', cwd, ...run]],
  ['alacritty', (cwd, run) => ['--working-directory', cwd, '-e', ...run]],
  ['xterm', (_cwd, run) => ['-e', ...run]],
];

/**
 * Last: `x-terminal-emulator` is a Debian alternative that may be any terminal. Its real program (realpath)
 * gets its own syntax when it is one of the list above (Ubuntu's points to Ptyxis, which takes the string
 * of `-e` as the program name). For an unknown one (or Debian's `*.wrapper` scripts, which translate the
 * xterm syntax) only the syntax every one of them takes is used: `-e` with the whole command as ONE string
 * (the id is 8 validated hex characters, so nothing in it needs quoting). The folder is the process cwd.
 */
const X_TERMINAL_EMULATOR = 'x-terminal-emulator';

function findInPath(name: string, dirs: string[], exists: (p: string) => boolean): string | null {
  for (const d of dirs) {
    const p = path.posix.join(d, name);
    try {
      if (exists(p)) return p;
    } catch {
      // not usable: try the next entry
    }
  }
  return null;
}

/** A path that needs no quoting in a command line a terminal splits itself (`x-terminal-emulator -e "<line>"`). */
const PLAIN_PATH = /^[A-Za-z0-9_./+-]+$/;

/**
 * The first Linux terminal found in an absolute PATH entry, with its arguments; null when there is none. `claude`:
 * its full path. `realpath` resolves `x-terminal-emulator` to the terminal behind it (default: fs.realpathSync).
 */
export function linuxTerminal(
  id: string,
  cwd: string,
  claude: string,
  env: Env,
  exists: (p: string) => boolean,
  realpath: (p: string) => string = fs.realpathSync,
): TerminalCommand | null {
  const run = [claude, 'attach', id];
  // Only absolute PATH entries: a relative one would resolve against the hub's cwd.
  const dirs = (env.PATH ?? '').split(path.posix.delimiter).filter((d) => path.posix.isAbsolute(d));
  for (const [name, argsFor] of LINUX_TERMINALS) {
    const p = findInPath(name, dirs, exists);
    if (p) return { cmd: p, args: argsFor(cwd, run) };
  }
  const x = findInPath(X_TERMINAL_EMULATOR, dirs, exists);
  if (!x) return null;
  let target: string | null = null;
  try {
    target = realpath(x);
  } catch {
    target = null;
  }
  if (target && path.posix.isAbsolute(target)) {
    const base = path.posix.basename(target);
    const known = LINUX_TERMINALS.find(([name]) => name === base);
    if (known) return { cmd: target, args: known[1](cwd, run) };
  }
  // One string the terminal splits (shell words): the path single-quoted unless it has nothing to quote.
  return { cmd: x, args: ['-e', `${PLAIN_PATH.test(claude) ? claude : shQuote(claude)} attach ${id}`] };
}

/**
 * The `.command` script Terminal.app runs on macOS: it removes itself (and its private folder) first, sets
 * the config dir of the session when it has its own, goes to the folder and execs `claude attach <id>`, claude by
 * its full path (Terminal's login shell has the PATH of the user's profile, which the hub does not control).
 * Every path is a single-quoted shell word (shQuote); the id is 8 hex characters.
 */
export function macCommandScript(id: string, cwd: string, file: string, claude: string, configDir?: string): string {
  if (!isBgId(id)) throw new Error('invalid background session id');
  if (!path.posix.isAbsolute(claude)) throw new Error('claude must be a full path');
  return [
    '#!/bin/sh',
    `rm -f ${shQuote(file)}`,
    `rmdir ${shQuote(path.posix.dirname(file))} 2>/dev/null`,
    ...(configDir ? [`export CLAUDE_CONFIG_DIR=${shQuote(configDir)}`] : []),
    `cd ${shQuote(cwd)} || exit 1`,
    `exec ${shQuote(claude)} attach ${id}`,
    '',
  ].join('\n');
}

export interface OpenTerminalDeps {
  spawn?: Spawn;
  platform?: NodeJS.Platform;
  env?: Env;
  home?: string;
  /** The full path of `claude` (default: resolveClaude). */
  claude?: ClaudeResolver;
  /** Whether a terminal program exists (Linux, Windows). */
  exists?: (p: string) => boolean;
  /** Linux: resolves `x-terminal-emulator` to the real terminal (default: fs.realpathSync). */
  realpath?: (p: string) => string;
  /** Whether the session folder exists and is a folder (default: fs.statSync). */
  isDir?: (p: string) => boolean;
  /** macOS: makes the private folder of the `.command` file (default: mkdtemp under os.tmpdir(), 0700). */
  mkdtemp?: () => string;
  writeFile?: (p: string, data: string, mode: number) => void;
}

export type OpenTerminalResult = { ok: true } | { ok: false; code: 'no-terminal' | 'spawn-failed' | 'folder-missing' | 'claude-missing'; error: string };

export interface TerminalTarget {
  bgId: string;
  cwd: string;
  configDir?: string;
}

/**
 * Starts a terminal (detached, no shell) running `claude attach <bgId>` in `cwd`. Resolves once the
 * terminal process started, or with the reason it could not: no terminal found, or the spawn failed.
 */
export async function openTerminal(t: TerminalTarget, deps: OpenTerminalDeps = {}): Promise<OpenTerminalResult> {
  if (!isBgId(t.bgId)) throw new Error('invalid background session id');
  const platform = deps.platform ?? process.platform;
  const env = deps.env ?? process.env;
  const spawn = deps.spawn ?? (nodeSpawn as Spawn);
  const configDir = configDirFor(t.configDir, deps.home, platform);
  const isAbs = platform === 'win32' ? path.win32.isAbsolute : path.posix.isAbsolute;
  if (!isAbs(t.cwd)) return { ok: false, code: 'spawn-failed', error: 'the session folder is not an absolute path' };

  let isDir = false;
  try {
    isDir = (deps.isDir ?? ((p) => fs.statSync(p).isDirectory()))(t.cwd);
  } catch {
    isDir = false;
  }
  if (!isDir) return { ok: false, code: 'folder-missing', error: 'the session folder does not exist' };
  const claude = (deps.claude ?? resolveClaude)();
  if (!claude) return { ok: false, code: 'claude-missing', error: CLAUDE_MISSING };

  let cmd: string;
  let args: string[];
  let procEnv = cleanEnv(env as NodeJS.ProcessEnv, configDir);
  if (platform === 'darwin') {
    // A `.command` file opened by Terminal (`open -a Terminal`): no Automation permission prompt (osascript
    // driving Terminal needs one), and the script text holds only quoted words and the validated id.
    let dir: string;
    try {
      dir = (deps.mkdtemp ?? (() => fs.mkdtempSync(path.join(os.tmpdir(), 'ai-chat-center-term-'))))();
      const file = path.posix.join(dir, `attach-${t.bgId}.command`);
      (deps.writeFile ?? ((p, d, mode) => fs.writeFileSync(p, d, { mode, flag: 'wx' })))(file, macCommandScript(t.bgId, t.cwd, file, claude, configDir), 0o700);
      cmd = '/usr/bin/open';
      args = ['-a', 'Terminal', file];
    } catch (e) {
      return { ok: false, code: 'spawn-failed', error: `could not write the terminal script: ${(e as Error).message}` };
    }
  } else if (platform === 'win32') {
    // cmd.exe /k (not `claude` directly): `claude` may be a .cmd shim, which only a shell runs, and the window
    // stays open after the attach ends. Its command line holds claude's full path (one word, quoted by Node when it
    // has a space: cmd /k keeps exactly one quoted word as it is), constants and the validated id; the folder is the
    // process cwd, never text on a command line (cmd.exe would expand % and & in it, even in quotes). A path with a
    // character cmd.exe or Windows Terminal reads as syntax is refused, never escaped.
    const cmdExe = winCmdExe(env as NodeJS.ProcessEnv);
    if (!cmdExe) return { ok: false, code: 'no-terminal', error: 'SystemRoot is not set' };
    if (CMD_UNSAFE.test(claude)) return { ok: false, code: 'spawn-failed', error: 'the path of claude has characters cmd.exe cannot take' };
    const run = [cmdExe, '/k', claude, 'attach', t.bgId];
    // cmd.exe looks for a bare `claude` in its cwd (the session folder) before the PATH, which would run a
    // `claude.cmd`/`claude.exe` planted in a project; this makes it search the PATH only.
    procEnv = { ...procEnv, NoDefaultCurrentDirectoryInExePath: '1' };
    const local = env.LOCALAPPDATA;
    const wt = local && path.win32.isAbsolute(local) ? path.win32.join(local, 'Microsoft', 'WindowsApps', 'wt.exe') : null;
    // wt.exe is an app execution alias (a reparse point): checked for presence, not as a regular file.
    const has = deps.exists ?? ((p: string) => fs.existsSync(p));
    if (wt && has(wt)) {
      // `-d .`: the new tab starts in wt's own cwd, the session folder; no path on the command line.
      cmd = wt;
      args = ['-d', '.', ...run];
    } else {
      // `start` (a cmd builtin) opens a new console window; a detached process alone gets none (libuv
      // starts it with DETACHED_PROCESS). The line holds constants and the id only; `start` without /D
      // opens the window in cmd's own cwd, the session folder.
      cmd = cmdExe;
      args = ['/d', '/c', 'start', '', ...run];
    }
  } else {
    const term = linuxTerminal(t.bgId, t.cwd, claude, env, deps.exists ?? ((p) => isExecutableFile(p, platform)), deps.realpath);
    if (!term) return { ok: false, code: 'no-terminal', error: 'no terminal program found' };
    cmd = term.cmd;
    args = term.args;
  }

  return new Promise((resolve) => {
    let child: ReturnType<Spawn>;
    try {
      child = spawn(cmd, args, {
        cwd: t.cwd,
        env: procEnv,
        detached: true,
        stdio: 'ignore',
        shell: false,
        // The terminal window must show: no windowsHide.
      });
    } catch (e) {
      return resolve({ ok: false, code: 'spawn-failed', error: `could not start ${cmd}: ${(e as Error).message}` });
    }
    child.once('error', (e: Error) => resolve({ ok: false, code: 'spawn-failed', error: `could not start ${cmd}: ${e.message}` }));
    child.once('spawn', () => {
      child.unref();
      resolve({ ok: true });
    });
  });
}
