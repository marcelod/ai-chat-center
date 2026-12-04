import { describe, it, expect } from 'vitest';
import { configDirOf, knownFolders, sameFolder } from '../../src/hub/folders.js';
import type { Registration } from '../../src/core/registry.js';

const reg = (cwd: string, at: string, configDir?: string) =>
  ({ sessionId: at, cwd, connectedAt: at, transcriptPath: '', pid: null, ...(configDir ? { configDir } : {}) }) as unknown as Registration;
const yes = async () => true;

describe('knownFolders', () => {
  it('lists c:\\x and C:\\x once on Windows, with the most recent spelling', async () => {
    const regs = [reg('c:\\work\\app', '2026-12-01T00:00:00Z'), reg('C:\\Work\\App', '2026-12-02T00:00:00Z'), reg('D:\\other', '2026-11-30T00:00:00Z')];
    const out = await knownFolders(regs, null, yes, async () => false, 'win32');
    expect(out.map((f) => f.cwd)).toEqual(['C:\\Work\\App', 'D:\\other']);
    expect(out[0].lastUsed).toBe('2026-12-02T00:00:00Z');
  });

  it('keeps folders that differ only in case apart on Linux', async () => {
    const regs = [reg('/home/a/App', '2026-12-01T00:00:00Z'), reg('/home/a/app', '2026-12-02T00:00:00Z')];
    const out = await knownFolders(regs, null, yes, async () => false, 'linux');
    expect(out.map((f) => f.cwd)).toEqual(['/home/a/app', '/home/a/App']);
  });
});

describe('sameFolder and configDirOf', () => {
  it('compare without case on Windows only', () => {
    expect(sameFolder('C:\\Work', 'c:\\work', 'win32')).toBe(true);
    expect(sameFolder('/a/B', '/a/b', 'linux')).toBe(false);
    const regs = [reg('c:\\work', '2026-12-01T00:00:00Z', 'C:\\Users\\me\\.claude-alt')];
    expect(configDirOf(regs, 'C:\\Work', 'win32')).toBe('C:\\Users\\me\\.claude-alt');
    expect(configDirOf(regs, 'C:\\Work', 'linux')).toBeUndefined();
  });
});
