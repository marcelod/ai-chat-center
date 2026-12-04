// The claude process from the hook's parent: a fallback for sessions `claude agents` does not list.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** True when argv belongs to Claude Code: the `claude` binary, or Node running its npm package. */
export function isClaudeArgv(argv: string[]): boolean {
  const base = (s: string) => s.split(/[\\/]/).pop() ?? '';
  if (/^claude(\.exe)?$/i.test(base(argv[0] ?? ''))) return true;
  return /^node(\.exe)?$/i.test(base(argv[0] ?? '')) && /[\\/]@anthropic-ai[\\/]claude-code[\\/]/.test(argv[1] ?? '');
}

/**
 * Fallback when `claude agents` does not list the session (Claude Code did not write its entry): hooks run
 * in exec form, so the hook's parent is the claude process itself. Its argv is checked first (Linux reads
 * /proc, macOS asks ps); anything else, or Windows, gives null: a wrong pid is worse than none.
 */
export function parentClaudePid(
  ppid: number = process.ppid,
  platform: NodeJS.Platform = process.platform,
  readArgv: (pid: number) => string[] | null = (p) => readProcessArgv(p, platform),
): number | null {
  if (!Number.isInteger(ppid) || ppid <= 1 || platform === 'win32') return null;
  const argv = readArgv(ppid);
  return argv && isClaudeArgv(argv) ? ppid : null;
}

/**
 * argv from `ps` on macOS, which has no /proc: `args=` is one line with the words joined by spaces, so a path
 * with a space (`/Users/a b/claude`) cannot be split back. The executable comes from `comm=` (the full path on
 * macOS) instead; the rest of the line stays one item, so a script path with a space is kept whole too.
 */
export function macPsArgv(comm: string, args: string): string[] {
  const exe = comm.trim();
  const line = args.trim();
  // argv[0] as typed (`node`, `claude`) when it is not the full path that comm= shows.
  const rest = exe && line.startsWith(exe) ? line.slice(exe.length).trim() : line.replace(/^\S+\s*/, '');
  return rest ? [exe, rest] : [exe];
}

function readProcessArgv(pid: number, platform: NodeJS.Platform): string[] | null {
  try {
    if (platform === 'linux') {
      return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
    }
    const ps = (field: string) => execFileSync('ps', ['-o', field, '-p', String(pid)], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] });
    const comm = ps('comm=');
    if (!comm.trim()) return null;
    return macPsArgv(comm, ps('args='));
  } catch {
    return null;
  }
}

/**
 * True when `pid` runs and is still Claude Code. The hub keeps an unlisted session alive on its pid
 * (provider.shouldMarkExited); after claude exits the system may give that pid to another program, which
 * must not keep the session "connected" forever. Answers are cached a few seconds (macOS runs `ps`).
 */
export function createClaudeProcessCheck(
  platform: NodeJS.Platform = process.platform,
  readArgv: (pid: number) => string[] | null = (p) => readProcessArgv(p, platform),
  now: () => number = Date.now,
  ttlMs = 10_000,
): (pid: number) => boolean {
  const cache = new Map<number, { at: number; ok: boolean }>();
  return (pid) => {
    if (!Number.isInteger(pid) || pid <= 1 || platform === 'win32') return false;
    const t = now();
    const hit = cache.get(pid);
    if (hit && t - hit.at < ttlMs) return hit.ok;
    const argv = readArgv(pid);
    const ok = argv !== null && isClaudeArgv(argv);
    if (cache.size > 256) cache.clear();
    cache.set(pid, { at: t, ok });
    return ok;
  };
}
