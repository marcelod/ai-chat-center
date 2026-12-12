// The no-prompt git runner of the new version notice (spec docs/superpowers/specs/2026-12-10-new-version-notice-design.md,
// "No-prompt git runner"). The hub runs git unattended, so git must never ask for anything, never run a hook and
// never outlive its time limit: no terminal (detached, stdin closed), no askpass program that could open a window,
// ssh in batch mode unless the person set their own ssh command, an empty hooks folder, and the whole process group
// killed on timeout (git's children, such as git-remote-https or ssh, included). Credential helpers stay: a private
// repository needs them, and the non-interactive ones answer silently. Nothing here logs or writes to stderr.
import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../../core/paths.js';
import { DIR_MODE } from '../../core/fsAtomic.js';

export type GitRun = { code: number; stdout: string; stderr: string };
export type RunGit = (args: string[], opts: { cwd: string; timeoutMs: number }) => Promise<GitRun | { error: 'timeout' | 'missing' }>;

/** Most git prints for the commands used here is a few lines; anything past this is dropped. */
export const OUTPUT_CAP = 64 * 1024;
/** Short limit for the `core.sshCommand` lookup that precedes a network command. */
const CONFIG_TIMEOUT_MS = 5_000;
/** The commands that may reach a remote (and so may start ssh). */
const NETWORK_COMMANDS = new Set(['fetch', 'ls-remote', 'pull', 'clone', 'push']);
/** Variables that would point git at another repository than `cwd` (set when the hub runs under a git hook). */
const REPO_ENV = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_PREFIX'];

export const BATCH_SSH = 'ssh -o BatchMode=yes -o ConnectTimeout=15';

// --- argument validation -------------------------------------------------------------------------------------

/** A remote or branch name read from git: plain characters, no `..`, no leading `-`, no empty path segment. */
export function isSafeRefName(s: unknown): s is string {
  return (
    typeof s === 'string' &&
    /^[A-Za-z0-9._/-]+$/.test(s) &&
    !s.includes('..') &&
    !s.startsWith('-') &&
    !s.startsWith('/') &&
    !s.endsWith('/') &&
    !s.includes('//') &&
    !s.endsWith('.lock')
  );
}

/** A full commit id (SHA-1 or SHA-256). */
export function isCommitHash(s: unknown): s is string {
  return typeof s === 'string' && /^[0-9a-f]{40,64}$/.test(s);
}

/** A released plugin version: `major.minor.patch`, digits only. */
export function isPlainVersion(s: unknown): s is string {
  return typeof s === 'string' && /^\d+\.\d+\.\d+$/.test(s);
}

/** A path inside the repository, `/`-separated, for `<commit>:<path>`; null when it leaves the repository. */
export function repoRelativePath(top: string, target: string): string | null {
  const rel = path.relative(top, target);
  if (path.isAbsolute(rel) || rel === '..' || rel.startsWith(`..${path.sep}`)) return null;
  const posix = rel.split(path.sep).join('/');
  if (posix.split('/').some((seg) => seg === '..') || posix.includes('\0')) return null;
  return posix;
}

/** Removes the user info (`user:password@`, `token@`) from any URL in `text`. */
export function stripUserInfo(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s@]*@/gi, '$1');
}

// --- environment ---------------------------------------------------------------------------------------------

/** The folder with no hooks that `core.hooksPath` points to. */
export function emptyHooksDir(): string {
  return path.join(paths().home, 'git-no-hooks');
}

/** The askpass program that always fails (Windows has no /bin/false). */
function failingAskpass(platform: NodeJS.Platform): string {
  return platform === 'win32' ? path.join(paths().home, 'git-askpass-fail.cmd') : '/bin/false';
}

/**
 * The environment git runs with: the hub's own, without `SSH_ASKPASS` and the variables that would redirect git to
 * another repository, plus the no-prompt settings. `batchSsh`: set `GIT_SSH_COMMAND` to the batch-mode ssh (only
 * when the person has no ssh command of their own; the caller decides).
 */
export function gitEnv(base: NodeJS.ProcessEnv, platform: NodeJS.Platform, batchSsh: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  delete env.SSH_ASKPASS;
  for (const k of REPO_ENV) delete env[k];
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_ASKPASS = failingAskpass(platform);
  env.SSH_ASKPASS_REQUIRE = 'never';
  env.GCM_INTERACTIVE = 'never';
  env.GIT_MERGE_AUTOEDIT = 'no';
  env.LC_ALL = 'C';
  if (batchSsh) env.GIT_SSH_COMMAND = BATCH_SSH;
  return env;
}

/** Whether the environment already names an ssh command (then the person's own command stays). */
export function envHasSshCommand(env: NodeJS.ProcessEnv): boolean {
  return Boolean(env.GIT_SSH_COMMAND || env.GIT_SSH);
}

/** The `-c` options every run starts with. */
export function gitConfigArgs(hooksDir: string): string[] {
  return ['-c', `core.hooksPath=${hooksDir}`, '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'fetch.recurseSubmodules=false'];
}

/** The git subcommand in `args` (the first argument that is not an option). */
function subcommand(args: string[]): string | undefined {
  return args.find((a) => !a.startsWith('-'));
}

// --- runner --------------------------------------------------------------------------------------------------

export type Spawn = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;

export interface RunnerDeps {
  spawn?: Spawn;
  /** Kills the process group of `pid` (default: `kill -pid` with SIGKILL, `taskkill /T /F` on Windows). */
  killGroup?: (pid: number) => void;
  env?: () => NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  /** Creates the empty hooks folder and the Windows askpass script (default: under the state folder). */
  prepare?: () => Promise<string>;
}

function defaultKillGroup(platform: NodeJS.Platform, spawn: Spawn): (pid: number) => void {
  return (pid) => {
    try {
      if (platform === 'win32') {
        const k = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, shell: false });
        k.on('error', () => {});
      } else {
        process.kill(-pid, 'SIGKILL');
      }
    } catch {
      /* already gone */
    }
  };
}

async function defaultPrepare(platform: NodeJS.Platform): Promise<string> {
  const dir = emptyHooksDir();
  await fs.mkdir(dir, { recursive: true, mode: DIR_MODE });
  if (platform === 'win32') {
    const askpass = failingAskpass(platform);
    await fs.writeFile(askpass, '@exit /b 1\r\n', { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'EEXIST') throw e;
    });
  }
  return dir;
}

/** One git process: spawned without a shell in its own process group, output capped, killed on timeout. */
function spawnGit(
  args: string[],
  opts: { cwd: string; timeoutMs: number; env: NodeJS.ProcessEnv },
  spawn: Spawn,
  killGroup: (pid: number) => void,
): Promise<GitRun | { error: 'timeout' | 'missing' }> {
  return new Promise((resolve) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const done = (r: GitRun | { error: 'timeout' | 'missing' }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    let child: ChildProcess;
    try {
      child = spawn('git', args, {
        cwd: opts.cwd,
        env: opts.env,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
        windowsHide: true,
      });
    } catch {
      done({ error: 'missing' });
      return;
    }
    const out = { stdout: '', stderr: '' };
    const collect = (key: 'stdout' | 'stderr') => (chunk: Buffer | string) => {
      if (out[key].length >= OUTPUT_CAP) return;
      out[key] = (out[key] + chunk.toString()).slice(0, OUTPUT_CAP);
    };
    child.stdout?.on('data', collect('stdout'));
    child.stderr?.on('data', collect('stderr'));
    timer = setTimeout(() => {
      if (child.pid !== undefined) killGroup(child.pid);
      else child.kill('SIGKILL');
      done({ error: 'timeout' });
    }, opts.timeoutMs);
    child.on('error', () => done({ error: 'missing' }));
    child.on('close', (code) => done({ code: code ?? -1, stdout: out.stdout, stderr: out.stderr }));
  });
}

/** A runner with injected process functions (tests); `runGit` is the real one. */
export function makeRunGit(deps: RunnerDeps = {}): RunGit {
  const platform = deps.platform ?? process.platform;
  const spawn = deps.spawn ?? (nodeSpawn as Spawn);
  const killGroup = deps.killGroup ?? defaultKillGroup(platform, spawn);
  const prepare = deps.prepare ?? (() => defaultPrepare(platform));
  return async (args, opts) => {
    let hooksDir: string;
    try {
      hooksDir = await prepare();
    } catch {
      // Without the empty hooks folder a hook could run: do not run git.
      return { error: 'missing' };
    }
    const base = deps.env ? deps.env() : process.env;
    let batchSsh = false;
    if (NETWORK_COMMANDS.has(subcommand(args) ?? '') && !envHasSshCommand(base)) {
      // The person's `core.sshCommand` (repository or global) wins over the batch-mode default.
      const r = await spawnGit(
        [...gitConfigArgs(hooksDir), 'config', '--get', 'core.sshCommand'],
        { cwd: opts.cwd, timeoutMs: CONFIG_TIMEOUT_MS, env: gitEnv(base, platform, false) },
        spawn,
        killGroup,
      );
      if ('error' in r && r.error === 'missing') return r;
      batchSsh = !('code' in r && r.code === 0 && r.stdout.trim() !== '');
    }
    return spawnGit([...gitConfigArgs(hooksDir), ...args], { cwd: opts.cwd, timeoutMs: opts.timeoutMs, env: gitEnv(base, platform, batchSsh) }, spawn, killGroup);
  };
}

export const runGit: RunGit = makeRunGit();
