import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import type { Spawn } from '../../src/hub/bgSessions.js';
import { resultLine, shortError, updatePlugin } from '../../src/hub/pluginUpdate.js';
import { ClaudeMissingError } from '../../src/core/claudePath.js';

// The outputs below were captured from Claude Code 2.1.340 (`--json`) against a test git marketplace in an isolated
// CLAUDE_CONFIG_DIR (backlog idea 29). On failure the JSON line is on stdout and a ✘ line on stderr.
const MKT_OK = '{"command":"marketplace-update","outcome":"ok","marketplace":"ai-chat-center","message":"Refreshing marketplace cache (timeout: 120s)…\\nSuccessfully updated marketplace: ai-chat-center"}\n';
const MKT_FAIL =
  '{"command":"marketplace-update","marketplace":"ai-chat-center","outcome":"failed","message":"Failed to refresh marketplace \'ai-chat-center\': Failed to clone marketplace repository: could not resolve host github.com\\n\\nOriginal error: fatal: unable to access","failureCode":"error_unknown"}\n';
const MKT_MISSING =
  '{"command":"marketplace-update","marketplace":"ai-chat-center","outcome":"failed","message":"Marketplace \'ai-chat-center\' not found. Available marketplaces: claude-plugins-official","failureCode":"not_configured"}\n';
const UPDATED =
  '{"command":"update","outcome":"ok","plugin":"ai-chat-center@ai-chat-center","pluginId":"ai-chat-center@ai-chat-center","scope":"user","message":"Plugin \\"ai-chat-center\\" updated from 0.9.9 to 0.9.10 for scope user. Restart to apply changes.","updateOutcome":"updated","oldVersion":"0.9.9","newVersion":"0.9.10"}\n';
const UP_TO_DATE =
  '{"command":"update","outcome":"ok","plugin":"ai-chat-center@ai-chat-center","pluginId":"ai-chat-center@ai-chat-center","scope":"user","message":"ai-chat-center is already at the latest version (0.9.10).","updateOutcome":"up_to_date","oldVersion":"0.9.10","newVersion":"0.9.10"}\n';
const SKIPPED =
  '{"command":"update","outcome":"ok","plugin":"ai-chat-center@ai-chat-center","pluginId":"ai-chat-center@ai-chat-center","scope":"user","message":"Skipped — ai-chat-center stays at 0.9.98. Version 0.9.99 needs Claude Code >=99.0.0, this is 2.1.346. Run `claude update`.","updateOutcome":"skipped","oldVersion":"0.9.98","newVersion":"0.9.99","skipReason":"engine_range"}\n';
const NOT_INSTALLED = '{"command":"update","outcome":"failed","plugin":"ai-chat-center@ai-chat-center","pluginId":"ai-chat-center@ai-chat-center","message":"Plugin \\"ai-chat-center\\" not found","failureCode":"not_found"}\n';

type Step = { stdout?: string; stderr?: string; code?: number | null; hang?: boolean; error?: NodeJS.ErrnoException };
function fakeSpawn(steps: Step[]) {
  const calls: { cmd: string; args: string[]; opts: SpawnOptions }[] = [];
  const spawn: Spawn = (cmd, args, opts) => {
    const step = steps[calls.length] ?? { code: 0 };
    calls.push({ cmd, args, opts });
    const c = new EventEmitter() as ChildProcess & { stdout: PassThrough; stderr: PassThrough };
    c.stdout = new PassThrough();
    c.stderr = new PassThrough();
    c.kill = (() => {
      setImmediate(() => c.emit('close', null));
      return true;
    }) as ChildProcess['kill'];
    setImmediate(() => {
      if (step.error) return void c.emit('error', step.error);
      if (step.stdout) c.stdout.write(step.stdout);
      if (step.stderr) c.stderr.write(step.stderr);
      if (!step.hang) setImmediate(() => c.emit('close', step.code ?? 0));
    });
    return c;
  };
  return { spawn, calls };
}
const remote = async () => ({ kind: 'remote' as const, autoUpdate: false });
/** claude by its full path (resolveClaude), never by name. */
const CL = '/home/u/.local/bin/claude';
const deps = (spawn: Spawn, over: object = {}) => ({ spawn, claude: () => CL, isDir: () => true, platform: 'linux' as const, env: {}, home: '/home/u', readInstall: remote, ...over });

describe('updatePlugin', () => {
  it('refreshes the marketplace, then updates the plugin, with fixed arguments, from the home folder, never -y', async () => {
    const { spawn, calls } = fakeSpawn([{ stdout: MKT_OK }, { stdout: UPDATED }]);
    expect(await updatePlugin('/cfg', deps(spawn))).toEqual({ outcome: 'updated', from: '0.9.9', to: '0.9.10' });
    expect(calls.map((c) => [c.cmd, ...c.args])).toEqual([
      [CL, 'plugin', 'marketplace', 'update', 'ai-chat-center', '--json'],
      [CL, 'plugin', 'update', 'ai-chat-center@ai-chat-center', '--json'],
    ]);
    for (const c of calls) {
      expect(c.opts.cwd).toBe('/home/u');
      expect(c.opts.shell).toBe(false);
      expect(c.opts.env?.CLAUDE_CONFIG_DIR).toBe('/cfg');
      expect(c.opts.stdio).toEqual(['ignore', 'pipe', 'pipe']);
    }
  });

  it('the default config dir is never passed explicitly', async () => {
    const { spawn, calls } = fakeSpawn([{ stdout: MKT_OK }, { stdout: UP_TO_DATE }]);
    expect(await updatePlugin('/home/u/.claude', deps(spawn))).toEqual({ outcome: 'up-to-date', version: '0.9.10' });
    expect(calls[0].opts.env?.CLAUDE_CONFIG_DIR).toBeUndefined();
  });

  it('a folder install runs nothing (claude would copy the folder and still say "updated")', async () => {
    const { spawn, calls } = fakeSpawn([]);
    const read: string[] = [];
    const r = await updatePlugin(undefined, deps(spawn, { readInstall: async (d: string) => (read.push(d), { kind: 'folder' as const }) }));
    expect(r).toEqual({ outcome: 'folder' });
    expect(calls).toHaveLength(0);
    // The default config dir is built with the host's path.join (\home\u\.claude on Windows).
    expect(read).toEqual([path.join('/home/u', '.claude')]);
  });

  it('a failed refresh stops there: the plugin update would wrongly say "already at the latest version"', async () => {
    const { spawn, calls } = fakeSpawn([{ stdout: MKT_FAIL, stderr: '✘ Failed to update marketplace(s): …\n', code: 1 }, { stdout: UP_TO_DATE }]);
    const r = await updatePlugin('/cfg', deps(spawn));
    expect(r.outcome).toBe('failed');
    expect(r.outcome === 'failed' && r.error).toBe("Failed to refresh marketplace 'ai-chat-center': Failed to clone marketplace repository: could not resolve host github.com\nOriginal error: fatal: unable to access");
    expect(calls).toHaveLength(1);
  });

  it('not added or not installed: claude says so', async () => {
    const a = fakeSpawn([{ stdout: MKT_MISSING, code: 1 }]);
    expect(await updatePlugin('/cfg', deps(a.spawn))).toEqual({ outcome: 'failed', error: "Marketplace 'ai-chat-center' not found. Available marketplaces: claude-plugins-official" });
    const b = fakeSpawn([{ stdout: MKT_OK }, { stdout: NOT_INSTALLED, stderr: '✘ Failed to update plugin\n', code: 1 }]);
    expect(await updatePlugin('/cfg', deps(b.spawn))).toEqual({ outcome: 'failed', error: 'Plugin "ai-chat-center" not found' });
  });

  it('a newer version that needs a newer Claude Code (engines) is skipped: a failure with claude\'s message, not "updated"', async () => {
    const { spawn } = fakeSpawn([{ stdout: MKT_OK }, { stdout: SKIPPED }]);
    expect(await updatePlugin('/cfg', deps(spawn))).toEqual({
      outcome: 'failed',
      error: 'Skipped — ai-chat-center stays at 0.9.98. Version 0.9.99 needs Claude Code >=99.0.0, this is 2.1.346. Run `claude update`.',
    });
  });

  it('without a JSON line: exit 0 passes, another exit gives the first lines of the output', async () => {
    const ok = fakeSpawn([{ stdout: 'Updating marketplace…\n' }, { stdout: 'done\n' }]);
    expect(await updatePlugin('/cfg', deps(ok.spawn))).toEqual({ outcome: 'up-to-date' });
    const bad = fakeSpawn([{ stderr: '✘ error: unknown option --json\nline 2\nline 3\nline 4\n', code: 2 }]);
    expect(await updatePlugin('/cfg', deps(bad.spawn))).toEqual({ outcome: 'failed', error: 'error: unknown option --json\nline 2\nline 3' });
    const silent = fakeSpawn([{ code: 3 }]);
    expect(await updatePlugin('/cfg', deps(silent.spawn))).toEqual({ outcome: 'failed', error: 'claude exited with code 3' });
  });

  it('claude missing, or a step that does not end in time', async () => {
    const missing = fakeSpawn([{ error: Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' }) }]);
    // The route answers claude-missing (503), as every other one that runs claude.
    await expect(updatePlugin('/cfg', deps(missing.spawn))).rejects.toBeInstanceOf(ClaudeMissingError);
    const none = fakeSpawn([]);
    await expect(updatePlugin('/cfg', deps(none.spawn, { claude: () => null }))).rejects.toBeInstanceOf(ClaudeMissingError);
    expect(none.calls).toHaveLength(0);
    const hang = fakeSpawn([{ hang: true }]);
    expect(await updatePlugin('/cfg', deps(hang.spawn, { timeoutMs: 20 }))).toEqual({ outcome: 'failed', error: 'claude plugin did not answer in 0 s' });
  });

  it('Windows: one command line for the shell, from validated constants only', async () => {
    const { spawn, calls } = fakeSpawn([{ stdout: MKT_OK }, { stdout: UP_TO_DATE }]);
    const cmd = 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
    await updatePlugin('C:\\cfg', deps(spawn, { platform: 'win32', home: 'C:\\Users\\u', claude: () => cmd, env: { SystemRoot: 'C:\\Windows' } }));
    expect(calls.map((c) => c.cmd)).toEqual([`"${cmd}" plugin marketplace update ai-chat-center --json`, `"${cmd}" plugin update "ai-chat-center@ai-chat-center" --json`]);
    expect(calls[0].opts.shell).toBe('C:\\Windows\\System32\\cmd.exe');
    expect(calls[0].opts.env?.NoDefaultCurrentDirectoryInExePath).toBe('1');
  });
});

describe('resultLine and shortError', () => {
  it('takes the last JSON result line among other output', () => {
    expect(resultLine(`Checking…\n${UPDATED}✘ x\n`)?.updateOutcome).toBe('updated');
    expect(resultLine('no json here\n{"other":1}\n')).toBeNull();
    expect(resultLine('{"command": broken\n')).toBeNull();
  });
  it('keeps three lines, drops the ✘ marks and blank lines, and caps the length', () => {
    expect(shortError('✘ a\n\n b \nc\nd')).toBe('a\nb\nc');
    expect(shortError('x'.repeat(400))).toHaveLength(300);
  });
});
