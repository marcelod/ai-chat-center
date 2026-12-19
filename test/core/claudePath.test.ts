import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  absolutePathEntries,
  CLAUDE_SEARCH_EVERY_MS,
  claudeCommand,
  claudeDirs,
  ExecutableLocator,
  isClaudeExecutable,
  isUsableExecutable,
  searchClaude,
  searchScript,
  withClaudeDirs,
  type ExecFs,
} from '../../src/core/claudePath.js';
import { tmpDir } from '../helpers/tmp.js';

// Bug 2026-11-30: the hub started from the launcher icon got the desktop's PATH, without ~/.local/bin, and every
// `claude` it ran failed with ENOENT.
describe.skipIf(process.platform === 'win32')('finding claude', () => {
  it('adds the usual install folders that exist to the end of the PATH, once', () => {
    const home = tmpDir('acc-home-');
    fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(home, '.nvm', 'versions', 'node', 'v22.1.0', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(home, '.nvm', 'versions', 'node', 'v24.2.0', 'bin'), { recursive: true });
    const dirs = claudeDirs(home, 'linux', '/nonexistent/node');
    expect(dirs[0]).toBe(path.join(home, '.local', 'bin'));
    const PATH = withClaudeDirs('/usr/bin:/bin', dirs, 'linux');
    expect(PATH.split(':')).toEqual([
      '/usr/bin',
      '/bin',
      path.join(home, '.local', 'bin'),
      path.join(home, '.nvm', 'versions', 'node', 'v24.2.0', 'bin'), // newest first
      path.join(home, '.nvm', 'versions', 'node', 'v22.1.0', 'bin'),
      ...(fs.existsSync('/usr/local/bin') ? ['/usr/local/bin'] : []),
    ]);
    expect(withClaudeDirs(PATH, dirs, 'linux')).toBe(PATH); // nothing twice
  });

  it('searchClaude on a real folder: the first executable claude on the absolute PATH entries', () => {
    const a = tmpDir('acc-a-');
    const b = tmpDir('acc-b-');
    fs.writeFileSync(path.join(a, 'claude'), '#!/bin/sh\n', { mode: 0o644 }); // not executable
    fs.writeFileSync(path.join(b, 'claude'), '#!/bin/sh\n', { mode: 0o755 });
    expect(searchClaude({ PATH: `${a}:relative:${b}`, platform: 'linux', dirs: [] })?.path).toBe(path.join(b, 'claude'));
    expect(searchClaude({ PATH: a, platform: 'linux', dirs: [] })).toBeNull();
    expect(searchClaude({ PATH: undefined, platform: 'linux', dirs: [] })).toBeNull();
  });
});

// Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): one claude, always by its full path. The file
// system is faked: these run the same on every OS.
describe('resolving claude by its full path', () => {
  /** A fake file system: `files` are executable regular files, `links` point to a file, `noExec` may not run. */
  const fakeFs = (files: string[], o: { links?: Record<string, string>; noExec?: string[]; dirs?: string[] } = {}): ExecFs => ({
    stat: (p) => {
      const t = o.links?.[p] ?? p;
      if (files.includes(t)) return { isFile: () => true };
      if (o.dirs?.includes(t)) return { isFile: () => false };
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    },
    access: (p) => {
      if (o.noExec?.includes(o.links?.[p] ?? p)) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    },
  });

  it('absolute PATH entries first, relative ones ignored, then the install folders', () => {
    const xfs = fakeFs(['/proj/claude', '/proj/node_modules/.bin/claude', '/usr/bin/claude', '/home/u/.local/bin/claude']);
    // `.` and `node_modules/.bin` would resolve inside the project a child runs in: never searched.
    expect(searchClaude({ PATH: '.:node_modules/.bin::/usr/bin', platform: 'linux', dirs: ['/home/u/.local/bin'], fs: xfs })).toEqual({ path: '/usr/bin/claude', source: 'path' });
    expect(searchClaude({ PATH: '.:bin', platform: 'linux', dirs: ['relative', '/home/u/.local/bin'], fs: xfs })).toEqual({
      path: '/home/u/.local/bin/claude',
      source: 'install-folder',
    });
  });

  it('keeps the link, not its target (the native installer updates the target), and skips what may not run', () => {
    const target = '/home/u/.local/share/claude/versions/2.1.339';
    const xfs = fakeFs([target, '/opt/a/claude'], { links: { '/home/u/.local/bin/claude': target }, noExec: ['/opt/a/claude'], dirs: ['/opt/b/claude'] });
    expect(searchClaude({ PATH: '/opt/a:/opt/b:/home/u/.local/bin', platform: 'linux', dirs: [], fs: xfs })?.path).toBe('/home/u/.local/bin/claude');
  });

  it('a running session is the last resort, and only an executable that is Claude Code', () => {
    const native = '/home/u/.local/share/claude/versions/2.1.339';
    const xfs = fakeFs([native, '/usr/bin/node', '/home/u/.local/bin/claude']);
    const exes: Record<number, string> = { 10: '/usr/bin/node', 11: native };
    const o = { PATH: '/usr/bin', platform: 'linux' as const, dirs: [], fs: xfs, exeOf: (pid: number) => exes[pid] ?? null };
    // An npm install runs under node: never taken for claude (nor a pid reused by another program).
    expect(searchClaude({ ...o, livePids: () => [10] })).toBeNull();
    expect(searchClaude({ ...o, livePids: () => [10, 11] })).toEqual({ path: native, source: 'running-session' });
    // Found on the PATH or in a folder, the running session is not even asked.
    let asked = false;
    expect(searchClaude({ ...o, dirs: ['/home/u/.local/bin'], livePids: () => ((asked = true), [11]) })?.source).toBe('install-folder');
    expect(asked).toBe(false);
    expect(isClaudeExecutable('/usr/local/bin/claude', 'linux')).toBe(true);
    expect(isClaudeExecutable('/opt/x/versions/2.1.339', 'linux')).toBe(false);
  });

  it('not found anywhere is null: never the bare name', () => {
    expect(searchClaude({ PATH: '/usr/bin:.', platform: 'linux', dirs: ['/home/u/.local/bin'], fs: fakeFs([]), livePids: () => [], exeOf: () => null })).toBeNull();
  });

  it('Windows: the PATH order, claude.exe before claude.cmd in one folder; a .cmd whose path cmd.exe expands is skipped', () => {
    const exe = 'C:\\Users\\u\\.local\\bin\\claude.exe';
    const cmd = 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
    const xfs = fakeFs([exe, cmd, 'C:\\p%x%\\claude.cmd', 'C:\\a!b\\claude.cmd', 'C:\\J (W) & Co\\claude.cmd', 'C:\\q%x%\\claude.exe']);
    expect(searchClaude({ PATH: 'C:\\Users\\u\\AppData\\Roaming\\npm;C:\\Users\\u\\.local\\bin', platform: 'win32', dirs: [], fs: xfs })?.path).toBe(cmd);
    expect(searchClaude({ PATH: '.;C:\\Users\\u\\.local\\bin;C:\\Users\\u\\AppData\\Roaming\\npm', platform: 'win32', dirs: [], fs: xfs })?.path).toBe(exe);
    expect(searchClaude({ PATH: 'C:\\p%x%;C:\\a!b', platform: 'win32', dirs: [], fs: xfs })).toBeNull();
    // Inside the quoted word of `cmd /d /s /c "…"`, & ( ) are literal; a claude.exe runs with no shell at all.
    expect(searchClaude({ PATH: 'C:\\J (W) & Co', platform: 'win32', dirs: [], fs: xfs })?.path).toBe('C:\\J (W) & Co\\claude.cmd');
    expect(searchClaude({ PATH: 'C:\\q%x%', platform: 'win32', dirs: [], fs: xfs })?.path).toBe('C:\\q%x%\\claude.exe');
    // A space is fine: the path is quoted as one word.
    expect(isUsableExecutable('C:\\Users\\Nome Sobrenome\\AppData\\Roaming\\npm\\claude.cmd', 'win32', fakeFs(['C:\\Users\\Nome Sobrenome\\AppData\\Roaming\\npm\\claude.cmd']))).toBe(true);
  });

  it('kept in memory, checked before each use, searched again at once when gone, at most every 5 min while missing', () => {
    let t = 0;
    let found: string | null = '/a/claude';
    let searches = 0;
    let usable = true;
    const notes: (string | null)[] = [];
    const loc = new ExecutableLocator(
      () => (searches++, found ? { path: found } : null),
      () => usable,
      () => t,
      (r) => notes.push(r?.path ?? null),
    );
    expect(loc.get()).toBe('/a/claude');
    expect(loc.get()).toBe('/a/claude');
    expect(searches).toBe(1);
    // Gone (an update moved it): a new search at once.
    usable = false;
    found = null;
    expect(loc.get()).toBeNull();
    expect(searches).toBe(2);
    t = CLAUDE_SEARCH_EVERY_MS - 1;
    expect(loc.get()).toBeNull();
    expect(searches).toBe(2);
    // Installed meanwhile: found at the next search, 5 min after the miss.
    found = '/b/claude';
    usable = true;
    t = CLAUDE_SEARCH_EVERY_MS;
    expect(loc.get()).toBe('/b/claude');
    expect(searches).toBe(3);
    expect(notes).toEqual(['/a/claude', null, '/b/claude']);
  });

  it('script: only absolute PATH entries, then /usr/bin and /bin; none on Windows', () => {
    expect(searchScript('.:bin:/opt/u/bin', 'linux', fakeFs(['bin/script', '/usr/bin/script']))).toBe('/usr/bin/script');
    expect(searchScript('/opt/u/bin', 'linux', fakeFs(['/opt/u/bin/script', '/usr/bin/script']))).toBe('/opt/u/bin/script');
    expect(searchScript('/x', 'linux', fakeFs(['/bin/script']))).toBe('/bin/script');
    expect(searchScript('/x', 'linux', fakeFs([]))).toBeNull();
    expect(searchScript('C:\\x', 'win32', fakeFs([]))).toBeNull();
  });

  it('absolutePathEntries drops the empty and relative entries and says which', () => {
    expect(absolutePathEntries('.:/usr/bin::node_modules/.bin:/bin:', 'linux')).toEqual({ PATH: '/usr/bin:/bin', dropped: ['.', 'node_modules/.bin'] });
    expect(absolutePathEntries('C:\\bin;.;bin;D:\\x', 'win32')).toEqual({ PATH: 'C:\\bin;D:\\x', dropped: ['.', 'bin'] });
    expect(absolutePathEntries(undefined, 'linux')).toEqual({ PATH: '', dropped: [] });
  });

  it('claudeCommand: the file itself with no shell, except a Windows .cmd: one line for %SystemRoot% cmd.exe', () => {
    expect(claudeCommand('/u/bin/claude', ['agents', '--json'], 'linux')).toEqual({ file: '/u/bin/claude', args: ['agents', '--json'], shell: false });
    const exe = 'C:\\Users\\Nome Sobrenome\\.local\\bin\\claude.exe';
    expect(claudeCommand(exe, ['agents'], 'win32', {})).toEqual({ file: exe, args: ['agents'], shell: false });
    const cmd = 'C:\\Users\\Nome Sobrenome\\AppData\\Roaming\\npm\\claude.cmd';
    expect(claudeCommand(cmd, ['--bg', '-n', 'meu nome', ''], 'win32', { SystemRoot: 'C:\\Windows', ComSpec: 'C:\\evil\\cmd.exe' })).toEqual({
      file: `"${cmd}" --bg -n "meu nome" ""`,
      args: [],
      shell: 'C:\\Windows\\System32\\cmd.exe',
    });
    expect(() => claudeCommand(cmd, [], 'win32', {})).toThrow(/SystemRoot/);
  });
});
