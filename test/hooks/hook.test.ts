import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { handleHook, isCcCommand, type HookInput } from '../../src/hooks/hook.js';
import { runWaiter, type PidLookup, type WaiterOptions } from '../../src/hooks/waiter.js';
import { ensureHub, checkHealth, hubSpawnOptions } from '../../src/hooks/ensureHub.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import { register, getRegistration, markDisconnected, markRemoved, isActive, isRemoved } from '../../src/core/registry.js';
import { isBusy, setBusy } from '../../src/core/busy.js';
import { getWaiting, setWaiting } from '../../src/core/waiting.js';
import { paths } from '../../src/core/paths.js';
import { saveConfig, loadConfig } from '../../src/core/config.js';
import { getTurnOrigin, setTurnOrigin } from '../../src/core/turn.js';
import { NODE_TOO_OLD } from '../../src/hooks/hook.js';
import { ANSWERS_ON, ANSWERS_OFF, WINDOW_ON, WINDOW_OFF, USAGE_ON, USAGE_OFF, USAGE_FAILED, TERMINAL_ON, TERMINAL_OFF, UPDATES_ON, UPDATES_OFF, PHONE_ON, PHONE_OFF, PHONE_NO_NETWORK } from '../../src/hooks/hook.js';
import { getEffort, getMode } from '../../src/core/meta.js';
import { tmpDir } from '../helpers/tmp.js';

const URL_ = 'http://127.0.0.1:7777/#token=t';
const ctx = (parentPid = 42) => ({
  ensureHub: async () => URL_,
  resolvePid: async (): Promise<number | null> => parentPid,
  // The window is on by default: never look for or start a real browser in tests.
  findBrowser: () => null,
  findDefaultOpener: () => null,
  // A graphical session, whatever the machine running the tests has (CI has no DISPLAY).
  env: { DISPLAY: ':0' },
});
const inp = (o: Partial<HookInput> = {}): HookInput => ({
  session_id: 's1',
  transcript_path: '/t.jsonl',
  cwd: '/x',
  ...o,
});

beforeEach(() => {
  process.env.AI_CHAT_CENTER_HOME = tmpDir('acc-');
});

const out = (r: { stdout?: string }) => JSON.parse(r.stdout!) as {
  systemMessage?: string;
  hookSpecificOutput: { hookEventName: string; additionalContext: string };
};
const keyOf = async () => (await getRegistration('s1'))!.key!;

describe('hook', () => {
  // Audit RT7 / AI-F9: the sync session-start hook is gone; its work moved to the async start waiter.
  it('session-start is no longer handled synchronously: no lookup, no writes', async () => {
    await register({ sessionId: 'A', transcriptPath: '/a', cwd: '/x', pid: 42 });
    let lookups = 0;
    const c = { ...ctx(), resolvePid: async () => (lookups++, 42) };
    for (const source of ['startup', 'resume', 'clear', 'compact']) {
      // @ts-expect-error removed event
      expect(await handleHook('session-start', inp({ session_id: 'B', source }), c)).toEqual({ exitCode: 0 });
    }
    expect(lookups).toBe(0);
    expect((await getRegistration('A'))?.disconnectedAt).toBeUndefined();
  });

  it('ignores unregistered session', async () => {
    let lookups = 0;
    const c = { ...ctx(), resolvePid: async () => (lookups++, 42) };
    for (const ev of ['prompt-submit', 'notification'] as const) {
      const r = await handleHook(ev, inp({ prompt: 'hello', notification_type: 'permission_prompt' }), c);
      expect(r).toEqual({ exitCode: 0 });
    }
    expect(await handleHook('prompt-submit', inp({ session_id: '../x', prompt: '/cc' }), c)).toEqual({ exitCode: 0 });
    expect(fs.readdirSync(paths().home)).toEqual([]);
    expect(lookups).toBe(0);
  });

  // Audit SEC-F3 / AI-F6: the token URL goes only to the user (systemMessage), never to the model.
  it('/cc registers with a fresh key; the url is only in the user-visible systemMessage', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const reg = await getRegistration('s1');
    expect(reg).toMatchObject({ sessionId: 's1', pid: 42, cwd: '/x', transcriptPath: '/t.jsonl' });
    expect(reg!.key).toMatch(/^[0-9a-f]{32}$/);
    expect(out(r)).toEqual({
      systemMessage: `AI Chat Center is ready: ${URL_}`,
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: `AI Chat Center: connected\nAI Chat Center key: ${reg!.key}`,
      },
    });
    expect(out(r).hookSpecificOutput.additionalContext).not.toContain('token');
    expect(out(r).hookSpecificOutput.additionalContext).not.toContain('http');
  });

  // D7: user-visible lines follow the configured language; protocol lines stay English.
  it('systemMessage lines are localized with the configured language', async () => {
    await saveConfig({ language: 'pt-BR' });
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(out(r).systemMessage).toBe(`AI Chat Center pronto: ${URL_}`);
    expect(out(r).hookSpecificOutput.additionalContext).toMatch(/^AI Chat Center: connected\n/);
    const f = await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), ensureHub: async () => { throw new Error('x'); } });
    expect(out(f).systemMessage).toBe(`AI Chat Center: o hub não iniciou. Veja ${path.join(paths().logDir, 'hook.log')}`);
    const u = await handleHook('prompt-submit', inp({ prompt: '/cc foo' }), ctx());
    expect(out(u).systemMessage).toBe('AI Chat Center: argumento desconhecido. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on, /ai-chat-center:cc updates off, /ai-chat-center:cc phone on ou /ai-chat-center:cc phone off.');
    expect(out(u).hookSpecificOutput.additionalContext).toBe('AI Chat Center: unknown argument. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on, /ai-chat-center:cc updates off, /ai-chat-center:cc phone on or /ai-chat-center:cc phone off.');
  });

  // Idea 29: installed from GitHub with automatic updates off, /cc reminds the user (only them) to turn it on.
  it('/cc reminds the user to turn on automatic updates only for a GitHub install that has them off', async () => {
    const msg = async (install: Awaited<ReturnType<NonNullable<Parameters<typeof handleHook>[2]['marketplaceInstall']>>> | 'throws') => {
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), {
        ...ctx(),
        marketplaceInstall: async () => {
          if (install === 'throws') throw new Error('x');
          return install;
        },
      });
      return out(r);
    };
    const off = await msg({ kind: 'remote', autoUpdate: false });
    expect(off.systemMessage).toBe(`AI Chat Center is ready: ${URL_}\nAI Chat Center: automatic updates are off. To get new versions without steps: /plugin → Marketplaces → ai-chat-center → turn on auto-update.`);
    // Never in Claude's context.
    expect(off.hookSpecificOutput.additionalContext).not.toContain('auto-update');
    for (const quiet of [{ kind: 'remote' as const, autoUpdate: true }, { kind: 'folder' as const }, null, 'throws' as const]) {
      expect((await msg(quiet)).systemMessage).toBe(`AI Chat Center is ready: ${URL_}`);
    }
    await saveConfig({ language: 'pt-BR' });
    expect((await msg({ kind: 'remote', autoUpdate: false })).systemMessage).toContain('a atualização automática está desligada');
  });

  // Audit S4-U3: the registration records the Claude config dir of the session.
  // Audit R5-M1: the hub refuses sends to a session running another protocol; /cc stamps the registration.
  it('/cc records the plugin version and the protocol in the registration', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(await getRegistration('s1')).toMatchObject({ version: VERSION, protocol: PROTOCOL });
  });
  it('a prompt in an active session stamped by another version re-stamps it; a current stamp is not rewritten', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, key: 'k', version: '0.0.1', protocol: 1 });
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), ctx());
    const r = (await getRegistration('s1'))!;
    expect(r).toMatchObject({ version: VERSION, protocol: PROTOCOL, key: 'k', pid: 42 });
    const file = path.join(paths().sessionsDir, 's1.json');
    const before = fs.statSync(file).mtimeMs;
    await new Promise((res) => setTimeout(res, 20));
    await handleHook('prompt-submit', inp({ prompt: 'again' }), ctx());
    expect(fs.statSync(file).mtimeMs).toBe(before);
  });
  it('/cc records the Claude config dir (CLAUDE_CONFIG_DIR, else ~/.claude)', async () => {
    const prev = process.env.CLAUDE_CONFIG_DIR;
    try {
      delete process.env.CLAUDE_CONFIG_DIR;
      await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
      expect((await getRegistration('s1'))!.configDir).toBe(path.join(os.homedir(), '.claude'));
      process.env.CLAUDE_CONFIG_DIR = path.join(os.tmpdir(), 'cfg-x');
      await handleHook('prompt-submit', inp({ session_id: 's2', prompt: '/cc' }), ctx());
      expect((await getRegistration('s2'))!.configDir).toBe(path.join(os.tmpdir(), 'cfg-x'));
    } finally {
      if (prev === undefined) delete process.env.CLAUDE_CONFIG_DIR;
      else process.env.CLAUDE_CONFIG_DIR = prev;
    }
  });
  it('/cc keeps the key while active and makes a new one on reactivation', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const k1 = await keyOf();
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(await keyOf()).toBe(k1);
    await handleHook('prompt-submit', inp({ prompt: '/cc off' }), ctx());
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const reg = (await getRegistration('s1'))!;
    expect(reg.key).not.toBe(k1);
    expect(reg.previousKeys).toEqual([k1]);
  });

  it('/cc when claude agents does not list the session: the parent claude process is used', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), resolvePid: async () => null, parentClaudePid: () => 4242 });
    expect((await getRegistration('s1'))!.pid).toBe(4242);
    expect(out(r).hookSpecificOutput.additionalContext).not.toContain('could not identify');
  });

  it('/cc when the claude pid cannot be resolved: registers with pid null and says so', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), resolvePid: async () => null, parentClaudePid: () => null });
    const reg = (await getRegistration('s1'))!;
    expect(reg.pid).toBeNull();
    expect(reg.disconnectedAt).toBeUndefined();
    expect(out(r).hookSpecificOutput.additionalContext).toBe(
      `AI Chat Center: connected\nAI Chat Center key: ${reg.key}\n` +
        'AI Chat Center: could not identify the Claude process; closing the terminal will be detected by the hub.',
    );
  });

  it('/cc with an unknown argument changes nothing', async () => {
    const msg = 'AI Chat Center: unknown argument. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on, /ai-chat-center:cc updates off, /ai-chat-center:cc phone on or /ai-chat-center:cc phone off.';
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc foo' }), ctx());
    expect(out(r).hookSpecificOutput.additionalContext).toBe(msg);
    expect(fs.readdirSync(paths().home)).toEqual([]);
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const before = await getRegistration('s1');
    fs.rmSync(paths().busyFile('s1')); // set by the /cc turn above
    const r2 = await handleHook('prompt-submit', inp({ prompt: '/CC Offline' }), ctx());
    expect(out(r2).hookSpecificOutput.additionalContext).toBe(msg);
    expect(await getRegistration('s1')).toEqual(before);
    expect(await isBusy('s1')).toBe(false);
  });

  it('/ai-chat-center:cc off marks disconnected', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const r = await handleHook('prompt-submit', inp({ prompt: '/ai-chat-center:cc off' }), ctx());
    expect(r.stdout).toBeUndefined();
    expect((await getRegistration('s1'))?.disconnectReason).toBe('off');
  });

  it('/cc after the app removed the session connects it again and clears the mark', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const key = await keyOf();
    await markRemoved('s1');
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const r = (await getRegistration('s1'))!;
    expect(isActive(r)).toBe(true);
    expect(isRemoved(r)).toBe(false);
    expect(r.disconnectReason).toBeUndefined();
    expect(r.key).not.toBe(key);
    expect(r.previousKeys).toContain(key);
  });

  it('a plain prompt does not bring a removed session back', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    await markRemoved('s1');
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), ctx());
    const r = (await getRegistration('s1'))!;
    expect(isActive(r)).toBe(false);
    expect(isRemoved(r)).toBe(true);
    expect(await isBusy('s1')).toBe(false);
  });

  it('isCcCommand table', () => {
    expect(isCcCommand('/cc')).toBe('on');
    expect(isCcCommand('/CC')).toBe('on');
    expect(isCcCommand(' /cc off ')).toBe('off');
    expect(isCcCommand('/cc OFF')).toBe('off');
    expect(isCcCommand('/AI-Chat-Center:cc')).toBe('on');
    expect(isCcCommand('/ai-chat-center:cc')).toBe('on');
    expect(isCcCommand('/cc foo')).toBe('unknown');
    expect(isCcCommand('/cc off now')).toBe('unknown');
    expect(isCcCommand('/control-center:cc')).toBe(null);
    expect(isCcCommand('/ccx')).toBe(null);
    expect(isCcCommand('please /cc')).toBe(null);
    expect(isCcCommand(undefined)).toBe(null);
  });

  it('prompt-submit writes the busy marker only for active registrations', async () => {
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), ctx());
    expect(fs.readdirSync(paths().home)).toEqual([]);
    await register({ sessionId: 's1', transcriptPath: '/t', cwd: '/x', pid: 42 });
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), ctx());
    expect(await isBusy('s1')).toBe(true);
    await handleHook('prompt-submit', inp({ prompt: '/cc off' }), ctx());
    expect(await isBusy('s1')).toBe(false);
    await handleHook('prompt-submit', inp({ prompt: 'hello again' }), ctx());
    expect(await isBusy('s1')).toBe(false);
  });

  it('/cc marks its own turn busy (fresh marker) and clears the waiting state', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t', cwd: '/x', pid: 42 });
    await setBusy('s1');
    const old = Date.now() - 60_000;
    fs.utimesSync(paths().busyFile('s1'), old / 1000, old / 1000);
    await handleHook('notification', inp({ notification_type: 'permission_prompt' }), ctx());
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(await isBusy('s1')).toBe(true);
    expect(fs.statSync(paths().busyFile('s1')).mtimeMs).toBeGreaterThan(old + 30_000);
    expect(await getWaiting('s1')).toBeNull();
  });

  it('the first /cc marks the turn busy, also when the hub fails to start', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(await isBusy('s1')).toBe(true);
    process.env.AI_CHAT_CENTER_HOME = tmpDir('acc-');
    const failing = { ...ctx(), ensureHub: async (): Promise<string> => { throw new Error('no hub'); } };
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), failing);
    expect(await isBusy('s1')).toBe(true);
  });

  it('the busy marker of the /cc turn is cleared by that turn\'s Stop waiter, not by an earlier one', async () => {
    const earlierWaiter = Date.now() - 1000; // the Stop waiter of the previous turn, still running
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const notListed = async (): Promise<PidLookup> => ({ ok: true, pid: null });
    const stop = (spawnedAt: number) =>
      runWaiter('stop', { session_id: 's1', transcript_path: '/t.jsonl' } as never, { pollMs: 10, lookup: notListed, spawnedAt, deadlineMs: 50 } satisfies WaiterOptions);
    await stop(earlierWaiter);
    expect(await isBusy('s1')).toBe(true);
    // Claude Code spawns the Stop waiter when the /cc turn ends, after the hook returned.
    await stop(Date.now());
    expect(await isBusy('s1')).toBe(false);
  });

  it.skipIf(process.platform === 'win32')('/cc tightens an existing state home to 0700', async () => {
    fs.chmodSync(paths().home, 0o755);
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect((fs.statSync(paths().home).mode & 0o777).toString(8)).toBe('700');
  });

  it('there is no stop event any more', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t', cwd: '/x', pid: 42 });
    await handleHook('notification', inp({ notification_type: 'permission_prompt' }), ctx());
    // @ts-expect-error removed event
    expect(await handleHook('stop', inp(), ctx())).toEqual({ exitCode: 0 });
    expect(await getWaiting('s1')).not.toBeNull();
  });

  it('notifications: permission and input kinds; idle_prompt is ignored; next prompt clears', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t', cwd: '/x', pid: 42 });
    await handleHook('notification', inp({ notification_type: 'idle_prompt' }), ctx());
    expect(await getWaiting('s1')).toBeNull();
    await handleHook('notification', inp({ notification_type: 'permission_prompt' }), ctx());
    expect((await getWaiting('s1'))?.kind).toBe('permission');
    await handleHook('notification', inp({ notification_type: 'idle_prompt' }), ctx());
    expect((await getWaiting('s1'))?.kind).toBe('permission');
    await handleHook('notification', inp({ notification_type: 'elicitation_url_dialog' }), ctx());
    expect((await getWaiting('s1'))?.kind).toBe('input');
    await handleHook('notification', inp({ notification_type: 'auth_success' }), ctx());
    expect((await getWaiting('s1'))?.kind).toBe('input');
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), ctx());
    expect(await getWaiting('s1')).toBeNull();
    await handleHook('notification', inp({ notification_type: 'agent_needs_input' }), ctx());
    expect((await getWaiting('s1'))?.kind).toBe('input');
  });

  it('stores the resolved claude pid, not the parent pid', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(42), resolvePid: async () => 999 });
    expect((await getRegistration('s1'))?.pid).toBe(999);
  });

  it('hub failure: keeps registration and tells the user where to look, without leaking a url', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), {
      ...ctx(),
      ensureHub: async () => {
        throw new Error('hub did not start');
      },
    });
    expect((await getRegistration('s1'))?.disconnectedAt).toBeUndefined();
    const fail = `AI Chat Center: the hub failed to start. See ${path.join(paths().logDir, 'hook.log')}`;
    expect(out(r).hookSpecificOutput.additionalContext).toBe(`${fail}\nAI Chat Center key: ${await keyOf()}`);
    expect(out(r).systemMessage).toBe(fail);
    expect(r.stdout).not.toContain('token');
    expect(fs.readFileSync(path.join(paths().logDir, 'hook.log'), 'utf8')).toContain('hub did not start');
  });

  it('hub failure: hook.log masks an app link token and a key in the error, and keeps hashes and addresses', async () => {
    // Fake values only (another hub's token, a key): a bare 64-hex hash is not a secret and stays.
    const fakeToken = 'f0'.repeat(32);
    const hash = 'deadbeef'.repeat(8);
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), {
      ...ctx(),
      ensureHub: async () => {
        throw new Error(`Command failed: open http://127.0.0.1:7777/#token=${fakeToken} AI Chat Center key: fake-key-123456 commit ${hash} http://localhost:4000/graphql`);
      },
    });
    const text = fs.readFileSync(path.join(paths().logDir, 'hook.log'), 'utf8');
    expect(text).not.toContain(fakeToken);
    expect(text).not.toContain('fake-key-123456');
    expect(text).toContain(`Command failed: open http://127.0.0.1:7777/#token=•••• AI Chat Center key: [redacted] commit ${hash} http://localhost:4000/graphql`);
  });

  it('/cc re-run records the transcript path and folder Claude Code reports now (session moved into a worktree)', async () => {
    await register({ sessionId: 's1', transcriptPath: '/p/-x/s1.jsonl', cwd: '/x', pid: 42, connectedAt: '2020-01-01T00:00:00.000Z' });
    await handleHook('prompt-submit', inp({ prompt: '/cc', transcript_path: '/p/-x--claude-worktrees-w/s1.jsonl', cwd: '/x/.claude/worktrees/w' }), ctx());
    const r = await getRegistration('s1');
    expect(r?.transcriptPath).toBe('/p/-x--claude-worktrees-w/s1.jsonl');
    expect(r?.cwd).toBe('/x/.claude/worktrees/w');
    expect(r?.connectedAt).toBe('2020-01-01T00:00:00.000Z');
  });
  it('/cc re-run keeps connectedAt; after /cc off it starts fresh', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t', cwd: '/x', pid: 42, connectedAt: '2020-01-01T00:00:00.000Z' });
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect((await getRegistration('s1'))?.connectedAt).toBe('2020-01-01T00:00:00.000Z');
    await handleHook('prompt-submit', inp({ prompt: '/cc off' }), ctx());
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const r = await getRegistration('s1');
    expect(r?.connectedAt).not.toBe('2020-01-01T00:00:00.000Z');
    expect(r?.disconnectedAt).toBeUndefined();
    expect(r?.disconnectReason).toBeUndefined();
  });

  // Audit R4-M2: an older hub that could not be verified is not stopped; /cc says so to the user.
  it('a notice from ensureHub is shown to the user and added to the status lines', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), {
      ensureHub: async (notice?: (m: string) => void) => (notice?.('AI Chat Center: an older AI Chat Center hub could not be verified'), URL_),
      resolvePid: async () => 42,
    });
    const o = out(r);
    expect(o.hookSpecificOutput.additionalContext.split('\n')).toContain('AI Chat Center: an older AI Chat Center hub could not be verified');
    expect(o.systemMessage).toContain('could not be verified');
    expect(fs.readFileSync(path.join(paths().logDir, 'hook.log'), 'utf8')).toContain('could not be verified');
  });
  it('notification ignored for disconnected session', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t', cwd: '/x', pid: 42 });
    await handleHook('prompt-submit', inp({ prompt: '/cc off' }), ctx());
    await handleHook('notification', inp({ notification_type: 'permission_prompt' }), ctx());
    expect(await getWaiting('s1')).toBeNull();
  });
});

describe('Node.js too old', () => {
  it('/cc on a Node.js older than 18 says so and how to fix it, without connecting', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), nodeVersion: '16.20.2' });
    const o = out(r);
    expect(o.hookSpecificOutput.additionalContext).toBe(`${NODE_TOO_OLD} (16.20.2)`);
    expect(o.systemMessage).toContain('16.20.2');
    expect(o.systemMessage).toMatch(/Node\.js 18 or newer/);
    expect(await getRegistration('s1')).toBeNull();
  });
  it('any form of /cc gets it; other prompts are left alone; Node.js 18 and newer connect as usual', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), { ...ctx(), nodeVersion: '14.0.0' });
    expect(out(r).hookSpecificOutput.additionalContext).toContain(NODE_TOO_OLD);
    expect(await handleHook('prompt-submit', inp({ prompt: 'hello' }), { ...ctx(), nodeVersion: '14.0.0' })).toEqual({ exitCode: 0 });
    const ok = await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), nodeVersion: '18.0.0' });
    expect(out(ok).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
  });
  it('the message follows the language setting', async () => {
    await saveConfig({ language: 'pt-BR' });
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), nodeVersion: '16.0.0' });
    expect(out(r).systemMessage).toMatch(/Node\.js 18 ou mais novo/);
  });
});

describe('hub swap without /cc', () => {
  it('a prompt of a connected session asks for the hub swap check; /cc, unconnected and disconnected sessions do not', async () => {
    let checks = 0;
    const c = { ...ctx(), upgradeHub: () => void checks++ };
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), c);
    expect(checks).toBe(0); // not registered
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), c);
    expect(checks).toBe(0); // /cc runs ensureHub itself
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), c);
    expect(checks).toBe(1);
    await handleHook('prompt-submit', inp({ prompt: '/cc off' }), c);
    await handleHook('prompt-submit', inp({ prompt: 'hello' }), c);
    expect(checks).toBe(1);
  });
  it('a failing check never breaks the prompt hook', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const r = await handleHook('prompt-submit', inp({ prompt: 'hello' }), { ...ctx(), upgradeHub: () => { throw new Error('boom'); } });
    expect(r).toEqual({ exitCode: 0 });
    expect(await isBusy('s1')).toBe(true);
  });
});

describe('ensureHub', () => {
  const writeHub = (port: number, token = 'tok', pid = 1) => {
    fs.mkdirSync(paths().home, { recursive: true });
    fs.writeFileSync(paths().hubJson, JSON.stringify({ pid, port }));
    fs.writeFileSync(paths().token, token);
  };
  const serve = async (handler: (url: URL) => string) => {
    const srv = http.createServer((q, s) => s.end(handler(new URL(q.url!, 'http://x'))));
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    return { srv, port: (srv.address() as { port: number }).port };
  };
  const proofOf = (token: string, challenge: string, port: number, pid: number, version: string) =>
    crypto.createHmac('sha256', token).update(`${challenge}|${port}|${pid}|${version}`).digest('hex');
  /** A health() that answers like a real hub holding `token` and listening on the dialed port. */
  const realHub = (token: string, pid: number, version = VERSION) => async (port: number, challenge: string) => ({
    ok: true as const, version, pid, proof: proofOf(token, challenge, port, pid, version),
  });

  it('checkHealth sends a challenge and returns the proven answer, or null', async () => {
    let seen = '';
    const good = await serve((u) => {
      seen = u.searchParams.get('challenge') ?? '';
      return JSON.stringify({ ok: true, version: 'v', pid: 5, proof: 'p' });
    });
    const legacy = await serve(() => JSON.stringify({ ok: true, pid: 5, version: 'v' }));
    try {
      const c = 'c'.repeat(32);
      expect(await checkHealth(good.port, c)).toEqual({ ok: true, version: 'v', pid: 5, proof: 'p' });
      expect(seen).toBe(c);
      expect(await checkHealth(legacy.port, c)).toBe('unproven');
    } finally {
      good.srv.close();
      legacy.srv.close();
    }
  });

  it('returns the url without spawning when the hub proves the token on disk and has this version', async () => {
    const { srv, port } = await serve((u) => {
      const c = u.searchParams.get('challenge')!;
      return JSON.stringify({ ok: true, version: VERSION, pid: 1, proof: proofOf('tok', c, port, 1, VERSION) });
    });
    writeHub(port);
    let spawned = 0;
    const url = await ensureHub({ spawnHub: () => void spawned++ });
    srv.close();
    expect(url).toBe(`http://127.0.0.1:${port}/#token=tok`);
    expect(spawned).toBe(0);
  });

  // Audit SEC-F1: an impostor on the recorded port (even one echoing the right pid) gets nothing.
  it('a hub that cannot prove the token is foreign: never trusted, its url never returned, a hub is spawned', async () => {
    writeHub(7777, 'tok', 1);
    for (const impostor of [
      async () => ({ ok: true as const, version: VERSION, pid: 1, proof: 'f'.repeat(64) }),
      realHub('other-token', 1),
    ]) {
      let spawned = 0;
      const killed: number[] = [];
      await expect(
        ensureHub({ spawnHub: () => void spawned++, health: impostor, identify: async () => null, kill: (p) => void killed.push(p), pollMs: 5, timeoutMs: 30 }),
      ).rejects.toThrow();
      expect(spawned).toBe(1);
      expect(killed).toEqual([]);
    }
  });

  // Audit S2-N1: a squatter on the recorded port relays the challenge to the real hub on another port.
  // The genuine proof it returns is bound to the real hub's port, so it fails on the port we dialed.
  it('a relayed proof (genuine, but for another port) is rejected: no url for the squatter port', async () => {
    writeHub(7777, 'tok', 1);
    const relay = (realPort: number) => async (_port: number, challenge: string) => realHub('tok', 1)(realPort, challenge);
    let spawned = 0;
    await expect(
      ensureHub({ spawnHub: () => void spawned++, health: relay(7778), pollMs: 5, timeoutMs: 30 }),
    ).rejects.toThrow();
    expect(spawned).toBe(1);
  });

  it('a proven hub of an older version is killed and replaced', async () => {
    writeHub(7777, 'tok', 1234);
    const killed: number[] = [];
    let current = realHub('tok', 1234, '0.0.1');
    const url = await ensureHub({
      health: (p, c) => current(p, c),
      kill: (pid) => void killed.push(pid),
      isAlive: () => false,
      spawnHub: () => {
        writeHub(7778, 'tok2', 4321);
        current = realHub('tok2', 4321);
      },
      pollMs: 5,
    });
    expect(killed).toEqual([1234]);
    expect(url).toBe('http://127.0.0.1:7778/#token=tok2');
  });

  // Audit S2-N4: two installed plugin versions must not keep replacing each other's hub.
  it('a proven hub of a newer version is used as is: never killed, nothing spawned', async () => {
    writeHub(7777, 'tok', 1234);
    const killed: number[] = [];
    let spawned = 0;
    const url = await ensureHub({
      health: realHub('tok', 1234, '99.0.0'),
      kill: (pid) => void killed.push(pid),
      spawnHub: () => void spawned++,
      pollMs: 5,
    });
    expect(url).toBe('http://127.0.0.1:7777/#token=tok');
    expect(killed).toEqual([]);
    expect(spawned).toBe(0);
  });
  it('compares versions as semver, not as strings', async () => {
    const { compareVersions } = await import('../../src/hooks/ensureHub.js');
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('0.2.0', '0.2.1')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(Number.isNaN(compareVersions('garbage', '1.0.0'))).toBe(true);
  });

  it('spawns when hub is down and polls until healthy', async () => {
    let spawned = 0;
    let up = false;
    const url = await ensureHub({
      spawnHub: () => {
        spawned++;
        writeHub(7777);
        setTimeout(() => (up = true), 30);
      },
      health: async (p, c) => (up ? realHub('tok', 1)(p, c) : null),
      pollMs: 5,
    });
    expect(spawned).toBe(1);
    expect(url).toBe('http://127.0.0.1:7777/#token=tok');
  });

  // Audit R3-F4: a hub stalled for a moment (load, antivirus, resume from sleep) got a twin that rotated
  // the token while the first kept running with the old one. While the recorded pid is alive and the
  // hub does not answer, keep asking (about 5 s) before starting another.
  it('a recorded hub that is alive but slow to answer is waited for, not replaced', async () => {
    writeHub(7777, 'tok', 777);
    let calls = 0;
    const ok = realHub('tok', 777);
    let spawned = 0;
    const url = await ensureHub({
      health: async (p, c) => (++calls <= 3 ? null : ok(p, c)),
      isAlive: (pid) => pid === 777,
      spawnHub: () => void spawned++,
      pollMs: 5,
      stalledWaitMs: 2000,
    });
    expect(spawned).toBe(0);
    expect(calls).toBe(4);
    expect(url).toContain('127.0.0.1:7777/');
  });
  it('a recorded hub whose pid is dead is not waited for', async () => {
    writeHub(7777, 'tok', 777);
    let calls = 0;
    let spawned = 0;
    await expect(
      ensureHub({ health: async () => (calls++, null), isAlive: () => false, spawnHub: () => void spawned++, pollMs: 5, timeoutMs: 30, stalledWaitMs: 2000 }),
    ).rejects.toThrow();
    expect(spawned).toBe(1);
    // one check of the recorded hub, then only the post-spawn polls (bounded by timeoutMs)
    expect(calls).toBeLessThan(12);
  });
  it('a foreign answer (bad proof) is not waited for', async () => {
    writeHub(7777, 'tok', 777);
    let calls = 0;
    let spawned = 0;
    const t = Date.now();
    await expect(
      ensureHub({
        health: async () => (calls++, { ok: true as const, version: VERSION, pid: 777, proof: 'f'.repeat(64) }),
        identify: async () => null,
        isAlive: () => true,
        spawnHub: () => void spawned++,
        pollMs: 5,
        timeoutMs: 30,
        stalledWaitMs: 5000,
      }),
    ).rejects.toThrow();
    expect(spawned).toBe(1);
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it('rejects when hub never comes up', async () => {
    await expect(
      ensureHub({ spawnHub: () => {}, health: async () => null, pollMs: 5, timeoutMs: 50 }),
    ).rejects.toThrow();
  });

  // Audit R4-M2 / R4-L2: older hubs of our own that cannot prove the token (0.1.0 answers a version-only
  // health), a proven 0.2.1 hub, and the refused case. Real HTTP servers, the default checkHealth.
  describe('older hubs and the upgrade path', () => {
    const TOK = 'a'.repeat(64);
    /** Every Authorization header any fake hub received (the token on disk must never reach a foreign one). */
    const bearers: string[] = [];
    /**
     * A fake hub: `/api/health` as `version` answers it, and `/api/config` behind the bearer `token`.
     * `proofs`: true = the current proof format; false = 0.1.0 (`{ ok, pid, version }`, no proof); '0.2.0' =
     * no pid unchallenged, a proof WITHOUT the port when challenged. `pidInHealth: false` leaves the pid out
     * of every answer; `anyBearer` accepts any bearer (a foreign server answering 200 to everything).
     */
    const fakeHub = async (
      version: string,
      pid: number,
      token: string,
      proofs: boolean | '0.2.0',
      extra: { pidInHealth?: boolean; anyBearer?: boolean } = {},
    ) => {
      const srv = http.createServer((q, s) => {
        const u = new URL(q.url!, 'http://x');
        if (q.headers.authorization) bearers.push(q.headers.authorization);
        if (u.pathname === '/api/health') {
          const c = u.searchParams.get('challenge');
          const port = (srv.address() as { port: number }).port;
          let body: Record<string, unknown>;
          if (proofs === '0.2.0') {
            body = c
              ? { ok: true, version, pid, proof: crypto.createHmac('sha256', token).update(`${c}|${pid}|${version}`).digest('hex') }
              : { ok: true, version };
          } else body = proofs && c ? { ok: true, version, pid, proof: proofOf(token, c, port, pid, version) } : proofs ? { ok: true, version } : { ok: true, pid, version };
          if (extra.pidInHealth === false) delete body.pid;
          return void s.end(JSON.stringify(body));
        }
        if (!extra.anyBearer && q.headers.authorization !== `Bearer ${token}`) {
          s.writeHead(401);
          return void s.end('{"error":"unauthorized"}');
        }
        s.end('{"language":"en"}');
      });
      await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
      return { srv, port: (srv.address() as { port: number }).port };
    };
    /** spawnHub: starts a current hub (tok2, pid 9999) and records it in hub.json. */
    const spawnCurrent = (servers: http.Server[]) => async () => {
      const h = await fakeHub(VERSION, 9999, 'b'.repeat(64), true);
      servers.push(h.srv);
      writeHub(h.port, 'b'.repeat(64), 9999);
    };
    const run = async (o: {
      version: string;
      pid: number;
      token?: string;
      proofs: boolean | '0.2.0';
      alive?: (pid: number) => boolean;
      pidInHealth?: boolean;
      anyBearer?: boolean;
    }) => {
      bearers.length = 0;
      const old = await fakeHub(o.version, o.pid, o.token ?? TOK, o.proofs, { pidInHealth: o.pidInHealth, anyBearer: o.anyBearer });
      const servers = [old.srv];
      writeHub(old.port, TOK, 4242);
      const killed: number[] = [];
      const notices: string[] = [];
      let spawned = 0;
      const spawn = spawnCurrent(servers);
      const t = Date.now();
      try {
        const url = await ensureHub({
          kill: (pid) => void killed.push(pid),
          isAlive: o.alive ?? ((pid) => pid === 4242 && killed.length === 0),
          spawnHub: () => void (spawned++, spawn()),
          notice: (m) => void notices.push(m),
          pollMs: 10,
          timeoutMs: 3000,
          stalledWaitMs: 5000,
        });
        return { url, killed, notices, spawned, ms: Date.now() - t, oldPort: old.port };
      } finally {
        for (const s of servers) s.close();
      }
    };

    it('checkHealth tells a refused connection and a version-only answer apart from a timeout', async () => {
      const legacy = await serve(() => JSON.stringify({ ok: true, pid: 5, version: '0.1.0' }));
      const free = await serve(() => '');
      const freePort = free.port;
      free.srv.close();
      try {
        const c = 'c'.repeat(32);
        expect(await checkHealth(legacy.port, c)).toBe('unproven');
        expect(await checkHealth(freePort, c)).toBe('refused');
      } finally {
        legacy.srv.close();
      }
    });
    it('0.1.0 (version-only health, pid and token match): killed, then replaced at once', async () => {
      const r = await run({ version: '0.1.0', pid: 4242, proofs: false });
      expect(r.killed).toEqual([4242]);
      expect(r.spawned).toBe(1);
      expect(r.notices).toEqual([]);
      expect(r.url).toMatch(/#token=b{64}$/);
      expect(r.ms).toBeLessThan(2500); // no 5 s "stalled hub" wait for an answer that has no proof
    });
    it('0.2.1 (the same proof format, older version): killed and replaced', async () => {
      const r = await run({ version: '0.2.1', pid: 4242, proofs: true });
      expect(r.killed).toEqual([4242]);
      expect(r.url).toMatch(/#token=b{64}$/);
    });
    it('an older-looking hub that does not accept the token on disk is never killed: the user is told', async () => {
      const r = await run({ version: '0.1.0', pid: 4242, token: 'c'.repeat(64), proofs: false });
      expect(r.killed).toEqual([]);
      expect(r.spawned).toBe(1);
      expect(r.notices).toHaveLength(1);
      expect(r.notices[0]).toMatch(/older AI Chat Center hub/);
      expect(r.notices[0]).toMatch(/restart/i);
    });
    it('an older-looking hub whose pid is not the one in hub.json is never killed: the user is told', async () => {
      const r = await run({ version: '0.1.0', pid: 5555, proofs: false });
      expect(r.killed).toEqual([]);
      expect(r.notices).toHaveLength(1);
    });
    // Audit S5-M1: a listener on a stale hub.json's port that leaves out the pid and answers 200 to anything
    // (r5/repro-kill-foreign.mjs) made /cc SIGTERM whatever process now has hub.json's pid, and sent it the token.
    it('a version-only answer WITHOUT a pid, 200 to any bearer: nothing is killed, the token is never sent', async () => {
      const r = await run({ version: '0.1.0', pid: 4242, proofs: false, pidInHealth: false, anyBearer: true });
      expect(r.killed).toEqual([]);
      expect(bearers.some((b) => b.includes(TOK))).toBe(false);
      expect(r.spawned).toBe(1);
      expect(r.notices).toHaveLength(1);
    });
    it('a version-only answer without a pid (token accepted): a missing pid is never accepted', async () => {
      const r = await run({ version: '0.1.0', pid: 4242, proofs: false, pidInHealth: false });
      expect(r.killed).toEqual([]);
      expect(bearers.some((b) => b.includes(TOK))).toBe(false);
      expect(r.notices).toHaveLength(1);
    });
    it('a 0.1.0-looking answer with the right pid that accepts a random bearer is foreign: no token, no kill', async () => {
      const r = await run({ version: '0.1.0', pid: 4242, proofs: false, anyBearer: true });
      expect(r.killed).toEqual([]);
      expect(bearers.some((b) => b.includes(TOK))).toBe(false);
      expect(bearers.length).toBeGreaterThan(0); // only the random probe was sent
    });
    it('0.2.0 (pid only in the challenged answer, proof without the port), pid and token match: killed and replaced', async () => {
      const r = await run({ version: '0.2.0', pid: 4242, proofs: '0.2.0' });
      expect(r.killed).toEqual([4242]);
      expect(r.notices).toEqual([]);
      expect(r.url).toMatch(/#token=b{64}$/);
    });
    it('0.2.0-format foreign: its pid is not the one in hub.json: never killed, no token sent', async () => {
      const r = await run({ version: '0.2.0', pid: 5555, proofs: '0.2.0' });
      expect(r.killed).toEqual([]);
      expect(bearers.some((b) => b.includes(TOK))).toBe(false);
      expect(r.notices).toHaveLength(1);
    });
    it('0.2.0-format foreign: right pid but 200 to a random bearer: never killed, no token sent', async () => {
      const r = await run({ version: '0.2.0', pid: 4242, proofs: '0.2.0', anyBearer: true });
      expect(r.killed).toEqual([]);
      expect(bearers.some((b) => b.includes(TOK))).toBe(false);
    });
    it('0.2.0-format without any pid: never killed, no token sent', async () => {
      const r = await run({ version: '0.2.0', pid: 4242, proofs: '0.2.0', pidInHealth: false });
      expect(r.killed).toEqual([]);
      expect(bearers.some((b) => b.includes(TOK))).toBe(false);
    });
    // The namespace variant: a proven hub reports its own pid, which may name another process outside its
    // pid namespace (a container with host networking). Only hub.json's pid, when the two agree, is stopped.
    it('a proven older hub whose reported pid differs from hub.json is not killed: the user is told', async () => {
      const r = await run({ version: '0.2.1', pid: 5555, proofs: true });
      expect(r.killed).toEqual([]);
      expect(r.spawned).toBe(1);
      expect(r.notices).toHaveLength(1);
    });
    it('a recorded pid that is dead: nothing is killed, no notice', async () => {
      const r = await run({ version: '0.1.0', pid: 4242, proofs: false, alive: () => false });
      expect(r.killed).toEqual([]);
      expect(r.notices).toEqual([]);
      expect(r.spawned).toBe(1);
    });
    it('a foreign answer (not an AI Chat Center version): nothing is killed, no notice', async () => {
      const r = await run({ version: 'nginx', pid: 4242, proofs: false });
      expect(r.killed).toEqual([]);
      expect(r.notices).toEqual([]);
    });
    it('a refused connection is not waited for, even when the recorded pid is alive (pid reuse)', async () => {
      const free = await serve(() => '');
      const port = free.port;
      free.srv.close();
      writeHub(port, TOK, 4242);
      const servers: http.Server[] = [];
      const spawn = spawnCurrent(servers);
      const t = Date.now();
      try {
        await ensureHub({ isAlive: () => true, kill: () => {}, spawnHub: () => void spawn(), pollMs: 10, timeoutMs: 3000, stalledWaitMs: 5000 });
        expect(Date.now() - t).toBeLessThan(2500);
      } finally {
        for (const s of servers) s.close();
      }
    });
  });

  it('starts the hub detached, hidden, from the home directory (not the session folder)', () => {
    expect(hubSpawnOptions()).toMatchObject({ detached: true, stdio: 'ignore', windowsHide: true, cwd: os.homedir() });
  });
});

describe('answers command and turn origin', () => {
  const block = (key: string) => `[AI Chat Center message id=x key=${key}]\ntexto\n[/AI Chat Center message]`;

  it('isCcCommand parses answers on/off', () => {
    expect(isCcCommand('/cc answers on')).toBe('answers-on');
    expect(isCcCommand('/ai-chat-center:cc  ANSWERS  off ')).toBe('answers-off');
    expect(isCcCommand('/cc answers')).toBe('unknown');
  });

  it('/cc answers on|off saves the flag, works without a session', async () => {
    const on = await handleHook('prompt-submit', inp({ prompt: '/cc answers on' }), ctx());
    expect(out(on).hookSpecificOutput.additionalContext).toContain(ANSWERS_ON);
    expect(out(on).systemMessage).toBeTruthy();
    expect((await loadConfig()).answersFromApp).toBe(true);
    const off = await handleHook('prompt-submit', inp({ prompt: '/cc answers off' }), ctx());
    expect(out(off).hookSpecificOutput.additionalContext).toContain(ANSWERS_OFF);
    expect((await loadConfig()).answersFromApp).toBe(false);
  });

  it('isCcCommand parses terminal on/off', () => {
    expect(isCcCommand('/cc terminal on')).toBe('terminal-on');
    expect(isCcCommand('/ai-chat-center:cc  Terminal  OFF ')).toBe('terminal-off');
    expect(isCcCommand('/cc terminal')).toBe('unknown');
  });

  it('/cc terminal on|off saves terminal mode, works without a session', async () => {
    const on = await handleHook('prompt-submit', inp({ prompt: '/cc terminal on' }), ctx());
    expect(out(on).hookSpecificOutput.additionalContext).toContain(TERMINAL_ON);
    expect(out(on).systemMessage).toContain('/ai-chat-center:cc terminal off');
    expect((await loadConfig()).terminalMode).toBe(true);
    const off = await handleHook('prompt-submit', inp({ prompt: '/cc terminal off' }), ctx());
    expect(out(off).hookSpecificOutput.additionalContext).toContain(TERMINAL_OFF);
    expect((await loadConfig()).terminalMode).toBe(false);
  });

  it('isCcCommand parses updates on/off', () => {
    expect(isCcCommand('/cc updates on')).toBe('updates-on');
    expect(isCcCommand('/ai-chat-center:cc  UPDATES  off ')).toBe('updates-off');
    expect(isCcCommand('/cc updates')).toBe('unknown');
    expect(isCcCommand('/cc update off')).toBe('unknown');
  });

  it('/cc updates on|off saves the update check setting, works without a session', async () => {
    expect((await loadConfig()).checkUpdates).toBe(true);
    const off = await handleHook('prompt-submit', inp({ prompt: '/ai-chat-center:cc updates off' }), ctx());
    expect(out(off).hookSpecificOutput.additionalContext).toContain(UPDATES_OFF);
    expect(out(off).systemMessage).toContain('/ai-chat-center:cc updates on');
    expect((await loadConfig()).checkUpdates).toBe(false);
    const on = await handleHook('prompt-submit', inp({ prompt: '/cc updates on' }), ctx());
    expect(out(on).hookSpecificOutput.additionalContext).toContain(UPDATES_ON);
    expect(out(on).systemMessage).toContain('/ai-chat-center:cc updates off');
    expect((await loadConfig()).checkUpdates).toBe(true);
  });

  it('isCcCommand parses phone on/off', () => {
    expect(isCcCommand('/cc phone on')).toBe('phone-on');
    expect(isCcCommand('/ai-chat-center:cc  PHONE  off ')).toBe('phone-off');
    expect(isCcCommand('/cc phone')).toBe('unknown');
  });

  it('/cc phone on saves phone access with the network it is in now; off turns it off; nothing secret is printed', async () => {
    const lanIfaces = () => ({
      docker0: [{ address: '172.17.0.1', netmask: '255.255.0.0', family: 'IPv4' as const, mac: '', internal: false, cidr: '172.17.0.1/16' }],
      wlp2s0: [{ address: '192.168.1.23', netmask: '255.255.255.0', family: 'IPv4' as const, mac: '', internal: false, cidr: '192.168.1.23/24' }],
    });
    const asked: string[] = [];
    const readGateway = async (iface: string) => (asked.push(iface), { ip: '192.168.1.1', mac: 'A4-2B-B0-11-22-33' });
    const on = await handleHook('prompt-submit', inp({ prompt: '/ai-chat-center:cc phone on' }), { ...ctx(), networkInterfaces: lanIfaces, readGateway, platform: 'linux' as const });
    expect(out(on).hookSpecificOutput.additionalContext).toBe(`${PHONE_ON} (port 7800)`);
    expect(out(on).systemMessage).toContain('192.168.1.0/24');
    expect(out(on).systemMessage).toContain('/ai-chat-center:cc phone off');
    expect(out(on).systemMessage).not.toMatch(/https?:\/\//);
    expect(out(on).systemMessage).not.toContain('router');
    // The range, its interface and its router: a café on the same range has another router.
    expect(asked).toEqual(['wlp2s0']);
    expect((await loadConfig()).phoneNetwork).toEqual({ cidr: '192.168.1.0/24', iface: 'wlp2s0', gateway: '192.168.1.1', gatewayMac: 'a4:2b:b0:11:22:33' });
    expect((await loadConfig()).phoneAccess).toBe(true);
    // No router readable: saved without it, and the reply says leaving the network needs /cc phone on again.
    const blind = await handleHook('prompt-submit', inp({ prompt: '/cc phone on' }), { ...ctx(), networkInterfaces: lanIfaces, readGateway: async () => null, platform: 'linux' as const });
    expect(out(blind).systemMessage).toContain('router of this network could not be identified');
    expect((await loadConfig()).phoneNetwork).toEqual({ cidr: '192.168.1.0/24', iface: 'wlp2s0' });
    const win = await handleHook('prompt-submit', inp({ prompt: '/cc phone on' }), { ...ctx(), networkInterfaces: lanIfaces, readGateway, platform: 'win32' as const });
    expect(out(win).systemMessage).toContain('experimental');
    const off = await handleHook('prompt-submit', inp({ prompt: '/cc phone off' }), ctx());
    expect(out(off).hookSpecificOutput.additionalContext).toBe(PHONE_OFF);
    expect((await loadConfig()).phoneAccess).toBe(false);
  });

  it('/cc phone on without a private network changes nothing', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc phone on' }), { ...ctx(), networkInterfaces: () => ({ lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4' as const, mac: '', internal: true, cidr: '127.0.0.1/8' }] }) });
    expect(out(r).hookSpecificOutput.additionalContext).toBe(PHONE_NO_NETWORK);
    expect((await loadConfig()).phoneAccess).toBe(false);
  });

  it('isCcCommand parses window on/off', () => {
    expect(isCcCommand('/cc window on')).toBe('window-on');
    expect(isCcCommand('/ai-chat-center:cc  WINDOW  off ')).toBe('window-off');
    expect(isCcCommand('/cc window')).toBe('unknown');
    expect(isCcCommand('/cc window maybe')).toBe('unknown');
  });

  it('isCcCommand parses usage on/off', () => {
    expect(isCcCommand('/cc usage on')).toBe('usage-on');
    expect(isCcCommand('/ai-chat-center:cc USAGE off')).toBe('usage-off');
    expect(isCcCommand('/cc usage')).toBe('unknown');
  });

  it('/cc usage on|off runs the status line installer, works without a session, reports a failure', async () => {
    const calls: string[] = [];
    let removed: 'restored' | 'changed-since' = 'restored';
    let fail = false;
    const statusline = {
      install: async () => (calls.push('install'), fail ? ('failed' as const) : ('installed' as const)),
      remove: async () => (calls.push('remove'), removed),
      refresh: async () => void calls.push('refresh'),
    };
    const on = await handleHook('prompt-submit', inp({ prompt: '/cc usage on' }), { ...ctx(), statusline });
    expect(out(on).hookSpecificOutput.additionalContext).toBe(USAGE_ON);
    expect(out(on).systemMessage).toMatch(/usage off/);
    const off = await handleHook('prompt-submit', inp({ prompt: '/cc usage off' }), { ...ctx(), statusline });
    expect(out(off).hookSpecificOutput.additionalContext).toBe(USAGE_OFF);
    removed = 'changed-since';
    const off2 = await handleHook('prompt-submit', inp({ prompt: '/cc usage off' }), { ...ctx(), statusline });
    expect(out(off2).systemMessage).not.toBe(out(off).systemMessage);
    fail = true;
    const bad = await handleHook('prompt-submit', inp({ prompt: '/cc usage on' }), { ...ctx(), statusline });
    expect(out(bad).hookSpecificOutput.additionalContext).toContain(USAGE_FAILED);
    expect(calls).toEqual(['install', 'remove', 'remove', 'install']);
  });

  it('/cc refreshes the wrapper only while usage is on', async () => {
    const calls: string[] = [];
    const statusline = { install: async () => 'installed' as const, remove: async () => 'restored' as const, refresh: async () => void calls.push('refresh') };
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), statusline });
    expect(calls).toEqual([]);
    fs.mkdirSync(paths().home, { recursive: true });
    fs.writeFileSync(paths().statuslineFile, JSON.stringify({ original: null }));
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), statusline });
    expect(calls).toEqual(['refresh']);
  });

  it('/cc tells the user when the status line record is unsigned; usage on that signs it shows the command', async () => {
    const statusline = { install: async () => 'resigned' as const, remove: async () => 'restored' as const, refresh: async () => {} };
    fs.mkdirSync(paths().home, { recursive: true });
    fs.writeFileSync(paths().statuslineFile, JSON.stringify({ original: { type: 'command', command: 'mine.sh' } }));
    const cc = out(await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...ctx(), statusline }));
    expect(cc.systemMessage).toContain('not signed');
    expect(cc.hookSpecificOutput.additionalContext).not.toContain('not signed'); // for the user, not the model
    const on = out(await handleHook('prompt-submit', inp({ prompt: '/cc usage on' }), { ...ctx(), statusline }));
    expect(on.hookSpecificOutput.additionalContext).toContain(USAGE_ON);
    expect(on.systemMessage).toContain('mine.sh');
  });

  it('/cc window on|off saves the flag, works without a session', async () => {
    const on = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), { ...ctx(), findBrowser: () => '/usr/bin/chromium' });
    expect(out(on).hookSpecificOutput.additionalContext).toContain(WINDOW_ON);
    expect(out(on).systemMessage).toBeTruthy();
    expect(out(on).systemMessage).not.toMatch(/Chrome, Chromium/);
    expect((await loadConfig()).openWindow).toBe(true);
    expect((await loadConfig()).answersFromApp).toBe(false);
    const off = await handleHook('prompt-submit', inp({ prompt: '/cc window off' }), ctx());
    expect(out(off).hookSpecificOutput.additionalContext).toContain(WINDOW_OFF);
    expect((await loadConfig()).openWindow).toBe(false);
  });

  it('/cc window on installs the launcher (with a note), off removes it, /cc refreshes it while on', async () => {
    const calls: string[] = [];
    const launcher = { install: (c: string) => (calls.push(`install:${c}`), true), remove: () => void calls.push('remove') };
    const c = { ...ctx(), findBrowser: () => '/usr/bin/chromium', launcher };
    const on = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), c);
    expect(out(on).systemMessage).toMatch(/shortcut was added to your apps .*Start menu on Windows/);
    expect(calls).toEqual(['install:Follow and answer your Claude Code sessions']);
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), { ...c, fetch: (async () => new Response('{"live":true}')) as never });
    expect(calls).toHaveLength(2);
    await handleHook('prompt-submit', inp({ prompt: '/cc window off' }), c);
    expect(calls.at(-1)).toBe('remove');
    // no browser: no launcher; a failing install never breaks the hook
    calls.length = 0;
    await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), { ...c, findBrowser: () => null });
    expect(calls).toEqual([]);
    const boom = { ...c, launcher: { install: () => { throw new Error('EACCES'); }, remove: () => {} } };
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), boom);
    expect(out(r).hookSpecificOutput.additionalContext).toContain(WINDOW_ON);
    expect(out(r).systemMessage).not.toMatch(/launcher/);
  });

  it('/cc window on with no display says the window will not open from here', async () => {
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), { ...ctx(), findBrowser: () => '/usr/bin/chromium', platform: 'linux' as NodeJS.Platform, env: {} });
    expect(out(r).systemMessage).toMatch(/No graphical display here/);
    expect(out(r).hookSpecificOutput.additionalContext).toContain(WINDOW_ON);
  });

  it('/cc window on adds a localized note when no browser is found', async () => {
    const none = { ...ctx(), findBrowser: () => null };
    expect(out(await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), none)).systemMessage).toMatch(/No Chrome, Chromium or Edge found/);
    await saveConfig({ language: 'pt-BR' });
    expect(out(await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), none)).systemMessage).toMatch(/Nenhum Chrome, Chromium ou Edge encontrado/);
  });

  it('/cc window on without Chrome but with a default browser says the app opens in a tab, and keeps the launcher', async () => {
    const calls: string[] = [];
    const c = { ...ctx(), findDefaultOpener: () => ({ cmd: '/usr/bin/open', args: [] }), launcher: { install: () => { calls.push('install'); return true; }, remove: () => {} } };
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), c);
    expect(out(r).systemMessage).toMatch(/open in a tab of your default browser/);
    expect(out(r).systemMessage).not.toMatch(/the link is still shown/);
    expect(calls).toEqual(['install']);
  });

  describe('/cc with the openWindow flag', () => {
    const HUB = 'http://127.0.0.1:7777/#token=tok-secret';
    const CODE = 'ab12'.repeat(16);
    const spawned: { cmd: string; args: string[] }[] = [];
    const fetched: string[] = [];
    const winCtx = (o: { browser?: string | null; status?: number; live?: boolean; opener?: boolean; platform?: NodeJS.Platform; env?: Record<string, string> } = {}) => ({
      ensureHub: async () => HUB,
      env: o.env ?? { DISPLAY: ':0' },
      findDefaultOpener: () => (o.opener ? { cmd: '/usr/bin/open', args: [] } : null),
      platform: o.platform ?? ('linux' as NodeJS.Platform),
      resolvePid: async (): Promise<number | null> => 42,
      findBrowser: () => (o.browser === undefined ? '/usr/bin/chromium' : o.browser),
      fetch: (async (url: string) => {
        fetched.push(url);
        return new Response(JSON.stringify(o.live ? { live: true } : { code: CODE }), { status: o.status ?? 200 });
      }) as never,
      spawn: ((cmd: string, args: string[]) => {
        spawned.push({ cmd, args });
        return { unref() {}, on() { return this; } };
      }) as never,
    });
    beforeEach(() => {
      spawned.length = 0;
      fetched.length = 0;
    });
    const hookLog = () => {
      try {
        return fs.readFileSync(path.join(paths().logDir, 'hook.log'), 'utf8');
      } catch {
        return '';
      }
    };

    it('flag off: /cc opens no window', async () => {
      await saveConfig({ openWindow: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx());
      expect(out(r).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
      expect(fetched).toHaveLength(0);
      expect(spawned).toHaveLength(0);
    });

    it('no saved choice: the window is on by default', async () => {
      await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx());
      expect(spawned).toHaveLength(1);
    });

    it('flag on: /cc opens the app window at #pair=<code>, never with the token, and still shows the link', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/ai-chat-center:cc' }), winCtx());
      expect(out(r).systemMessage).toBe(`AI Chat Center is ready: ${HUB}`);
      expect(fetched).toEqual(['http://127.0.0.1:7777/api/pair-code']);
      expect(spawned).toEqual([{ cmd: '/usr/bin/chromium', args: [`--app=http://127.0.0.1:7777/#pair=${CODE}`, '--new-window'] }]);
      expect(JSON.stringify(spawned)).not.toContain('tok-secret');
      expect(out(r).hookSpecificOutput.additionalContext).not.toContain('tok-secret');
      expect(hookLog()).not.toContain('tok-secret');
    });

    it('flag on, the app is already open: /cc opens no second window', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ live: true }));
      expect(out(r).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
      expect(out(r).systemMessage).toBe(`AI Chat Center is ready: ${HUB}`);
      expect(fetched).toEqual(['http://127.0.0.1:7777/api/pair-code']);
      expect(spawned).toHaveLength(0);
    });

    it('flag on, no browser: no window, no pair code, same reply', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ browser: null }));
      expect(out(r).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
      expect(fetched).toHaveLength(0);
      expect(spawned).toHaveLength(0);
    });

    it('no Chrome: opens a tab of the default browser with #pair=<code>; on macOS the reply gives the Add to Dock tip', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ browser: null, opener: true, platform: 'darwin' }));
      expect(spawned).toEqual([{ cmd: '/usr/bin/open', args: [`http://127.0.0.1:7777/#pair=${CODE}`] }]);
      expect(out(r).systemMessage).toBe(`AI Chat Center is ready: ${HUB}\nOpened in a browser tab. In Safari (macOS Sonoma or newer), File > Add to Dock gives the app its own window.`);
      expect(JSON.stringify(spawned)).not.toContain('tok-secret');
      expect(hookLog()).not.toContain(CODE);
    });

    it('Linux with no display (SSH): /cc starts no browser and says why; macOS needs no DISPLAY', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ env: {} }));
      expect(spawned).toHaveLength(0);
      expect(out(r).systemMessage).toBe(`AI Chat Center is ready: ${HUB}\nNo graphical display here (DISPLAY and WAYLAND_DISPLAY are not set, as over SSH), so the app window was not opened. The link works only in a browser on this machine, or through an SSH tunnel to its port.`);
      expect(out(r).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
      await saveConfig({ language: 'pt-BR' });
      expect(out(await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ env: {} }))).systemMessage).toMatch(/Sem tela gráfica/);
      await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ env: {}, platform: 'darwin' }));
      expect(spawned).toHaveLength(1);
      // WSL without WSLg: no DISPLAY, but the Windows browser still opens, as before.
      const wsl = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ env: { WSL_DISTRO_NAME: 'Ubuntu' } }));
      expect(spawned).toHaveLength(2);
      expect(out(wsl).systemMessage).not.toMatch(/Sem tela gráfica|No graphical display/);
    });

    it('no Chrome on Linux: a tab, no Safari tip; an app tab already open: nothing opens and no tip', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ browser: null, opener: true }));
      expect(spawned).toHaveLength(1);
      expect(out(r).systemMessage).toBe(`AI Chat Center is ready: ${HUB}`);
      spawned.length = 0;
      const r2 = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ browser: null, opener: true, live: true, platform: 'darwin' }));
      expect(spawned).toHaveLength(0);
      expect(out(r2).systemMessage).toBe(`AI Chat Center is ready: ${HUB}`);
    });

    it('flag on, hub refuses the pair code: /cc still connects, the failure goes to hook.log only', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), winCtx({ status: 401 }));
      expect(r.exitCode).toBe(0);
      expect(out(r).systemMessage).toBe(`AI Chat Center is ready: ${HUB}`);
      expect(out(r).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
      expect(out(r).hookSpecificOutput.additionalContext).not.toMatch(/window|401/i);
      expect(spawned).toHaveLength(0);
      expect(hookLog()).toMatch(/app window.*401/);
      expect(hookLog()).not.toContain('tok-secret');
    });

    it('flag on, the browser fails to start later: the async error goes to hook.log without the url', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      let handler: ((e: Error) => void) | undefined;
      const c = {
        ...winCtx(),
        spawn: (() => ({ unref() {}, on(ev: string, h: (e: Error) => void) { if (ev === 'error') handler = h; return this; } })) as never,
      };
      const r = await handleHook('prompt-submit', inp({ prompt: '/cc' }), c);
      expect(out(r).hookSpecificOutput.additionalContext).toContain('AI Chat Center: connected');
      handler!(new Error('spawn /usr/bin/chromium ENOENT'));
      expect(hookLog()).toMatch(/app window.*ENOENT/);
      expect(hookLog()).not.toContain(CODE);
      expect(hookLog()).not.toContain('tok-secret');
    });

    it('flag on, hub failed to start: no window attempt', async () => {
      await saveConfig({ openWindow: true, terminalMode: false });
      const c = { ...winCtx(), ensureHub: async () => { throw new Error('boom'); } };
      await handleHook('prompt-submit', inp({ prompt: '/cc' }), c);
      expect(fetched).toHaveLength(0);
      expect(spawned).toHaveLength(0);
    });
  });

  it('/cc window on|off in an active session records the typed turn like answers', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    await setTurnOrigin('s1', 'app');
    await setWaiting('s1', 'input');
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc window on' }), ctx());
    expect(out(r).hookSpecificOutput.additionalContext).toContain(WINDOW_ON);
    expect((await loadConfig()).openWindow).toBe(true);
    expect(await getTurnOrigin('s1')).toBe('terminal');
    expect(await isBusy('s1')).toBe(true);
    expect(await getWaiting('s1')).toBeNull();
  });

  it('records the turn origin on an active session', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    const key = await keyOf();
    await handleHook('prompt-submit', inp({ prompt: `wake\n${block(key)}` }), ctx());
    expect(await getTurnOrigin('s1')).toBe('app');
    await handleHook('prompt-submit', inp({ prompt: block('other') }), ctx());
    expect(await getTurnOrigin('s1')).toBe('terminal');
    await handleHook('prompt-submit', inp({ prompt: block(key) }), ctx());
    await handleHook('prompt-submit', inp({ prompt: 'oi' }), ctx());
    expect(await getTurnOrigin('s1')).toBe('terminal');
  });

  it('/cc answers on|off in an active session still records the typed turn (busy, waiting cleared, origin terminal)', async () => {
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    await setTurnOrigin('s1', 'app');
    await setWaiting('s1', 'input');
    expect(await getWaiting('s1')).not.toBeNull();
    const r = await handleHook('prompt-submit', inp({ prompt: '/cc answers on' }), ctx());
    expect(out(r).hookSpecificOutput.additionalContext).toContain(ANSWERS_ON);
    expect((await loadConfig()).answersFromApp).toBe(true);
    expect(await getTurnOrigin('s1')).toBe('terminal');
    expect(await isBusy('s1')).toBe(true);
    expect(await getWaiting('s1')).toBeNull();
  });

  it('/cc removes the pending questions of the session (left by a killed hook)', async () => {
    const dir = paths().questionsDir('s1');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'tu1.json'), JSON.stringify({ toolUseId: 'tu1', questions: [], createdAt: '2026-01-01T00:00:00.000Z' }));
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('/cc clears the turn origin', async () => {
    await setTurnOrigin('s1', 'app');
    await handleHook('prompt-submit', inp({ prompt: '/cc' }), ctx());
    expect(await getTurnOrigin('s1')).toBeNull();
  });
});

describe('prompt-submit effort', () => {
  const active = async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, version: VERSION, protocol: PROTOCOL });
  };
  it('records effort.level for an active session on each prompt', async () => {
    await active();
    await handleHook('prompt-submit', inp({ prompt: 'hi', effort: { level: 'high' } }), ctx());
    expect(await getEffort('s1')).toBe('high');
    await handleHook('prompt-submit', inp({ prompt: 'hi', effort: { level: 'low' } }), ctx());
    expect(await getEffort('s1')).toBe('low');
  });
  it('without effort (older Claude Code), or a bad one: nothing recorded, nothing breaks', async () => {
    await active();
    expect(await handleHook('prompt-submit', inp({ prompt: 'hi' }), ctx())).toEqual({ exitCode: 0 });
    for (const e of [{}, { level: 5 }, { level: 'X Y' }, null, 'high']) {
      await handleHook('prompt-submit', inp({ prompt: 'hi', effort: e as never }), ctx());
    }
    expect(await getEffort('s1')).toBeNull();
  });
  it('does not record for a session that is not connected', async () => {
    await handleHook('prompt-submit', inp({ prompt: 'hi', effort: { level: 'high' } }), ctx());
    expect(await getEffort('s1')).toBeNull();
  });
  it('an I/O error while recording effort never breaks the prompt hook', async () => {
    await active();
    const f = paths().metaFile('s1');
    fs.mkdirSync(f, { recursive: true }); // a directory where the file goes: the write fails
    expect(await handleHook('prompt-submit', inp({ prompt: 'hi', effort: { level: 'high' } }), ctx())).toEqual({ exitCode: 0 });
    expect(await isBusy('s1')).toBe(true);
  });
});

describe('permission mode', () => {
  const active = async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, version: VERSION, protocol: PROTOCOL });
  };
  it('prompt-submit and notification record permission_mode for an active session', async () => {
    await active();
    await handleHook('prompt-submit', inp({ prompt: 'hi', permission_mode: 'auto' }), ctx());
    expect(await getMode('s1')).toBe('auto');
    await handleHook('notification', inp({ notification_type: 'permission_prompt', permission_mode: 'default' }), ctx());
    expect(await getMode('s1')).toBe('default');
  });
  it('a missing or bad mode, or a session not connected: nothing recorded, nothing breaks', async () => {
    expect(await handleHook('prompt-submit', inp({ prompt: 'hi', permission_mode: 'plan' }), ctx())).toEqual({ exitCode: 0 });
    expect(await getMode('s1')).toBeNull();
    await active();
    for (const m of [undefined, 5, 'x y', '../x']) {
      expect(await handleHook('prompt-submit', inp({ prompt: 'hi', permission_mode: m as never }), ctx())).toEqual({ exitCode: 0 });
    }
    expect(await getMode('s1')).toBeNull();
  });
});
