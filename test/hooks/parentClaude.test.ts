import { describe, expect, it } from 'vitest';
import { createClaudeProcessCheck, isClaudeArgv, macPsArgv, parentClaudePid } from '../../src/hooks/parentClaude.js';

describe('parentClaudePid', () => {
  it('recognizes the claude binary and node running the npm package', () => {
    expect(isClaudeArgv(['claude'])).toBe(true);
    expect(isClaudeArgv(['/home/u/.local/bin/claude', '--resume'])).toBe(true);
    expect(isClaudeArgv(['node', '/usr/lib/node_modules/@anthropic-ai/claude-code/cli.js'])).toBe(true);
    expect(isClaudeArgv(['node', '/x/vitest.mjs'])).toBe(false);
    expect(isClaudeArgv(['/bin/sh', '-c', 'claude'])).toBe(false);
    expect(isClaudeArgv([])).toBe(false);
  });
  it('returns the parent only when it is claude; never on Windows or for init', () => {
    expect(parentClaudePid(42, 'linux', () => ['claude', ''])).toBe(42);
    expect(parentClaudePid(42, 'darwin', () => ['node', '/x/@anthropic-ai/claude-code/cli.js'])).toBe(42);
    expect(parentClaudePid(42, 'linux', () => ['/bin/sh'])).toBeNull();
    expect(parentClaudePid(42, 'linux', () => null)).toBeNull();
    expect(parentClaudePid(42, 'win32', () => ['claude'])).toBeNull();
    expect(parentClaudePid(1, 'linux', () => ['claude'])).toBeNull();
  });
});

describe('createClaudeProcessCheck', () => {
  it('is true only while the pid runs claude, and caches the answer for the ttl', () => {
    let argv: string[] | null = ['claude'];
    let reads = 0;
    let t = 0;
    const check = createClaudeProcessCheck('linux', () => (reads++, argv), () => t, 10_000);
    expect(check(42)).toBe(true);
    argv = ['/usr/bin/python3', 'server.py']; // pid reused by another program
    expect(check(42)).toBe(true); // cached
    t += 10_000;
    expect(check(42)).toBe(false);
    argv = null; // gone
    t += 10_000;
    expect(check(42)).toBe(false);
    expect(reads).toBe(3);
  });
  it('never on Windows or for init', () => {
    expect(createClaudeProcessCheck('win32', () => ['claude'])(42)).toBe(false);
    expect(createClaudeProcessCheck('linux', () => ['claude'])(1)).toBe(false);
  });
});

// Review 2026-11-27 (macOS): `ps -o args=` is one line, so a path with a space was cut into words.
describe('macPsArgv', () => {
  it('keeps a claude path with a space whole, taking the executable from ps -o comm=', () => {
    const argv = macPsArgv('/Users/a b/My Tools/claude\n', '/Users/a b/My Tools/claude --resume x\n');
    expect(argv[0]).toBe('/Users/a b/My Tools/claude');
    expect(isClaudeArgv(argv)).toBe(true);
  });
  it('node running the npm package from a folder with a space', () => {
    const argv = macPsArgv('/usr/local/bin/node', 'node /Users/a b/.npm-global/lib/node_modules/@anthropic-ai/claude-code/cli.js --bg');
    expect(isClaudeArgv(argv)).toBe(true);
  });
  it('still tells other programs apart', () => {
    expect(isClaudeArgv(macPsArgv('/usr/bin/vim', 'vim /tmp/claude'))).toBe(false);
    expect(isClaudeArgv(macPsArgv('/usr/local/bin/node', 'node /x/vitest.mjs'))).toBe(false);
    expect(isClaudeArgv(macPsArgv('/bin/sh', '/bin/sh -c claude'))).toBe(false);
  });
});
