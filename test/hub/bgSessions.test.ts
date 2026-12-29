import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import {
  cleanEnv,
  configDirFor,
  CommandUnsupportedError,
  isBgAction,
  isBgId,
  isEffort,
  manageBackground,
  isModel,
  isUncPath,
  isSessionName,
  startInBackground,
  isWorktreeName,
  isValidCommand,
  resumeInBackground,
  copyIdFromOutput,
  scriptArgs,
  typeCommand,
  RESUME_PROMPT,
  type Spawn,
} from '../../src/hub/bgSessions.js';
import type { Registration } from '../../src/core/registry.js';
import { ClaudeMissingError } from '../../src/core/claudePath.js';

const SID = '5e1b5e9b-474f-47f4-8f6f-c34bd6995616';
/** claude by its full path (resolveClaude), never by name; the folders exist unless a test says otherwise. */
const CL = '/home/u/.local/bin/claude';
const ok = { claude: () => CL, script: () => '/usr/bin/script', isDir: () => true };
/** Windows with npm's claude.cmd (only cmd.exe runs it) and the SystemRoot that names cmd.exe. */
const WCMD = 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
const CMD_EXE = 'C:\\Windows\\System32\\cmd.exe';
const okWin = { claude: () => WCMD, isDir: () => true };
const WENV = { SystemRoot: 'C:\\Windows' };
const reg = (over: Partial<Registration> = {}): Registration => ({
  sessionId: SID,
  transcriptPath: '/t.jsonl',
  cwd: '/home/u/proj',
  pid: null,
  connectedAt: '2026-11-24T00:00:00.000Z',
  configDir: '/home/u/.claude',
  ...over,
});

type Fake = ChildProcess & { stdout: PassThrough; stderr: PassThrough; stdin: PassThrough; written: string[]; killed: boolean };
function fakeChild(): Fake {
  const c = new EventEmitter() as Fake;
  c.stdout = new PassThrough();
  c.stderr = new PassThrough();
  c.stdin = new PassThrough();
  c.written = [];
  c.stdin.on('data', (d) => c.written.push(String(d)));
  (c as { killed: boolean }).killed = false;
  c.kill = (() => {
    (c as { killed: boolean }).killed = true;
    setImmediate(() => c.emit('close', null));
    return true;
  }) as ChildProcess['kill'];
  return c;
}
function recorder(onSpawn: (c: Fake) => void = () => {}) {
  const calls: { cmd: string; args: string[]; opts: SpawnOptions; child: Fake }[] = [];
  const spawn: Spawn = (cmd, args, opts) => {
    const child = fakeChild();
    calls.push({ cmd, args, opts, child });
    setImmediate(() => onSpawn(child));
    return child;
  };
  return { spawn, calls };
}

describe('validation', () => {
  it('background ids are 8 hex characters', () => {
    expect(isBgId('5e1b5e9b')).toBe(true);
    for (const bad of ['5E1B5E9B', '5e1b5e9', '5e1b5e9bb', '5e1b;rm ', '', 1]) expect(isBgId(bad)).toBe(false);
  });

  it('commands: one printable line starting with a slash command name, at most 200 characters', () => {
    for (const ok of ['/compact', '/reload-plugins', '/rename meu nome', '/ai-chat-center:cc off', '/compact foco nos testes']) expect(isValidCommand(ok)).toBe(true);
    for (const bad of ['compact', '/', '/ x', '/compact\n/clear', '/a\r', '/a\x1b[A', `/${'a'.repeat(200)}`, 42, null]) expect(isValidCommand(bad)).toBe(false);
  });
});

describe('cleanEnv', () => {
  it('drops the variables of the session that started the hub and sets the config dir', () => {
    const env = cleanEnv(
      { PATH: '/bin', HOME: '/h', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', CLAUDE_CODE_CHILD_SESSION: '1', CLAUDE_PID: '9', CLAUDE_EFFORT: 'high', CLAUDE_CONFIG_DIR: '/other' },
      '/home/u/.claude',
    );
    expect(env).toEqual({ PATH: '/bin', HOME: '/h', CLAUDE_CONFIG_DIR: '/home/u/.claude' });
    expect(cleanEnv({ CLAUDE_CONFIG_DIR: '/other', A: 'b' })).toEqual({ A: 'b' });
  });
});

describe('copyIdFromOutput', () => {
  it('reads every wording of the copy announcement', () => {
    for (const out of [
      `${SID.slice(0, 8)} is already running in the background, so this started a copy as 26487c1d. \`claude attach 26487c1d\``,
      'That conversation is open in another Claude Code process, so this started a copy as 26487c1d.',
      'This conversation keeps its own saved options, so the flags you passed started a copy as 26487c1d.',
      'note: started a copy of that conversation as 26487c1d',
      'The conversation is being written in place, so this started a restricted copy as 26487c1d. The original conversation is unchanged.',
      // the full id after "as"
      'note: started a copy of that conversation as 26487c1d-1111-4222-8333-444455556666',
    ]) {
      expect(copyIdFromOutput(out, SID)).toBe('26487c1d');
    }
  });
  it('a background id other than the start of the session id is a copy too; the same one is not', () => {
    expect(copyIdFromOutput('Started 12d07505 in the background', SID)).toBe('12d07505');
    expect(copyIdFromOutput(`Started ${SID.slice(0, 8)} in the background`, SID)).toBeUndefined();
    expect(copyIdFromOutput('', SID)).toBeUndefined();
    expect(copyIdFromOutput(`started a copy as ${SID.slice(0, 8)}`, SID)).toBeUndefined();
  });
});

describe('resumeInBackground', () => {
  it('runs claude --bg --resume <sid> /ai-chat-center:cc in the session folder, without the shell', async () => {
    const r = recorder((c) => c.emit('close', 0));
    expect(await resumeInBackground(reg(), { ...ok, spawn: r.spawn, platform: 'linux', env: { PATH: '/bin', CLAUDECODE: '1' }, home: '/home/u' })).toEqual({ ok: true });
    const [call] = r.calls;
    expect(call.cmd).toBe(CL);
    expect(call.args).toEqual(['--bg', '--resume', SID, RESUME_PROMPT]);
    expect(call.opts.cwd).toBe('/home/u/proj');
    expect(call.opts.shell).toBe(false);
    // The default config dir is never passed: Claude Code would then read folder trust from the wrong file.
    expect(call.opts.env).toEqual({ PATH: '/bin' });
  });

  it('passes a custom CLAUDE_CONFIG_DIR, never the default one', async () => {
    expect(configDirFor('/home/u/.claude', '/home/u', 'linux')).toBeUndefined();
    expect(configDirFor('/home/u/.claude/', '/home/u', 'linux')).toBeUndefined();
    expect(configDirFor(undefined, '/home/u', 'linux')).toBeUndefined();
    expect(configDirFor('/home/u/.claude-work', '/home/u', 'linux')).toBe('/home/u/.claude-work');
    const r = recorder((c) => c.emit('close', 0));
    await resumeInBackground(reg({ configDir: '/home/u/.claude-work' }), { ...ok, spawn: r.spawn, platform: 'linux', env: { PATH: '/bin' }, home: '/home/u' });
    expect(r.calls[0].opts.env).toEqual({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/home/u/.claude-work' });
  });

  it('Windows: one command line through the shell (claude is a .cmd shim)', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await resumeInBackground(reg(), { ...okWin, spawn: r.spawn, platform: 'win32', env: WENV });
    expect(r.calls[0].cmd).toBe(`"${WCMD}" --bg --resume ${SID} ${RESUME_PROMPT}`);
    expect(r.calls[0].args).toEqual([]);
    expect(r.calls[0].opts.shell).toBe(CMD_EXE); // %SystemRoot%'s cmd.exe, never ComSpec
    // cmd.exe must not run a claude.cmd found in the session folder before the one on the PATH.
    expect(r.calls[0].opts.env).toMatchObject({ NoDefaultCurrentDirectoryInExePath: '1' });
    const l = recorder((c) => c.emit('close', 0));
    await resumeInBackground(reg(), { ...ok, spawn: l.spawn, platform: 'linux', env: {} });
    expect(l.calls[0].opts.env).not.toHaveProperty('NoDefaultCurrentDirectoryInExePath');
  });

  it('a failure gives the output, without terminal escapes', async () => {
    const r = recorder((c) => {
      c.stderr.write('\x1b[31mWorkspace not trusted.\x1b[0m Run `claude` once\n');
      setImmediate(() => c.emit('close', 1));
    });
    const res = await resumeInBackground(reg(), { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(res).toEqual({ ok: false, error: 'Workspace not trusted. Run `claude` once' });
  });

  it('claude missing (spawn error) and a silent failure', async () => {
    const missing = recorder((c) => c.emit('error', Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' })));
    expect(await resumeInBackground(reg(), { ...ok, spawn: missing.spawn, platform: 'linux', env: {} })).toEqual({ ok: false, error: 'claude not found on the PATH', code: 'claude-missing' });
    const silent = recorder((c) => c.emit('close', 3));
    expect(await resumeInBackground(reg(), { ...ok, spawn: silent.spawn, platform: 'linux', env: {} })).toEqual({ ok: false, error: 'claude exited with code 3' });
  });

  // Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): a deleted folder gave spawn's ENOENT, which
  // was read as claude missing.
  it('ENOENT in a folder that is gone is folder-missing, not claude missing', async () => {
    const r = recorder((c) => c.emit('error', Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })));
    expect(await resumeInBackground(reg(), { ...ok, isDir: () => false, spawn: r.spawn, platform: 'linux', env: {} })).toEqual({
      ok: false,
      error: 'the folder does not exist',
      code: 'folder-missing',
    });
  });
  it('claude nowhere: nothing runs (never the bare name) and the result says claude-missing', async () => {
    const r = recorder((c) => c.emit('close', 0));
    expect(await resumeInBackground(reg(), { ...ok, claude: () => null, spawn: r.spawn, platform: 'linux', env: {} })).toEqual({
      ok: false,
      error: 'claude not found on the PATH',
      code: 'claude-missing',
    });
    expect(await manageBackground('stop', '5e1b5e9b', undefined, { ...ok, claude: () => null, spawn: r.spawn, platform: 'linux', env: {} })).toMatchObject({ code: 'claude-missing' });
    expect(r.calls).toHaveLength(0);
  });
  it("Windows: the native installer's claude.exe runs by its full path with no shell; no SystemRoot for a .cmd is an error", async () => {
    const exe = 'C:\\Users\\Nome Sobrenome\\.local\\bin\\claude.exe';
    const r = recorder((c) => c.emit('close', 0));
    await resumeInBackground(reg(), { ...okWin, claude: () => exe, spawn: r.spawn, platform: 'win32', env: {} });
    expect(r.calls[0].cmd).toBe(exe);
    expect(r.calls[0].args).toEqual(['--bg', '--resume', SID, RESUME_PROMPT]);
    expect(r.calls[0].opts.shell).toBe(false);
    const none = recorder((c) => c.emit('close', 0));
    expect(await resumeInBackground(reg(), { ...okWin, spawn: none.spawn, platform: 'win32', env: {} })).toMatchObject({ ok: false });
    expect(none.calls).toHaveLength(0);
  });
  it('reports the copy Claude Code started instead of resuming the conversation itself', async () => {
    const r = recorder((c) => {
      c.stdout.write(`5e1b5e9b is already running in the background, so this started a copy as 26487c1d. \`claude attach 26487c1d\` to open it.\n`);
      setImmediate(() => c.emit('close', 0));
    });
    expect(await resumeInBackground(reg(), { ...ok, spawn: r.spawn, platform: 'linux', env: {} })).toEqual({ ok: true, copyId: '26487c1d' });
    const same = recorder((c) => {
      c.stdout.write('Started in the background: 5e1b5e9b. `claude attach 5e1b5e9b`\n');
      setImmediate(() => c.emit('close', 0));
    });
    expect(await resumeInBackground(reg(), { ...ok, spawn: same.spawn, platform: 'linux', env: {} })).toEqual({ ok: true });
  });

  it('refuses an invalid session id', async () => {
    await expect(resumeInBackground(reg({ sessionId: '../x' }), { ...ok, spawn: recorder().spawn })).rejects.toThrow();
  });
});

describe('manageBackground', () => {
  it('runs claude stop|respawn|rm <id> from the home folder, without the shell, with a clean environment', async () => {
    for (const action of ['stop', 'respawn', 'rm'] as const) {
      const r = recorder((c) => c.emit('close', 0));
      expect(await manageBackground(action, '5e1b5e9b', '/home/u/.claude', { ...ok, spawn: r.spawn, platform: 'linux', env: { PATH: '/bin', CLAUDECODE: '1' }, home: '/home/u' })).toEqual({ ok: true });
      const [call] = r.calls;
      expect(call.cmd).toBe(CL);
      expect(call.args).toEqual([action, '5e1b5e9b']);
      expect(call.opts.cwd).toBe('/home/u');
      expect(call.opts.shell).toBe(false);
      expect(call.opts.env).toEqual({ PATH: '/bin' });
    }
  });

  it('passes a custom CLAUDE_CONFIG_DIR', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await manageBackground('stop', '5e1b5e9b', '/home/u/.claude-work', { ...ok, spawn: r.spawn, platform: 'linux', env: {}, home: '/home/u' });
    expect(r.calls[0].opts.env).toEqual({ CLAUDE_CONFIG_DIR: '/home/u/.claude-work' });
  });

  it('Windows: one command line through the shell', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await manageBackground('rm', '5e1b5e9b', undefined, { ...okWin, spawn: r.spawn, platform: 'win32', env: WENV, home: 'C:\\Users\\u' });
    expect(r.calls[0].cmd).toBe(`"${WCMD}" rm 5e1b5e9b`);
    expect(r.calls[0].args).toEqual([]);
    expect(r.calls[0].opts.shell).toBe(CMD_EXE); // %SystemRoot%'s cmd.exe, never ComSpec
    expect(r.calls[0].opts.env).toMatchObject({ NoDefaultCurrentDirectoryInExePath: '1' });
  });

  it('a refusal gives the output; a hang is killed after the timeout', async () => {
    const refused = recorder((c) => {
      c.stdout.write('\x1b[1mNot safe to remove:\x1b[0m unpushed commits\n');
      setImmediate(() => c.emit('close', 1));
    });
    expect(await manageBackground('rm', '5e1b5e9b', undefined, { ...ok, spawn: refused.spawn, platform: 'linux', env: {} })).toEqual({ ok: false, error: 'Not safe to remove: unpushed commits' });
    const hang = recorder();
    const res = await manageBackground('stop', '5e1b5e9b', undefined, { ...ok, spawn: hang.spawn, platform: 'linux', env: {}, timeoutMs: 20 });
    expect(res).toEqual({ ok: false, error: 'claude stop did not answer in 0 s' });
    expect(hang.calls[0].child.killed).toBe(true);
  });

  it('refuses an invalid id or action before running anything', async () => {
    const r = recorder();
    await expect(manageBackground('stop', '5e1b;rm -rf', undefined, { ...ok, spawn: r.spawn })).rejects.toThrow();
    await expect(manageBackground('kill' as never, '5e1b5e9b', undefined, { ...ok, spawn: r.spawn })).rejects.toThrow();
    expect(r.calls).toHaveLength(0);
    expect(isBgAction('respawn')).toBe(true);
    expect(isBgAction('attach')).toBe(false);
  });
});

describe('typeCommand', () => {
  const quick = { settleMs: 0, enterDelayMs: 0, afterMs: 0, env: {} };

  it('script arguments per platform', () => {
    expect(scriptArgs('5e1b5e9b', 'linux', CL)).toEqual(['-qfec', `'${CL}' attach 5e1b5e9b`, '/dev/null']);
    expect(scriptArgs('5e1b5e9b', 'darwin', CL)).toEqual(['-q', '/dev/null', CL, 'attach', '5e1b5e9b']);
    expect(() => scriptArgs('5e1b5e9b; rm -rf ~', 'linux', CL)).toThrow();
    // Never the bare name; a path with a quote stays one shell word.
    expect(() => scriptArgs('5e1b5e9b', 'linux', 'claude')).toThrow();
    expect(scriptArgs('5e1b5e9b', 'linux', "/home/o'neil/bin/claude")[1]).toBe(`'/home/o'\\''neil/bin/claude' attach 5e1b5e9b`);
  });

  it('claude or script nowhere: ClaudeMissingError, nothing spawned', async () => {
    const r = recorder();
    await expect(typeCommand('5e1b5e9b', '/compact', { ...quick, ...ok, claude: () => null, spawn: r.spawn, platform: 'linux' })).rejects.toBeInstanceOf(ClaudeMissingError);
    await expect(typeCommand('5e1b5e9b', '/compact', { ...quick, ...ok, script: () => null, spawn: r.spawn, platform: 'linux' })).rejects.toBeInstanceOf(ClaudeMissingError);
    expect(r.calls).toHaveLength(0);
  });

  it('waits for the prompt, types the text, Enter, then closes the attach', async () => {
    const r = recorder((c) => c.stdout.write('\x1b[2J ▐▛███▜▌ Claude Code\r\n❯ '));
    await typeCommand('5e1b5e9b', '/compact', { ...quick, ...ok, spawn: r.spawn, platform: 'linux' });
    const [call] = r.calls;
    expect(call.cmd).toBe('/usr/bin/script');
    expect(call.args).toEqual(['-qfec', `'${CL}' attach 5e1b5e9b`, '/dev/null']);
    expect(call.child.written).toEqual(['/compact', '\r']);
    expect(call.child.killed).toBe(true);
  });

  it('nothing is typed when the prompt never shows', async () => {
    const r = recorder((c) => c.stdout.write('loading...'));
    await expect(typeCommand('5e1b5e9b', '/compact', { ...quick, ...ok, spawn: r.spawn, platform: 'linux', promptTimeoutMs: 20 })).rejects.toThrow(/prompt did not show/);
    expect(r.calls[0].child.written).toEqual([]);
    expect(r.calls[0].child.killed).toBe(true);
  });

  it('an attach that ends first (unknown session) rejects with its output', async () => {
    const r = recorder((c) => {
      c.stdout.write("No session matching '5e1b5e9b'.");
      setImmediate(() => c.emit('close', 1));
    });
    await expect(typeCommand('5e1b5e9b', '/compact', { ...quick, ...ok, spawn: r.spawn, platform: 'linux' })).rejects.toThrow(/No session matching/);
    expect(r.calls[0].child.written).toEqual([]);
  });

  it('Windows is not supported yet; invalid text or id never spawns', async () => {
    const r = recorder();
    await expect(typeCommand('5e1b5e9b', '/compact', { ...okWin, spawn: r.spawn, platform: 'win32' })).rejects.toBeInstanceOf(CommandUnsupportedError);
    await expect(typeCommand('5e1b5e9b', 'compact', { ...ok, spawn: r.spawn, platform: 'linux' })).rejects.toThrow();
    await expect(typeCommand('nope', '/compact', { ...ok, spawn: r.spawn, platform: 'linux' })).rejects.toThrow();
    expect(r.calls).toEqual([]);
  });
});

describe('startInBackground: the folder', () => {
  it('a Windows network folder is refused without looking at the share', async () => {
    const r = recorder((c) => c.emit('close', 0));
    let looked = false;
    const res = await startInBackground({ cwd: '\\\\srv\\share\\p' }, { ...okWin, isDir: () => ((looked = true), false), spawn: r.spawn, platform: 'win32', env: WENV });
    expect(res).toMatchObject({ ok: false, error: expect.stringContaining('network folder') });
    expect(looked).toBe(false);
  });
  it('a folder that is gone is folder-missing before anything runs', async () => {
    const r = recorder((c) => c.emit('close', 0));
    expect(await startInBackground({ cwd: '/gone' }, { ...ok, isDir: () => false, spawn: r.spawn, platform: 'linux', env: {} })).toEqual({
      ok: false,
      error: 'the folder does not exist',
      code: 'folder-missing',
    });
    expect(r.calls).toHaveLength(0);
  });
});

describe('startInBackground', () => {
  it('runs claude --bg -n --model --effort /ai-chat-center:cc in the folder and reads the short id', async () => {
    const r = recorder((c) => {
      c.stdout.write('Starting background service…\nd7a46a43 proj running\n');
      setImmediate(() => c.emit('close', 0));
    });
    const res = await startInBackground({ cwd: '/home/u/proj', name: 'minha sessão', model: 'opus', effort: 'high' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(res).toEqual({ ok: true, bgId: 'd7a46a43' });
    expect(r.calls[0].args).toEqual(['--bg', '-n', 'minha sessão', '--model', 'opus', '--effort', 'high', RESUME_PROMPT]);
    expect(r.calls[0].opts.cwd).toBe('/home/u/proj');
  });

  it('only the prompt when no option is given; Windows quotes the name', async () => {
    const r = recorder((c) => c.emit('close', 0));
    expect(await startInBackground({ cwd: '/p' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} })).toEqual({ ok: true, bgId: undefined });
    expect(r.calls[0].args).toEqual(['--bg', RESUME_PROMPT]);
    const w = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: 'C:\\p', name: 'meu nome' }, { ...okWin, spawn: w.spawn, platform: 'win32', env: WENV });
    expect(w.calls[0].cmd).toBe(`"${WCMD}" --bg -n "meu nome" ${RESUME_PROMPT}`);
  });

  it('a scheduled run passes --permission-mode manual|auto only (spec 2026-12-12-scheduled-tasks)', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: '/p', name: 'task', permissionMode: 'auto' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[0].args).toEqual(['--bg', '-n', 'task', '--permission-mode', 'auto', RESUME_PROMPT]);
    await startInBackground({ cwd: '/p', permissionMode: 'manual' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[1].args).toEqual(['--bg', '--permission-mode', 'manual', RESUME_PROMPT]);
    for (const mode of ['bypassPermissions', 'acceptEdits', 'plan', 'auto; x']) {
      await expect(startInBackground({ cwd: '/p', permissionMode: mode as never }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} })).rejects.toThrow('invalid permission mode');
    }
    expect(r.calls).toHaveLength(2);
  });

  it('the initial mode of the "+" dialog: the four modes, Manual passed as manual, never Bypass (spec 2026-12-15-permission-mode)', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: '/p', initialMode: 'plan' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[0].args).toEqual(['--bg', '--permission-mode', 'plan', RESUME_PROMPT]);
    await startInBackground({ cwd: '/p', initialMode: 'default' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[1].args).toEqual(['--bg', '--permission-mode', 'manual', RESUME_PROMPT]);
    await startInBackground({ cwd: '/p', initialMode: 'acceptEdits' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[2].args).toEqual(['--bg', '--permission-mode', 'acceptEdits', RESUME_PROMPT]);
    for (const mode of ['bypassPermissions', 'dontAsk', 'plan; x']) {
      await expect(startInBackground({ cwd: '/p', initialMode: mode as never }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} })).rejects.toThrow('invalid permission mode');
    }
    expect(r.calls).toHaveLength(3);
  });

  it('an isolated session runs claude --bg --worktree=<name> (idea 8), quoted on Windows', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: '/p', name: 'fix', worktree: 'billing-fix' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[0].args).toEqual(['--bg', '-n', 'fix', '--worktree=billing-fix', RESUME_PROMPT]);
    const w = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: 'C:\\p', worktree: 'a.b_c' }, { ...okWin, spawn: w.spawn, platform: 'win32', env: WENV });
    expect(w.calls[0].cmd).toBe(`"${WCMD}" --bg "--worktree=a.b_c" ${RESUME_PROMPT}`);
  });

  it('an agent start template runs claude --bg --agent <name> before the /cc prompt (idea 32); an invalid name starts nothing', async () => {
    const r = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: '/p', model: 'opus', agent: 'code-reviewer' }, { ...ok, spawn: r.spawn, platform: 'linux', env: {} });
    expect(r.calls[0].args).toEqual(['--bg', '--model', 'opus', '--agent', 'code-reviewer', RESUME_PROMPT]);
    const w = recorder((c) => c.emit('close', 0));
    await startInBackground({ cwd: 'C:\\p', agent: 'team:lead_1' }, { ...okWin, spawn: w.spawn, platform: 'win32', env: WENV });
    expect(w.calls[0].cmd).toBe(`"${WCMD}" --bg --agent team:lead_1 ${RESUME_PROMPT}`);
    const bad = recorder();
    for (const agent of ['-x', 'a b', 'a"&calc', '', 'x'.repeat(130)]) {
      await expect(startInBackground({ cwd: '/p', agent }, { ...ok, spawn: bad.spawn, platform: 'linux', env: {} })).rejects.toThrow('invalid agent');
    }
    expect(bad.calls).toHaveLength(0);
  });

  it('worktree names: letters, digits and . _ - only, starting with a letter or digit, at most 64, git-safe', async () => {
    for (const ok of ['billing-fix', 'a', 'v1.2_x', 'A'.repeat(64)]) expect(isWorktreeName(ok)).toBe(true);
    for (const bad of ['', '-x', '.x', 'a b', 'a/b', 'a..b', 'x.', 'x.lock', 'ação', 'a"&calc', 'A'.repeat(65), 3, null]) expect(isWorktreeName(bad)).toBe(false);
    const r = recorder();
    await expect(startInBackground({ cwd: '/p', worktree: '--help' }, { ...ok, spawn: r.spawn, platform: 'linux' })).rejects.toThrow('invalid worktree name');
    expect(r.calls).toEqual([]);
  });

  // Review 2026-11-27: cmd.exe cannot start in a network folder (\\server\share) and falls back to %windir%,
  // so the session would start in C:\Windows. It is refused with a clear message instead.
  it('Windows: a network folder (UNC) is refused, nothing is run; Linux paths starting with // are not', async () => {
    const r = recorder((c) => c.emit('close', 0));
    for (const cwd of ['\\\\server\\share\\proj', '//server/share/proj']) {
      const res = await startInBackground({ cwd }, { ...okWin, spawn: r.spawn, platform: 'win32', env: WENV });
      expect(res.ok).toBe(false);
      expect(!res.ok && res.error).toMatch(/network folder.*drive letter/);
      expect((await resumeInBackground(reg({ cwd }), { ...okWin, spawn: r.spawn, platform: 'win32', env: WENV })).ok).toBe(false);
    }
    expect(r.calls).toEqual([]);
    expect(isUncPath('C:\\p')).toBe(false);
    const l = recorder((c) => c.emit('close', 0));
    expect((await startInBackground({ cwd: '//srv/p' }, { ...ok, spawn: l.spawn, platform: 'linux', env: {} })).ok).toBe(true);
  });

  it('refuses names, models and efforts that could reach a shell', async () => {
    const r = recorder();
    for (const bad of [{ name: 'a"&calc' }, { name: ' x' }, { name: 'a'.repeat(61) }, { model: 'opus --x' }, { model: '-x' }, { effort: 'huge' }]) {
      await expect(startInBackground({ cwd: '/p', ...(bad as object) }, { ...okWin, spawn: r.spawn, platform: 'win32' })).rejects.toThrow();
    }
    expect(r.calls).toEqual([]);
    for (const ok of ['opus', 'sonnet', 'claude-opus-5-5', 'opus[1m]']) expect(isModel(ok)).toBe(true);
    expect(isSessionName('ação 2.0_x-y')).toBe(true);
    expect(isEffort('xhigh')).toBe(true);
  });
});
