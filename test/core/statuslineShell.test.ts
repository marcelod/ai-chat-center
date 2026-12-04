import { describe, it, expect } from 'vitest';
import { findGitBash, originalStatuslineSpawn } from '../../src/core/statuslineShell.js';

// Review 2026-11-27 (Windows): Claude Code runs status line commands through Git Bash, but the wrapper ran the
// user's original one through cmd.exe (`shell: true`), so `~/.claude/statusline.sh` and friends broke.
describe('findGitBash', () => {
  const has = (...files: string[]) => (p: string) => files.map((f) => f.toLowerCase()).includes(p.toLowerCase());

  it('takes CLAUDE_CODE_GIT_BASH_PATH first, when it is an absolute path that exists', () => {
    const env = { CLAUDE_CODE_GIT_BASH_PATH: 'D:\\Tools\\Git\\bin\\bash.exe' };
    expect(findGitBash(env, has('D:\\Tools\\Git\\bin\\bash.exe', 'C:\\Program Files\\Git\\bin\\bash.exe'))).toBe('D:\\Tools\\Git\\bin\\bash.exe');
    expect(findGitBash({ CLAUDE_CODE_GIT_BASH_PATH: 'bash.exe' }, has('bash.exe', 'C:\\Program Files\\Git\\bin\\bash.exe'))).toBe('C:\\Program Files\\Git\\bin\\bash.exe');
  });

  it('then the usual install folders', () => {
    expect(findGitBash({}, has('C:\\Program Files\\Git\\bin\\bash.exe'))).toBe('C:\\Program Files\\Git\\bin\\bash.exe');
    expect(findGitBash({}, has('C:\\Program Files (x86)\\Git\\bin\\bash.exe'))).toBe('C:\\Program Files (x86)\\Git\\bin\\bash.exe');
  });

  it('then next to a git.exe on an absolute PATH entry (Git\\cmd or Git\\mingw64\\bin)', () => {
    const env = { PATH: 'relative\\dir;E:\\Git\\cmd' };
    expect(findGitBash(env, has('E:\\Git\\cmd\\git.exe', 'E:\\Git\\bin\\bash.exe'))).toBe('E:\\Git\\bin\\bash.exe');
    const env2 = { Path: 'F:\\G\\mingw64\\bin' };
    expect(findGitBash(env2, has('F:\\G\\mingw64\\bin\\git.exe', 'F:\\G\\bin\\bash.exe'))).toBe('F:\\G\\bin\\bash.exe');
    expect(findGitBash({ PATH: 'relative\\dir' }, has('relative\\dir\\git.exe', 'relative\\bin\\bash.exe'))).toBeNull();
    expect(findGitBash({}, has())).toBeNull();
  });
});

describe('originalStatuslineSpawn', () => {
  const bash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  it('Windows with Git Bash: bash -c <command>, no shell', () => {
    expect(originalStatuslineSpawn('~/.claude/statusline.sh', 'win32', {}, (p) => p === bash)).toEqual({
      file: bash,
      args: ['-c', '~/.claude/statusline.sh'],
      shell: false,
    });
  });
  // Claude Code: "Git Bash wasn't found, so the StatusLine ran in PowerShell"; `shell: "powershell"` asks for it.
  const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  it('Windows without Git Bash, or a status line marked shell: powershell: Windows PowerShell -Command', () => {
    const env = { SystemRoot: 'C:\\Windows' };
    expect(originalStatuslineSpawn('Get-Date', 'win32', env, (p) => p === ps)).toEqual({ file: ps, args: ['-NoProfile', '-Command', 'Get-Date'], shell: false });
    expect(originalStatuslineSpawn('Get-Date', 'win32', env, (p) => p === ps || p === bash, 'powershell')).toEqual({
      file: ps,
      args: ['-NoProfile', '-Command', 'Get-Date'],
      shell: false,
    });
  });
  it('Windows with neither, and every other system: the system shell, as before', () => {
    expect(originalStatuslineSpawn('mine.cmd', 'win32', {}, () => false)).toEqual({ file: 'mine.cmd', args: [], shell: true });
    expect(originalStatuslineSpawn('~/s.sh', 'linux', {}, () => true)).toEqual({ file: '~/s.sh', args: [], shell: true });
    expect(originalStatuslineSpawn('~/s.sh', 'darwin', {}, () => true)).toEqual({ file: '~/s.sh', args: [], shell: true });
  });
});
