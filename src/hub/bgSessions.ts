// Background sessions of Claude Code (spec 2026-11-24-background-sessions): resuming a session with
// `claude --bg --resume <sid> "/ai-chat-center:cc"`, and typing a slash command into a background session
// through `claude attach <id>` in a pseudo-terminal made by `script`. Every contact with those commands is
// here: their output is not a stable API, so any surprise ends in an error, never in something stuck.
import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Registration } from '../core/registry.js';
import { CLAUDE_MISSING, ClaudeMissingError, claudeCommand, resolveClaude, resolveScript, type ClaudeResolver } from '../core/claudePath.js';
import { shQuote } from '../hooks/launcherMac.js';
import { assertSessionId } from '../core/paths.js';
import { toNewSessionMode, type NewSessionMode } from '../shared/permissionModes.js';

export type Spawn = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;

/** The short id `claude agents --json` gives a background session. */
const BG_ID_RE = /^[0-9a-f]{8}$/;
export const isBgId = (id: unknown): id is string => typeof id === 'string' && BG_ID_RE.test(id);

export const MAX_COMMAND = 200;
/** A slash command the app may type: one line, printable, starting with `/` and a command name. */
export function isValidCommand(text: unknown): text is string {
  if (typeof text !== 'string' || text.length > MAX_COMMAND) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(text)) return false;
  return /^\/[A-Za-z0-9][\w:.-]*( .*)?$/.test(text);
}

/** Claude Code's command that loads an updated plugin into an open session (typed by the hub after an update). */
export const RELOAD_PLUGINS = '/reload-plugins';

/** The command `/cc` that reconnects a resumed session to the app (as if the user typed it). */
export const RESUME_PROMPT = '/ai-chat-center:cc';

/**
 * The environment for a `claude` started by the hub: without the variables of the session that started the
 * hub (CLAUDECODE, CLAUDE_CODE_*, CLAUDE_PID, CLAUDE_EFFORT). Inherited, they make the new claude a child
 * session that writes no transcript (issue #2). CLAUDE_CONFIG_DIR is set only for a session that ran with a
 * custom one (see configDirFor).
 */
export function cleanEnv(env: NodeJS.ProcessEnv, configDir?: string): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (k === 'CLAUDECODE' || k.startsWith('CLAUDE_CODE_') || k === 'CLAUDE_PID' || k === 'CLAUDE_EFFORT' || k === 'CLAUDE_CONFIG_DIR') continue;
    out[k] = v;
  }
  if (configDir) out.CLAUDE_CONFIG_DIR = configDir;
  return out;
}

/**
 * The CLAUDE_CONFIG_DIR to pass for a session, or undefined for the default ~/.claude. Never pass the default
 * explicitly: with CLAUDE_CONFIG_DIR set, Claude Code reads its global config (folder trust included) from
 * <dir>/.claude.json instead of ~/.claude.json, and `claude --bg` then refuses every folder as not trusted
 * (seen live with 0.5.0).
 */
export function configDirFor(configDir: string | undefined, home: string = os.homedir(), platform: NodeJS.Platform = process.platform): string | undefined {
  if (!configDir) return undefined;
  const a = path.resolve(configDir);
  const b = path.resolve(home, '.claude');
  const same = platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  return same ? undefined : configDir;
}

export interface BgDeps {
  spawn?: Spawn;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  /** The home folder (default os.homedir()), for configDirFor. */
  home?: string;
  /** The full path of `claude`, or null when it is nowhere (default: resolveClaude). */
  claude?: ClaudeResolver;
  /** Whether a folder exists (default: stat). */
  isDir?: (p: string) => boolean;
}

/** Why a run did not start, when the hub knows: `claude` is nowhere, or the folder it should run in is gone. */
export type RunFailure = 'claude-missing' | 'folder-missing';

/** `copyId`: the resume started a copy of the conversation under a new background session with that short id. */
export type ResumeResult = { ok: true; copyId?: string } | { ok: false; error: string; code?: RunFailure };
export type StartResult = { ok: true; bgId?: string } | { ok: false; error: string; code?: RunFailure };

/** Whether `p` is an existing folder (fs.statSync, following a link). */
export function folderExists(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** The message of a run refused because its folder is gone (code `folder-missing`). */
export const FOLDER_MISSING = 'the folder does not exist';

/** A Windows network path (`\\server\share\…`, also written `//server/share/…`). */
export const isUncPath = (p: string) => /^[\\/]{2}[^\\/]/.test(p);
const UNC_ERROR = 'Windows cannot start a session in a network folder (\\\\server\\share): map it to a drive letter and start the session there.';

const RESUME_TIMEOUT_MS = 60_000;
const MANAGE_TIMEOUT_MS = 30_000;
const MAX_ERROR = 500;
const MAX_STDOUT = 64 * 1024;

/**
 * Runs `claude --bg <args>` in `cwd`. `claude --bg` returns as soon as the session runs in the background:
 * exit 0 is success, with its output (the short id is in it); anything else gives the first lines of its
 * output as the error ("Workspace not trusted", claude missing...).
 */
async function runBg(args: string[], cwd: string, configDir: string | undefined, deps: BgDeps): Promise<{ ok: true; out: string } | { ok: false; error: string; code?: RunFailure }> {
  // cmd.exe cannot use a network folder as its current folder: it warns and runs in %windir%, so the session
  // would start in C:\Windows. The folder never goes on the command line (pushd would need it there).
  if ((deps.platform ?? process.platform) === 'win32' && isUncPath(cwd)) return { ok: false, error: UNC_ERROR };
  return runClaude(['--bg', ...args], cwd, configDir, deps, RESUME_TIMEOUT_MS);
}

/**
 * Runs `claude <argv>` in `cwd`, never through a shell except on Windows (see below). Exit 0 is success with
 * the output; anything else gives the first lines of the output (without terminal escapes) as the error.
 */
async function runClaude(
  argv: string[],
  cwd: string,
  configDir: string | undefined,
  deps: BgDeps,
  timeoutMs: number,
): Promise<{ ok: true; out: string } | { ok: false; error: string; code?: RunFailure }> {
  const r = await runClaudeProcess(argv, cwd, configDir, deps, timeoutMs);
  if ('error' in r) return { ok: false, error: r.error, ...(r.code ? { code: r.code } : {}) };
  if (r.code === 0) return { ok: true, out: r.out };
  return { ok: false, error: r.out.trim().slice(0, MAX_ERROR) || `claude exited with code ${r.code}` };
}

/**
 * How `claude` ended: its exit code, stdout and stderr interleaved (`out`), and stdout alone, without terminal escapes;
 * or why it did not run (`code` when the hub knows: claude nowhere, or the folder gone).
 */
export type ClaudeRun = { code: number | null; out: string; stdout: string } | { error: string; code?: RunFailure };

/**
 * Runs `claude <argv>` in `cwd` and gives its exit code and output, or `error` when it could not run or did not end
 * in time (then it is killed). `out` keeps the first 2000 characters, `stdout` the first 64 KB. `claude` goes by its
 * full path (resolveClaude): when it is nowhere nothing runs. Windows: a `claude.cmd` needs cmd.exe; the line is
 * built from validated values only (see claudeCommand).
 */
export function runClaudeProcess(argv: string[], cwd: string, configDir: string | undefined, deps: BgDeps, timeoutMs: number): Promise<ClaudeRun> {
  const platform = deps.platform ?? process.platform;
  const win = platform === 'win32';
  const spawn = deps.spawn ?? (nodeSpawn as Spawn);
  const exe = (deps.claude ?? resolveClaude)();
  if (!exe) return Promise.resolve({ error: CLAUDE_MISSING, code: 'claude-missing' });
  const isDir = deps.isDir ?? folderExists;
  const label = `claude ${argv[0] ?? ''}`.trim();
  return new Promise((resolve) => {
    let out = '';
    let stdout = '';
    let done = false;
    const finish = (r: ClaudeRun) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    let child: ChildProcess;
    const env = cleanEnv(deps.env ?? process.env, configDirFor(configDir, deps.home, platform));
    // Windows: cmd.exe looks in the current folder (the session's project) before the PATH, so a repository's
    // own claude.cmd would run; this variable turns that off (as in openTerminal).
    if (win) env.NoDefaultCurrentDirectoryInExePath = '1';
    try {
      const c = claudeCommand(exe, argv, platform, env);
      child = spawn(c.file, c.args, {
        cwd,
        env,
        shell: c.shell,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      return resolve({ error: (e as Error).message });
    }
    const timer = setTimeout(() => {
      child.kill();
      finish({ error: `${label} did not answer in ${Math.round(timeoutMs / 1000)} s` });
    }, timeoutMs);
    const collect = (d: Buffer | string) => {
      if (out.length < 4 * MAX_ERROR) out += String(d);
    };
    child.stdout?.on('data', (d: Buffer | string) => {
      if (stdout.length < MAX_STDOUT) stdout += String(d);
      collect(d);
    });
    child.stderr?.on('data', collect);
    // Node gives the same ENOENT for a folder that does not exist as for a command that does not: "claude not
    // found" only when the folder is there (a Resume in a deleted worktree said so, backlog 2026-12-04).
    child.on('error', (e) => {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return finish({ error: e.message });
      finish(isDir(cwd) ? { error: CLAUDE_MISSING, code: 'claude-missing' } : { error: FOLDER_MISSING, code: 'folder-missing' });
    });
    child.on('close', (code) => finish({ code, out: stripAnsi(out), stdout: stripAnsi(stdout) }));
  });
}

/** What the app may do to a background session (spec 2026-11-26-stop-respawn-rm). */
export const BG_ACTIONS = ['stop', 'respawn', 'rm'] as const;
export type BgAction = (typeof BG_ACTIONS)[number];
export const isBgAction = (v: unknown): v is BgAction => typeof v === 'string' && (BG_ACTIONS as readonly string[]).includes(v);

export interface ManageDeps extends BgDeps {
  /** How long `claude stop|respawn|rm` may take (default 30 s). */
  timeoutMs?: number;
}

/**
 * Runs `claude stop <id>`, `claude respawn <id>` or `claude rm <id>` from the home folder (on Windows the
 * current folder is searched first for `claude.cmd`). `configDir`: the session's Claude config dir, set
 * only when it is not the default. The action and the 8-hex id are validated; nothing else goes on the line.
 */
export async function manageBackground(action: BgAction, id: string, configDir: string | undefined, deps: ManageDeps = {}): Promise<ResumeResult> {
  if (!isBgAction(action)) throw new Error('invalid action');
  if (!isBgId(id)) throw new Error('invalid background session id');
  const r = await runClaude([action, id], deps.home ?? os.homedir(), configDir, deps, deps.timeoutMs ?? MANAGE_TIMEOUT_MS);
  return r.ok ? { ok: true } : r;
}

/**
 * Since Claude Code 2.1.257, resuming a conversation still owned by a live process (a background job that ran
 * /clear, a terminal without /cc, other saved flags) starts a copy under a new id and says so: "… so this
 * started a copy as <id>", "… so this started a restricted copy as <id>", "note: started a copy of that
 * conversation as <id>" (wordings read in the 2.1.339 binary).
 */
const COPY_RE = /started a (?:restricted )?copy (?:of that conversation )?as\s+([0-9a-f]{8})(?![0-9a-z])/i;

/**
 * The short id of the copy `claude --bg --resume <sid>` started instead of resuming `sid` itself, or undefined.
 * The announcement wins; otherwise a background id that is not the start of `sid` (a new background session's
 * short id is the start of its own session id) also means a copy.
 */
export function copyIdFromOutput(out: string, sid: string): string | undefined {
  const announced = COPY_RE.exec(out)?.[1]?.toLowerCase();
  if (announced) return announced !== sid.slice(0, 8) ? announced : undefined;
  const id = bgIdFromOutput(out);
  return id && id !== sid.slice(0, 8) ? id : undefined;
}

/** Runs `claude --bg --resume <sid> "/ai-chat-center:cc"` in the session's folder; tells when it made a copy. */
export async function resumeInBackground(reg: Registration, deps: BgDeps = {}): Promise<ResumeResult> {
  assertSessionId(reg.sessionId);
  const r = await runBg(['--resume', reg.sessionId, RESUME_PROMPT], reg.cwd, reg.configDir, deps);
  if (!r.ok) return r;
  const copyId = copyIdFromOutput(r.out, reg.sessionId);
  return copyId ? { ok: true, copyId } : { ok: true };
}

/** Reasoning effort levels `claude --effort` takes. */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
export const isEffort = (v: unknown): v is Effort => typeof v === 'string' && (EFFORTS as readonly string[]).includes(v);
/** A model alias or id (`opus`, `sonnet`, `claude-opus-5-5`, `opus[1m]`). */
export const isModel = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}(\[1m\])?$/.test(v);
export const MAX_NAME = 60;
/** A session name: letters, digits, spaces and . _ - only (it goes on a Windows command line). */
export const isSessionName = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= MAX_NAME && /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(v) && v.trim() === v;

/**
 * A worktree name for `claude --worktree` (idea 8): it names a folder under .claude/worktrees and a git branch,
 * so stricter than a session name: ASCII letters, digits and . _ - only, starting with a letter or digit, at
 * most 64, and nothing git refuses in a branch name (`..`, a trailing `.`, a `.lock` suffix).
 */
export const MAX_WORKTREE = 64;
export const isWorktreeName = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length <= MAX_WORKTREE &&
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) &&
  !v.includes('..') &&
  !v.endsWith('.') &&
  !v.endsWith('.lock');

/** An agent name for `claude --agent` (the start template rule, startTemplates.isTemplateName). */
export const isAgentName = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_:-]{0,63}$/.test(v);

export interface NewSession {
  cwd: string;
  name?: string;
  /** Runs the session in a new git worktree of that name (`claude --worktree=<name>`). */
  worktree?: string;
  model?: string;
  effort?: Effort;
  /** The session's main agent (`claude --agent <name>`), a start template (backlog idea 32). */
  agent?: string;
  /** The Claude config dir to run with (undefined: the default). */
  configDir?: string;
  /** `--permission-mode`: only the two a scheduled task may use (spec 2026-12-12-scheduled-tasks). */
  permissionMode?: PermissionMode;
  /** `--permission-mode` from the "+" dialog (spec 2026-12-15-permission-mode): never Bypass. */
  initialMode?: NewSessionMode;
}

/** The permission modes the app may start a session in: ask everything, or Claude Code's automatic mode. */
export const PERMISSION_MODES = ['manual', 'auto'] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];
export const isPermissionMode = (v: unknown): v is PermissionMode => typeof v === 'string' && (PERMISSION_MODES as readonly string[]).includes(v);

/** The short id in the output of `claude --bg` (the last 8-hex word), when it shows one. */
export function bgIdFromOutput(out: string): string | undefined {
  const all = out.match(/\b[0-9a-f]{8}\b/g);
  return all?.[all.length - 1];
}

/**
 * Starts a new background session in `cwd` that connects to the app at once: `claude --bg [-n name]
 * [--worktree=w] [--model m] [--effort e] [--agent a] [--permission-mode m] "/ai-chat-center:cc"` (spec 2026-11-25-app-batch). Every value is
 * validated.
 */
export async function startInBackground(s: NewSession, deps: BgDeps = {}): Promise<StartResult> {
  if (s.name !== undefined && !isSessionName(s.name)) throw new Error('invalid session name');
  if (s.model !== undefined && !isModel(s.model)) throw new Error('invalid model');
  if (s.effort !== undefined && !isEffort(s.effort)) throw new Error('invalid effort');
  if (s.worktree !== undefined && !isWorktreeName(s.worktree)) throw new Error('invalid worktree name');
  if (s.agent !== undefined && !isAgentName(s.agent)) throw new Error('invalid agent');
  if (s.permissionMode !== undefined && !isPermissionMode(s.permissionMode)) throw new Error('invalid permission mode');
  if (s.initialMode !== undefined && toNewSessionMode(s.initialMode) === null) throw new Error('invalid permission mode');
  // A folder that is gone would only give spawn's ENOENT (see runClaudeProcess): said as such, before anything runs.
  // Not for a Windows network folder: refused by runBg without touching the share (a stat could hang on it).
  const unc = (deps.platform ?? process.platform) === 'win32' && isUncPath(s.cwd);
  if (!unc && !(deps.isDir ?? folderExists)(s.cwd)) return { ok: false, error: FOLDER_MISSING, code: 'folder-missing' };
  // The CLI takes `manual` for Manual; the app (and the hooks) call it `default`.
  const mode = s.permissionMode ?? (s.initialMode === 'default' ? 'manual' : s.initialMode);
  const args = [
    ...(s.name ? ['-n', s.name] : []),
    // One argument with `=`: `--worktree` takes an optional value, so a separate one could be read otherwise.
    ...(s.worktree ? [`--worktree=${s.worktree}`] : []),
    ...(s.model ? ['--model', s.model] : []),
    ...(s.effort ? ['--effort', s.effort] : []),
    ...(s.agent ? ['--agent', s.agent] : []),
    ...(mode ? ['--permission-mode', mode] : []),
    RESUME_PROMPT,
  ];
  const r = await runBg(args, s.cwd, s.configDir, deps);
  return r.ok ? { ok: true, bgId: bgIdFromOutput(r.out) } : r;
}

// eslint-disable-next-line no-control-regex
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '');

export class CommandUnsupportedError extends Error {
  constructor() {
    super('commands from the app are not available on Windows yet');
    this.name = 'CommandUnsupportedError';
  }
}

export interface TypeDeps extends BgDeps {
  /** The full path of `script` (default: resolveScript). */
  script?: ClaudeResolver;
  /** How long to wait for the prompt (❯) to show. */
  promptTimeoutMs?: number;
  /** Pause after the prompt shows, before typing (the screen is still drawing). */
  settleMs?: number;
  /** Pause between the text and Enter, and after Enter before closing the attach. */
  enterDelayMs?: number;
  afterMs?: number;
}

/**
 * `script` arguments that run `claude attach <id>` in a pseudo-terminal (util-linux on Linux, BSD on macOS), with
 * `claude` given by its full path.
 */
export function scriptArgs(id: string, platform: NodeJS.Platform, claude: string): string[] {
  if (!isBgId(id)) throw new Error('invalid background session id');
  if (!path.posix.isAbsolute(claude)) throw new Error('claude must be a full path');
  if (platform === 'darwin') return ['-q', '/dev/null', claude, 'attach', id];
  // util-linux runs the -c line through the user's shell: it holds the single-quoted path of claude, a constant
  // and a validated 8-hex id only.
  return ['-qfec', `${shQuote(claude)} attach ${id}`, '/dev/null'];
}

/** `script` and its arguments for `claude attach <id>`; throws ClaudeMissingError when either is nowhere. */
export function attachCommand(id: string, platform: NodeJS.Platform, deps: { claude?: ClaudeResolver; script?: ClaudeResolver } = {}): { file: string; args: string[] } {
  const claude = (deps.claude ?? resolveClaude)();
  if (!claude) throw new ClaudeMissingError();
  const script = (deps.script ?? resolveScript)();
  if (!script) throw new ClaudeMissingError('script');
  return { file: script, args: scriptArgs(id, platform, claude) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Types `text` and Enter into the background session `id`, then closes the attach (the session keeps
 * running: verified live). Rejects when the prompt does not show in time or the attach ends first.
 */
export async function typeCommand(id: string, text: string, deps: TypeDeps = {}): Promise<void> {
  const platform = deps.platform ?? process.platform;
  if (platform === 'win32') throw new CommandUnsupportedError();
  if (!isValidCommand(text)) throw new Error('invalid command');
  const cmd = attachCommand(id, platform, deps);
  const spawn = deps.spawn ?? (nodeSpawn as Spawn);
  const child = spawn(cmd.file, cmd.args, {
    cwd: os.homedir(),
    env: { ...cleanEnv(deps.env ?? process.env), TERM: 'xterm-256color', COLUMNS: '120', LINES: '40' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let exited = false;
  let exitError: Error | null = null;
  const closed = new Promise<void>((resolve) => {
    child.on('error', (e) => {
      exitError = e;
      exited = true;
      resolve();
    });
    child.on('close', () => {
      exited = true;
      resolve();
    });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      let seen = '';
      const timer = setTimeout(() => reject(new Error('the session prompt did not show')), deps.promptTimeoutMs ?? 10_000);
      const onData = (d: Buffer | string) => {
        seen = (seen + String(d)).slice(-4096);
        if (seen.includes('❯')) {
          clearTimeout(timer);
          child.stdout?.off('data', onData);
          resolve();
        }
      };
      child.stdout?.on('data', onData);
      void closed.then(() => {
        clearTimeout(timer);
        reject(exitError ?? new Error(`claude attach ended: ${stripAnsi(seen).trim().slice(0, MAX_ERROR)}`));
      });
    });
    child.stdout?.resume(); // keep draining the screen so the pty never blocks
    await sleep(deps.settleMs ?? 1000);
    if (exited) throw new Error('claude attach ended');
    child.stdin?.write(text);
    await sleep(deps.enterDelayMs ?? 300);
    child.stdin?.write('\r');
    await sleep(deps.afterMs ?? 2000);
  } finally {
    if (!exited) child.kill();
    child.stderr?.resume();
  }
}
