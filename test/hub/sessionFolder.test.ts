import { describe, expect, it } from 'vitest';
import { mainCheckoutOf, resumeFolder, walkBackToCheckout } from '../../src/hub/sessionFolder.js';

// Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): the folder a session runs in when the registered
// one is gone. The file system is faked.
const exists = (...dirs: string[]) => async (p: string) => dirs.includes(p);

describe('mainCheckoutOf', () => {
  it('a path inside <repo>/.claude/worktrees/<name> gives <repo>; anything else null', () => {
    expect(mainCheckoutOf('/r/.claude/worktrees/w', 'linux')).toBe('/r');
    expect(mainCheckoutOf('/r/.claude/worktrees/w/src/a', 'linux')).toBe('/r');
    expect(mainCheckoutOf('/r/.claude/worktrees/a/.claude/worktrees/b', 'linux')).toBe('/r/.claude/worktrees/a');
    expect(mainCheckoutOf('/.claude/worktrees/w', 'linux')).toBe('/');
    expect(mainCheckoutOf('/r/.claude/worktrees', 'linux')).toBeNull();
    expect(mainCheckoutOf('/r/src', 'linux')).toBeNull();
    expect(mainCheckoutOf('r/.claude/worktrees/w', 'linux')).toBeNull();
    expect(mainCheckoutOf('C:\\Users\\u\\r\\.claude\\worktrees\\w', 'win32')).toBe('C:\\Users\\u\\r');
    expect(mainCheckoutOf('C:\\.claude\\worktrees\\w', 'win32')).toBe('C:\\');
    expect(mainCheckoutOf('C:\\repo\\.claude\\worktrees\\a\\.claude\\worktrees\\b\\src', 'win32')).toBe('C:\\repo\\.claude\\worktrees\\a');
    // Claude Code reports Windows folders with backslashes; one written with forward slashes still gives a real folder.
    expect(mainCheckoutOf('C:/repo/.claude/worktrees/w', 'win32')).toBe('C:\\repo');
    expect(mainCheckoutOf('\\\\srv\\share\\repo\\.claude\\worktrees\\w', 'win32')).toBe('\\\\srv\\share\\repo');
    expect(mainCheckoutOf('repo\\.claude\\worktrees\\w', 'win32')).toBeNull();
  });
});

describe('walkBackToCheckout', () => {
  it('the first existing checkout walking out of nested worktrees, never the home folder', async () => {
    const p = '/r/.claude/worktrees/a/.claude/worktrees/b/x';
    expect(await walkBackToCheckout(p, exists('/r/.claude/worktrees/a', '/r'), '/h', 'linux')).toBe('/r/.claude/worktrees/a');
    expect(await walkBackToCheckout(p, exists('/r'), '/h', 'linux')).toBe('/r');
    expect(await walkBackToCheckout(p, exists(), '/h', 'linux')).toBeNull();
    expect(await walkBackToCheckout('/h/.claude/worktrees/w', exists('/h'), '/h', 'linux')).toBeNull();
  });
  it('Windows paths: C:\\repo\\.claude\\worktrees\\w gives C:\\repo; the home folder in any letter case is skipped', async () => {
    const p = 'C:\\repo\\.claude\\worktrees\\a\\.claude\\worktrees\\b';
    expect(await walkBackToCheckout('C:\\repo\\.claude\\worktrees\\w', exists('C:\\repo'), 'C:\\Users\\h', 'win32')).toBe('C:\\repo');
    expect(await walkBackToCheckout(p, exists('C:\\repo'), 'C:\\Users\\h', 'win32')).toBe('C:\\repo');
    expect(await walkBackToCheckout(p, exists('C:\\repo\\.claude\\worktrees\\a', 'C:\\repo'), 'C:\\Users\\h', 'win32')).toBe('C:\\repo\\.claude\\worktrees\\a');
    expect(await walkBackToCheckout('C:\\Users\\h\\.claude\\worktrees\\w', exists('C:\\Users\\h'), 'c:\\users\\H', 'win32')).toBeNull();
  });
});

describe('resumeFolder', () => {
  const o = (...dirs: string[]) => ({ isDir: exists(...dirs), home: '/h', platform: 'linux' as const });
  it('the registered folder when it exists (the transcript is not even read)', async () => {
    let read = false;
    expect(await resumeFolder('/r/.claude/worktrees/w', async () => ((read = true), '/r'), o('/r/.claude/worktrees/w', '/r'))).toEqual({
      cwd: '/r/.claude/worktrees/w',
      from: 'registered',
    });
    expect(read).toBe(false);
  });
  it("then the folder of the transcript's last line, then the main checkout of either", async () => {
    expect(await resumeFolder('/r/.claude/worktrees/w', async () => '/r', o('/r'))).toEqual({ cwd: '/r', from: 'transcript' });
    expect(await resumeFolder('/r/.claude/worktrees/w', async () => '/r/.claude/worktrees/v', o('/r'))).toEqual({ cwd: '/r', from: 'main-checkout' });
    expect(await resumeFolder('/gone', async () => '/q/.claude/worktrees/v', o('/q'))).toEqual({ cwd: '/q', from: 'main-checkout' });
    expect(await resumeFolder('/gone', async () => undefined, o('/r'))).toBeNull();
  });
  it('never the home folder, nor a relative folder, from the transcript', async () => {
    expect(await resumeFolder('/gone', async () => '/h', o('/h'))).toBeNull();
    expect(await resumeFolder('/gone', async () => 'rel', o('rel'))).toBeNull();
    // The home folder as the registered one is the session's own choice.
    expect(await resumeFolder('/h', async () => undefined, o('/h'))).toEqual({ cwd: '/h', from: 'registered' });
  });
  it('Windows: the transcript folder, then the main checkout, with Windows paths', async () => {
    const w = { isDir: exists('C:\\repo'), home: 'C:\\Users\\h', platform: 'win32' as const };
    expect(await resumeFolder('C:\\repo\\.claude\\worktrees\\w', async () => 'C:\\repo', w)).toEqual({ cwd: 'C:\\repo', from: 'transcript' });
    expect(await resumeFolder('C:\\repo\\.claude\\worktrees\\w', async () => 'C:\\repo\\.claude\\worktrees\\v', w)).toEqual({ cwd: 'C:\\repo', from: 'main-checkout' });
    expect(await resumeFolder('C:\\gone', async () => 'C:\\Users\\h', { ...w, isDir: exists('C:\\Users\\h') })).toBeNull();
  });
  it('a transcript that cannot be read counts as none', async () => {
    expect(await resumeFolder('/r/.claude/worktrees/w', () => Promise.reject(new Error('EACCES')), o('/r'))).toEqual({ cwd: '/r', from: 'main-checkout' });
  });
});
