import { describe, it, expect, vi } from 'vitest';

const execFile = vi.fn();
vi.mock('node:child_process', () => ({ execFile: (...a: unknown[]) => execFile(...a) }));

const CL = '/home/u/.local/bin/claude';
const WCMD = 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
const WEXE = 'C:\\Users\\u\\.local\\bin\\claude.exe';

describe('runClaudeAgentsJson', () => {
  // Audit SEC-F4: hooks run with the project folder as cwd; on Windows a repo's claude.cmd would win.
  it('runs `claude agents --json` hidden, from the home folder, with timeout and buffer limits', async () => {
    execFile.mockImplementation((_c: string, _a: string[], _o: object, cb: (e: null, out: string) => void) => cb(null, '[]'));
    const { runClaudeAgentsJson } = await import('../../src/core/claudeAgents.js');
    expect(await runClaudeAgentsJson('linux', false, () => CL)).toBe('[]');
    const [cmd, args, opts] = execFile.mock.calls[0]!;
    expect(cmd).toBe(CL);
    expect(args).toEqual(['agents', '--json']);
    expect(opts).toEqual({
      cwd: (await import('node:os')).default.homedir(),
      shell: false,
      windowsHide: true,
      timeout: 5000,
      maxBuffer: 10 * 1024 * 1024,
    });
  });
  // CI, Windows + Node 24: execFile with args AND shell: true prints DEP0190 on stderr. A waiter's stderr
  // is the message Claude receives, so the warning was prepended to every delivery. On Windows the
  // whole command line goes in as one string (claude is a .cmd shim, so a shell is still needed).
  it('on Windows runs the .cmd shim through the shell as one command line, with no args array', async () => {
    execFile.mockReset();
    execFile.mockImplementation((_c: string, _a: string[], _o: object, cb: (e: null, out: string) => void) => cb(null, '[]'));
    const { runClaudeAgentsJson } = await import('../../src/core/claudeAgents.js');
    const prev = process.env.SystemRoot;
    process.env.SystemRoot = 'C:\\Windows';
    try {
      expect(await runClaudeAgentsJson('win32', false, () => WCMD)).toBe('[]');
    } finally {
      if (prev === undefined) delete process.env.SystemRoot;
      else process.env.SystemRoot = prev;
    }
    const [cmd, args, opts] = execFile.mock.calls[0]!;
    expect(cmd).toBe(`"${WCMD}" agents --json`);
    expect(args).toEqual([]);
    expect(opts).toMatchObject({ shell: 'C:\\Windows\\System32\\cmd.exe', windowsHide: true, cwd: (await import('node:os')).default.homedir() });
    // cmd.exe must not pick up a claude.cmd from the current folder.
    expect((opts as { env?: object }).env).toMatchObject({ NoDefaultCurrentDirectoryInExePath: '1' });
  });
  it('with all: `claude agents --json --all` (exited background sessions too)', async () => {
    execFile.mockReset();
    execFile.mockImplementation((_c: string, _a: string[], _o: object, cb: (e: null, out: string) => void) => cb(null, '[]'));
    const { runClaudeAgentsJson } = await import('../../src/core/claudeAgents.js');
    await runClaudeAgentsJson('linux', true, () => CL);
    expect(execFile.mock.calls[0]![1]).toEqual(['agents', '--json', '--all']);
    // The native installer's claude.exe: by its full path, no shell.
    await runClaudeAgentsJson('win32', true, () => WEXE);
    expect(execFile.mock.calls[1]![0]).toBe(WEXE);
    expect(execFile.mock.calls[1]![1]).toEqual(['agents', '--json', '--all']);
    expect(execFile.mock.calls[1]![2]).toMatchObject({ shell: false });
  });
  it('rejects on error', async () => {
    execFile.mockImplementation((_c: string, _a: string[], _o: object, cb: (e: Error) => void) => cb(new Error('nope')));
    const { runClaudeAgentsJson } = await import('../../src/core/claudeAgents.js');
    await expect(runClaudeAgentsJson('linux', false, () => CL)).rejects.toThrow('nope');
  });
  // Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): never the bare name.
  it('claude nowhere: rejects with ENOENT (the hub reads it as claude-missing) and runs nothing', async () => {
    execFile.mockReset();
    const { runClaudeAgentsJson } = await import('../../src/core/claudeAgents.js');
    await expect(runClaudeAgentsJson('linux', false, () => null)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(execFile).not.toHaveBeenCalled();
  });
  it('status and claudePid both use it (no other execFile of claude)', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/hub/status.ts', 'src/hooks/claudePid.ts']) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src, f).toContain('runClaudeAgentsJson');
      expect(src, f).not.toContain('execFile');
    }
  });
});
