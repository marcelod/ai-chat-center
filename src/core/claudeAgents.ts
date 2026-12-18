import { execFile } from 'node:child_process';
import os from 'node:os';
import { claudeCommand, resolveClaude, type ClaudeResolver } from './claudePath.js';

/**
 * Runs `claude agents --json` and returns its stdout. Shared by the hub (live status) and the
 * hooks (pid lookup). windowsHide: no console window flashes on Windows. cwd: the home folder, never
 * the project the hook runs in.
 *
 * `claude` goes by its full path (resolveClaude), never by name. When it is found nowhere the promise rejects
 * with an ENOENT error, as a missing command did before: the hub's lookup reads that as "claude not found"
 * (status.loggedLiveLookup). On Windows a `claude.cmd` still needs cmd.exe: the command line is passed as ONE
 * string with no args array (claudeCommand): Node 24 prints a DEP0190 warning on stderr for args combined with
 * a shell, and a waiter's stderr is the very text Claude receives. The line is constant, so nothing needs escaping.
 */
export function runClaudeAgentsJson(platform: NodeJS.Platform = process.platform, all = false, claude: ClaudeResolver = resolveClaude): Promise<string> {
  const win = platform === 'win32';
  // `--all`: also the background sessions that are no longer running (stopped or finished).
  const argv = all ? ['agents', '--json', '--all'] : ['agents', '--json'];
  return new Promise((resolve, reject) => {
    const exe = claude();
    if (!exe) return reject(Object.assign(new Error('claude not found'), { code: 'ENOENT' }));
    let c: ReturnType<typeof claudeCommand>;
    try {
      c = claudeCommand(exe, argv, platform);
    } catch (e) {
      return reject(e);
    }
    execFile(
      c.file,
      c.args,
      {
        cwd: os.homedir(),
        // Windows: never a claude.cmd from the current folder, even in what cmd.exe runs (see bgSessions.runClaude).
        ...(win ? { env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' } } : {}),
        shell: c.shell,
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 10 * 1024 * 1024,
      },
      (err, stdout) => (err ? reject(err) : resolve(String(stdout))),
    );
  });
}
