import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { claudeDraftModel, DRAFT_ARGS, DraftChat, DraftError, draftPrompt, keepValid, parseAnswer, type DraftChatDeps } from '../../src/hub/scheduler/draftChat.js';

// Spec 2026-12-12-scheduled-tasks, screen 10: "Configure with Claude". claude is never run: the spawn is faked.

type Fake = ChildProcess & { stdout: PassThrough; stderr: PassThrough; stdin: PassThrough; written: string };
function fakeSpawn(answer: (c: Fake) => void) {
  const calls: { cmd: string; args: string[]; opts: SpawnOptions; child: Fake }[] = [];
  const spawn = (cmd: string, args: string[], opts: SpawnOptions) => {
    const c = new EventEmitter() as Fake;
    c.stdout = new PassThrough();
    c.stderr = new PassThrough();
    c.stdin = new PassThrough();
    c.written = '';
    c.stdin.on('data', (d) => (c.written += String(d)));
    c.kill = (() => true) as ChildProcess['kill'];
    calls.push({ cmd, args, opts, child: c });
    c.stdin.on('finish', () => setImmediate(() => answer(c)));
    return c;
  };
  return { spawn, calls };
}

const folder = async (cwd: string) => (cwd.startsWith('/home/u/') ? cwd : null);
/** claude by its full path (resolveClaude), never by name; the draft folder exists. */
const CL = '/home/u/.local/bin/claude';
const ok = { claude: () => CL, isDir: () => true };

describe('claudeDraftModel', () => {
  it('runs claude -p with no tools, no MCP, no slash commands and nothing saved; the prompt goes on stdin', async () => {
    const f = fakeSpawn((c) => {
      c.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: '{"reply":"hi","draft":{}}' }));
      c.emit('close', 0);
    });
    const model = claudeDraftModel({ ...ok, cwd: async () => '/state/drafts', spawn: f.spawn as never, platform: 'linux', env: { PATH: '/bin', CLAUDECODE: '1' } });
    expect(await model('the prompt')).toEqual({ ok: true, text: '{"reply":"hi","draft":{}}' });
    expect(f.calls[0].cmd).toBe(CL);
    expect(f.calls[0].args).toEqual(DRAFT_ARGS);
    expect(DRAFT_ARGS).toEqual(expect.arrayContaining(['-p', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']));
    expect(f.calls[0].opts).toMatchObject({ cwd: '/state/drafts', shell: false });
    expect(f.calls[0].opts.env).toEqual({ PATH: '/bin' });
    expect(f.calls[0].child.written).toBe('the prompt');
  });

  it('an error answer, a bad exit or text that is not JSON fail', async () => {
    const run = async (answer: (c: Fake) => void) => claudeDraftModel({ ...ok, cwd: async () => '/d', spawn: fakeSpawn(answer).spawn as never, platform: 'linux', env: {} })('p');
    expect(await run((c) => (c.stdout.write(JSON.stringify({ is_error: true, result: 'x' })), c.emit('close', 0)))).toMatchObject({ ok: false });
    expect(await run((c) => (c.stderr.write('Not logged in'), c.emit('close', 1)))).toMatchObject({ ok: false, error: expect.stringContaining('Not logged in') });
    expect(await run((c) => (c.stdout.write('hello'), c.emit('close', 0)))).toMatchObject({ ok: false });
  });

  it('Windows: one constant command line through the shell', async () => {
    const f = fakeSpawn((c) => (c.stdout.write(JSON.stringify({ result: '{}' })), c.emit('close', 0)));
    const cmd = 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
    await claudeDraftModel({ claude: () => cmd, isDir: () => true, cwd: async () => 'C:\\d', spawn: f.spawn as never, platform: 'win32', env: { SystemRoot: 'C:\\Windows' } })('p');
    expect(f.calls[0].cmd).toBe(`"${cmd}" -p --tools "" --strict-mcp-config --disable-slash-commands --no-session-persistence --output-format json --model sonnet`);
    expect(f.calls[0].args).toEqual([]);
    expect(f.calls[0].opts.shell).toBe('C:\\Windows\\System32\\cmd.exe');
    expect(f.calls[0].opts.env).toMatchObject({ NoDefaultCurrentDirectoryInExePath: '1' });
  });

  // Backlog "Retomar falhou com claude not found on the PATH" (0.11.9).
  it('claude nowhere, or the folder gone, runs nothing and says which; ENOENT in an existing folder is claude-missing', async () => {
    const f = fakeSpawn((c) => c.emit('close', 0));
    expect(await claudeDraftModel({ ...ok, claude: () => null, cwd: async () => '/d', spawn: f.spawn as never, platform: 'linux', env: {} })('p')).toMatchObject({ ok: false, code: 'claude-missing' });
    expect(await claudeDraftModel({ ...ok, isDir: () => false, cwd: async () => '/d', spawn: f.spawn as never, platform: 'linux', env: {} })('p')).toMatchObject({ ok: false, code: 'folder-missing' });
    expect(f.calls).toHaveLength(0);
    const enoent = fakeSpawn(() => {});
    const spawn = (cmd: string, args: string[], opts: SpawnOptions) => {
      const c = enoent.spawn(cmd, args, opts);
      setImmediate(() => c.emit('error', Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })));
      return c;
    };
    expect(await claudeDraftModel({ ...ok, cwd: async () => '/d', spawn: spawn as never, platform: 'linux', env: {} })('p')).toMatchObject({ ok: false, code: 'claude-missing' });
  });
});

describe('reading the answer', () => {
  it('a bare object, a fenced one, or one inside other text', () => {
    expect(parseAnswer('{"reply":"a"}')).toEqual({ reply: 'a' });
    expect(parseAnswer('Sure:\n```json\n{"reply":"b","draft":{}}\n```')).toEqual({ reply: 'b', draft: {} });
    expect(parseAnswer('Here it is {"reply":"c"} done')).toEqual({ reply: 'c' });
    expect(parseAnswer('no json')).toBeNull();
    expect(parseAnswer('[1,2]')).toBeNull();
  });

  it('keeps only the fields that pass the form rules; the folder only when allowed', async () => {
    const d = await keepValid(
      {
        name: 'Changelog',
        prompt: 'Read it',
        cwd: '/etc',
        frequency: { kind: 'weekdays', days: [5, 1] },
        time: '8:07',
        model: 'opus; rm -rf',
        effort: 'medium',
        mode: 'bypassPermissions',
        maxMinutes: 9999,
        keepRuns: 10,
        askMissed: false,
        notify: 'yes',
        extra: 1,
      },
      folder,
    );
    expect(d).toEqual({ name: 'Changelog', prompt: 'Read it', frequency: { kind: 'weekdays', days: [1, 5] }, effort: 'medium', keepRuns: 10, askMissed: false });
    expect(await keepValid({ cwd: '/home/u/proj', mode: 'manual' }, folder)).toEqual({ cwd: '/home/u/proj', mode: 'manual' });
    expect(await keepValid('x', folder)).toEqual({});
  });

  it('the prompt carries the rules, the folders, the draft and the conversation', () => {
    const p = draftPrompt({ messages: [{ role: 'user', text: 'every morning read the changelog' }], draft: { time: '08:07' }, home: '/home/u', folders: ['/home/u/proj'], timezone: 'America/Sao_Paulo', language: 'pt-BR' });
    expect(p).toContain('You have no tools');
    expect(p).toContain('must not be /home/u itself');
    expect(p).toContain('/home/u/proj');
    expect(p).toContain('America/Sao_Paulo');
    expect(p).toContain('{"time":"08:07"}');
    expect(p).toContain('PERSON: every morning read the changelog');
    expect(p.trim().endsWith('{"reply": "<your message to the person>", "draft": {<every field known so far>}}')).toBe(true);
  });
});

describe('DraftChat', () => {
  const deps = (model: DraftChatDeps['model']): DraftChatDeps => ({ model, folder, folders: async () => ['/home/u/proj'], home: '/home/u', timezone: () => 'UTC', language: async () => 'en', log: () => {} });

  it('answers with the reply and the draft merged over the current one', async () => {
    const chat = new DraftChat(deps(async () => ({ ok: true, text: '{"reply":"Which folder?","draft":{"name":"Changelog","cwd":"/nowhere"}}' })));
    expect(await chat.reply({ messages: [{ role: 'user', text: 'read the changelog' }], draft: { time: '08:07' } })).toEqual({ reply: 'Which folder?', draft: { time: '08:07', name: 'Changelog' } });
  });

  it('refuses a bad conversation; one turn at a time; failures have codes', async () => {
    let release: () => void = () => {};
    const chat = new DraftChat(deps(() => new Promise((r) => (release = () => r({ ok: true, text: '{"reply":"ok"}' })))));
    for (const bad of [{}, { messages: [] }, { messages: [{ role: 'assistant', text: 'x' }] }, { messages: [{ role: 'user', text: 'x'.repeat(4001) }] }, { messages: Array(21).fill({ role: 'user', text: 'x' }) }]) {
      await expect(chat.reply(bad)).rejects.toMatchObject({ code: 'invalid' });
    }
    const first = chat.reply({ messages: [{ role: 'user', text: 'a' }] });
    await expect(chat.reply({ messages: [{ role: 'user', text: 'b' }] })).rejects.toMatchObject({ code: 'busy' });
    release();
    await first;
    await expect(new DraftChat(deps(async () => ({ ok: false, error: 'x' }))).reply({ messages: [{ role: 'user', text: 'a' }] })).rejects.toBeInstanceOf(DraftError);
    await expect(new DraftChat(deps(async () => ({ ok: true, text: 'no json' }))).reply({ messages: [{ role: 'user', text: 'a' }] })).rejects.toMatchObject({ code: 'unreadable' });
  });
});
