// Switching the permission mode (spec 2026-12-15-permission-mode): reading Claude Code's screen, the Shift+Tab
// loop, and the chat and terminal routes. The screens are Claude Code 2.1.347's, captured live (account, user,
// host and paths replaced).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHub, type HubOptions } from '../../src/hub/server.js';
import type { Provider } from '../../src/hub/provider.js';
import type { LiveSession } from '../../src/shared/types.js';
import { openAttachScreen, readModeScreen, switchMode, type ModeScreen } from '../../src/hub/modeSwitch.js';
import { CommandUnsupportedError } from '../../src/hub/bgSessions.js';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { KnownMode, PermissionTarget } from '../../src/shared/permissionModes.js';
import { toNewSessionMode, toTarget } from '../../src/shared/permissionModes.js';
import type { TerminalManager } from '../../src/hub/terminal.js';
import { register } from '../../src/core/registry.js';
import { setBusy } from '../../src/core/busy.js';
import { getMode, setMode } from '../../src/core/meta.js';
import { tmpDir } from '../helpers/tmp.js';

const DIR = path.join(__dirname, '../fixtures/claude-code/2.1.347/mode-screens');
const screen = (name: string) => fs.readFileSync(path.join(DIR, `${name}.txt`), 'utf8').split('\n');

const FOOTER: Record<KnownMode, string> = {
  default: '  ⏸ manual mode on · ← 5 agents',
  acceptEdits: '  ⏵⏵ accept edits on (shift+tab to cycle) · ← 5 agents',
  plan: '  ⏸ plan mode on (shift+tab to cycle) · ← 5 agents',
  auto: '  ⏵⏵ auto mode on (shift+tab to cycle) · ← 5 agents',
  bypassPermissions: '  ⏵⏵ bypass permissions on (shift+tab to cycle)',
  dontAsk: "  ⏵⏵ don't ask on",
};
/** The idle screen of the fixture with another footer. */
function idleWith(footer: string): string[] {
  const rows = screen('idle-manual');
  const i = rows.findIndex((r) => r.includes('manual mode on'));
  return [...rows.slice(0, i), footer, ...rows.slice(i + 1)];
}

/** A session that moves along `cycle` on each Shift+Tab, as Claude Code does. */
class FakeSession implements ModeScreen {
  presses = 0;
  /** Rows to show instead (a dialog), or a function of the press count. */
  override: string[] | null = null;
  stuckAfter = Infinity;
  blankAfter = Infinity;
  constructor(
    private cycle: KnownMode[],
    public mode: KnownMode,
  ) {}
  rows() {
    if (this.presses >= this.blankAfter) return [];
    return this.override ?? idleWith(FOOTER[this.mode]);
  }
  shiftTab() {
    this.presses++;
    if (this.presses > this.stuckAfter) return;
    const i = this.cycle.indexOf(this.mode);
    this.mode = this.cycle[(i + 1) % this.cycle.length] ?? this.cycle[0];
  }
}
const FULL: KnownMode[] = ['default', 'acceptEdits', 'plan', 'bypassPermissions', 'auto'];
const USUAL: KnownMode[] = ['default', 'acceptEdits', 'plan', 'auto'];
const fast = { timeoutMs: 20, pollMs: 5, sleep: async () => {} };

describe('reading the screen', () => {
  it('reads the prompt box and the mode of each captured idle screen', () => {
    expect(readModeScreen(screen('idle-manual'))).toEqual({ prompt: true, mode: 'default' });
    expect(readModeScreen(screen('idle-acceptEdits'))).toEqual({ prompt: true, mode: 'acceptEdits' });
    expect(readModeScreen(screen('idle-plan'))).toEqual({ prompt: true, mode: 'plan' });
    expect(readModeScreen(screen('idle-auto'))).toEqual({ prompt: true, mode: 'auto' });
    // Text typed in the prompt does not change what the footer says.
    expect(readModeScreen(screen('idle-typed-text'))).toEqual({ prompt: true, mode: 'default' });
  });
  it('the documented Bypass and Don\'t ask footers', () => {
    expect(readModeScreen(idleWith(FOOTER.bypassPermissions)).mode).toBe('bypassPermissions');
    expect(readModeScreen(idleWith(FOOTER.dontAsk)).mode).toBe('dontAsk');
  });
  it('a menu or a dialog is not a free prompt: the slash suggestions, the help dialog, a selection with ❯', () => {
    expect(readModeScreen(screen('slash-suggestions')).prompt).toBe(false);
    expect(readModeScreen(screen('help-dialog'))).toEqual({ prompt: false, mode: null });
    const rows = idleWith(FOOTER.default);
    const top = rows.findIndex((r) => r.startsWith('❯')) - 1;
    const dialog = [...rows.slice(0, top - 3), ' Do you want to create probe.txt?', ' ❯ 1. Yes', '   2. No', ...rows.slice(top)];
    expect(readModeScreen(dialog).prompt).toBe(false);
    // A dialog drawn instead of the prompt box: no box at all.
    expect(readModeScreen([' Do you want to proceed?', ' ❯ 1. Yes', '   2. No', '', FOOTER.default]).prompt).toBe(false);
  });
  it('an unknown or cut footer reads as no mode (never guessed)', () => {
    expect(readModeScreen(idleWith('  ⏵⏵ some new mode on')).mode).toBeNull();
    expect(readModeScreen(idleWith('  ⏵⏵ accept ed')).mode).toBeNull();
    expect(readModeScreen(idleWith('')).mode).toBeNull();
  });
});

describe('the Shift+Tab loop', () => {
  it('presses until the footer shows the target, checking each press', async () => {
    const s = new FakeSession(USUAL, 'default');
    expect(await switchMode(s, 'plan', fast)).toEqual({ outcome: 'switched', mode: 'plan', presses: 2 });
    expect(s.mode).toBe('plan');
    // Plan → Manual goes on around the cycle, through Automatic.
    expect(await switchMode(s, 'default', fast)).toEqual({ outcome: 'switched', mode: 'default', presses: 2 });
  });
  it('already in the target: nothing pressed', async () => {
    const s = new FakeSession(USUAL, 'auto');
    expect(await switchMode(s, 'auto', fast)).toEqual({ outcome: 'already', mode: 'auto', presses: 0 });
    expect(s.presses).toBe(0);
  });
  it('a mode not in this session\'s cycle: a full turn, back where it started', async () => {
    const s = new FakeSession(['default', 'acceptEdits', 'plan'], 'acceptEdits'); // auto mode not available
    expect(await switchMode(s, 'auto', fast)).toEqual({ outcome: 'unavailable', mode: 'acceptEdits', presses: 3 });
    expect(s.mode).toBe('acceptEdits');
    const b = new FakeSession(USUAL, 'plan');
    expect((await switchMode(b, 'bypassPermissions', fast)).outcome).toBe('unavailable');
    expect(b.mode).toBe('plan');
  });
  it('a dialog on screen: nothing pressed', async () => {
    const s = new FakeSession(USUAL, 'default');
    s.override = screen('help-dialog');
    expect(await switchMode(s, 'plan', fast)).toEqual({ outcome: 'not-at-prompt', mode: null, presses: 0 });
    s.override = screen('slash-suggestions');
    expect((await switchMode(s, 'plan', fast)).outcome).toBe('not-at-prompt');
    expect(s.presses).toBe(0);
  });
  it('an unreadable footer: nothing pressed', async () => {
    const s = new FakeSession(USUAL, 'default');
    s.override = idleWith('  ⏵⏵ something else on');
    expect(await switchMode(s, 'plan', fast)).toEqual({ outcome: 'not-confirmed', mode: null, presses: 0 });
    expect(s.presses).toBe(0);
  });
  it('Don\'t ask is never left: it is not in the cycle, so the app could not bring it back', async () => {
    const s = new FakeSession(USUAL, 'dontAsk');
    expect(await switchMode(s, 'default', fast)).toEqual({ outcome: 'unavailable', mode: 'dontAsk', presses: 0 });
    expect(s.presses).toBe(0);
  });
  it('the footer stops changing: stops at once, with the last mode read', async () => {
    const s = new FakeSession(USUAL, 'default');
    s.stuckAfter = 1;
    expect(await switchMode(s, 'auto', fast)).toEqual({ outcome: 'not-confirmed', mode: 'acceptEdits', presses: 2 });
  });
  it('passes through Bypass on the way to another mode and never stops there', async () => {
    const s = new FakeSession(FULL, 'plan');
    const seen: KnownMode[] = [];
    const watch: ModeScreen = { rows: () => s.rows(), shiftTab: () => (s.shiftTab(), void seen.push(s.mode)) };
    expect(await switchMode(watch, 'default', fast)).toEqual({ outcome: 'switched', mode: 'default', presses: 3 });
    expect(seen).toEqual(['bypassPermissions', 'auto', 'default']);
  });
  it('the screen goes blank right on Bypass (the attach ended): reported with the mode it is in', async () => {
    const s = new FakeSession(FULL, 'plan');
    s.blankAfter = 1;
    // The blank screen never shows a new mode: the switch stops with the last mode read (plan), and the route
    // answers not-confirmed; the next hook tells the real one.
    expect((await switchMode(s, 'default', fast)).outcome).toBe('not-confirmed');
  });
});

describe('the attach used from chat mode', () => {
  it('renders claude attach, reads the footer, and writes nothing but Shift+Tab', async () => {
    const written: string[] = [];
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
    child.stdin.on('data', (d) => written.push(String(d)));
    const spawn = vi.fn((_cmd: string, _args: string[]) => child);
    const CL = '/home/u/.local/bin/claude';
    const p = openAttachScreen('5e1b5e9b', { spawn: spawn as never, claude: () => CL, script: () => '/usr/bin/script', platform: 'linux', env: {}, settleMs: 0 });
    child.stdout.write(screen('idle-plan').join('\r\n'));
    const { screen: s, close } = await p;
    // script and claude by their full paths, never by name.
    expect(spawn.mock.calls[0][0]).toBe('/usr/bin/script');
    expect(spawn.mock.calls[0][1]).toEqual(['-qfec', `'${CL}' attach 5e1b5e9b`, '/dev/null']);
    expect(readModeScreen(await s.rows())).toEqual({ prompt: true, mode: 'plan' });
    await s.shiftTab();
    await new Promise((r) => setImmediate(r));
    expect(written).toEqual(['\x1b[Z']);
    close();
    expect(child.kill).toHaveBeenCalled();
  });
  it('Windows: not available', async () => {
    await expect(openAttachScreen('5e1b5e9b', { platform: 'win32' })).rejects.toBeInstanceOf(CommandUnsupportedError);
  });
});

describe('mode names', () => {
  it('a fixed list; manual is read as default; never free text', () => {
    expect(toTarget('manual')).toBe('default');
    for (const m of ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions']) expect(toTarget(m)).toBe(m);
    for (const m of ['dontAsk', 'Plan', 'plan\r', '/plan', '', null, 7, 'bypass']) expect(toTarget(m)).toBeNull();
    expect(toNewSessionMode('manual')).toBe('default');
    expect(toNewSessionMode('bypassPermissions')).toBeNull();
  });
});

// ---- routes ----

const TOKEN = 'a'.repeat(64);
const TICKET = 'b'.repeat(64);
let home: string;
let prevHome: string | undefined;
let hub: Awaited<ReturnType<typeof createHub>> | undefined;
let logs: string[];

const provider = (): Provider =>
  ({
    listSessions: async () => ({ connected: [], others: [] }),
    events: async () => [],
    poll: async () => [],
    send: vi.fn(async () => ({ id: 'm1' })),
  }) as unknown as Provider;
const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });

/** A terminal manager stub: one open terminal for s1 whose screen is `session`. */
function terminals(session: FakeSession | null) {
  const s = {
    held: false,
    released: 0,
    openSessions: () => (session ? ['s1'] : []),
    isOpen: () => session !== null,
    ticketOk: (sid: string, t: string) => sid === 's1' && t === TICKET,
    modeScreen: () => {
      if (!session || s.held) return null;
      s.held = true;
      return { screen: session, release: () => ((s.held = false), s.released++) };
    },
    closeAll: vi.fn(async () => {}),
  };
  return s;
}

async function start(bg: HubOptions['bg']) {
  hub = await createHub({ provider: provider(), token: TOKEN, port: 0, staticDir: path.join(home, 'nope'), pollMs: 20, log: (m) => logs.push(m), bg: { platform: 'linux', claude: () => '/usr/bin/claude', ...bg } });
  return new URL(hub.url);
}
function req(u: URL, p: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: u.port, path: p, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${u.port}`, ...o.headers } }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve({ status: res.statusCode!, body: b }));
    });
    r.on('error', reject);
    r.end(o.body);
  });
}
const json = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
const chat = (u: URL, mode: unknown, headers: Record<string, string> = json) =>
  req(u, '/api/sessions/s1/permission-mode', { method: 'POST', headers, body: JSON.stringify({ mode }) });
const term = (u: URL, mode: unknown, ticket = TICKET) =>
  req(u, '/api/sessions/s1/terminal/mode', { method: 'POST', headers: { ...json, 'x-terminal-ticket': ticket }, body: JSON.stringify({ mode }) });
const code = (r: { body: string }) => JSON.parse(r.body).code;
const fastSwitch = (s: ModeScreen, t: PermissionTarget) => switchMode(s, t, fast);

beforeEach(async () => {
  home = tmpDir('acc-mode-');
  prevHome = process.env.AI_CHAT_CENTER_HOME;
  process.env.AI_CHAT_CENTER_HOME = home;
  logs = [];
  await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
});
afterEach(async () => {
  await hub?.close();
  hub = undefined;
  if (prevHome === undefined) delete process.env.AI_CHAT_CENTER_HOME;
  else process.env.AI_CHAT_CENTER_HOME = prevHome;
  await fsp.rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

describe('POST /api/sessions/<sid>/permission-mode (chat mode)', () => {
  it('switches through the attach, stores the mode read on screen and closes the attach', async () => {
    const session = new FakeSession(USUAL, 'default');
    const close = vi.fn();
    const modeScreen = vi.fn(async () => ({ screen: session, close }));
    const u = await start({ listLive: async () => [bgLive()], modeScreen, switchMode: fastSwitch });
    const r = await chat(u, 'plan');
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ ok: true, mode: 'plan' });
    expect(modeScreen).toHaveBeenCalledWith('5e1b5e9b');
    expect(close).toHaveBeenCalled();
    expect(await getMode('s1')).toBe('plan');
    expect(logs.some((l) => l.includes('permission mode of s1 to plan: switched'))).toBe(true);
    // manual is Manual.
    expect(JSON.parse((await chat(u, 'manual')).body).mode).toBe('default');
    expect(await getMode('s1')).toBe('default');
  });
  it('400 for anything but a mode of the fixed list; nothing opened', async () => {
    const modeScreen = vi.fn();
    const u = await start({ listLive: async () => [bgLive()], modeScreen });
    for (const m of ['dontAsk', 'xyz', '/plan', 'plan\r', 7, null]) expect((await chat(u, m)).status, String(m)).toBe(400);
    expect(modeScreen).not.toHaveBeenCalled();
  });
  it('403 for Bypass permissions in chat mode, before anything is opened', async () => {
    const modeScreen = vi.fn();
    const u = await start({ listLive: async () => [bgLive()], modeScreen });
    const r = await chat(u, 'bypassPermissions');
    expect(r.status).toBe(403);
    expect(code(r)).toBe('bypass-terminal-only');
    expect(modeScreen).not.toHaveBeenCalled();
  });
  it('409 for a window session, a busy one, or one with a terminal open; 501 on Windows; 401 without the token', async () => {
    const modeScreen = vi.fn();
    let list = [bgLive({ kind: 'interactive', bgId: undefined })];
    const u = await start({ listLive: async () => list, modeScreen });
    let r = await chat(u, 'plan');
    expect([r.status, code(r)]).toEqual([409, 'not-background']);
    list = [bgLive({ status: 'busy' })];
    await setBusy('s1');
    r = await chat(u, 'plan');
    expect([r.status, code(r)]).toEqual([409, 'busy']);
    expect((await chat(u, 'plan', { 'content-type': 'application/json' })).status).toBe(401);
    expect(modeScreen).not.toHaveBeenCalled();
    await hub!.close();
    const t = await start({ listLive: async () => [bgLive()], modeScreen, terminals: terminals(new FakeSession(USUAL, 'default')) as unknown as TerminalManager });
    r = await chat(t, 'plan');
    expect([r.status, code(r)]).toEqual([409, 'terminal-open']);
    await hub!.close();
    const w = await start({ listLive: async () => [bgLive()], modeScreen, platform: 'win32' });
    expect((await chat(w, 'plan')).status).toBe(501);
    expect(modeScreen).not.toHaveBeenCalled();
  });
  it('a mode the session does not have: 409 mode-unavailable, the mode stays', async () => {
    await setMode('s1', 'acceptEdits');
    const session = new FakeSession(['default', 'acceptEdits', 'plan'], 'acceptEdits');
    const u = await start({ listLive: async () => [bgLive()], modeScreen: async () => ({ screen: session, close: () => {} }), switchMode: fastSwitch });
    const r = await chat(u, 'auto');
    expect([r.status, code(r)]).toEqual([409, 'mode-unavailable']);
    expect(await getMode('s1')).toBe('acceptEdits');
  });
  it('a dialog on screen: 409 not-at-prompt; an attach that fails: 502 not-confirmed', async () => {
    const session = new FakeSession(USUAL, 'default');
    session.override = screen('help-dialog');
    const u = await start({ listLive: async () => [bgLive()], modeScreen: async () => ({ screen: session, close: () => {} }), switchMode: fastSwitch });
    const r = await chat(u, 'plan');
    expect([r.status, code(r)]).toEqual([409, 'not-at-prompt']);
    await hub!.close();
    const f = await start({ listLive: async () => [bgLive()], modeScreen: async () => { throw new Error('the session prompt did not show'); } });
    const e = await chat(f, 'plan');
    expect([e.status, code(e)]).toEqual([502, 'not-confirmed']);
  });
  it('stopped mid-cycle: the mode actually reached is stored, so the chip shows it', async () => {
    const session = new FakeSession(USUAL, 'default');
    session.stuckAfter = 1;
    const u = await start({ listLive: async () => [bgLive()], modeScreen: async () => ({ screen: session, close: () => {} }), switchMode: fastSwitch });
    const r = await chat(u, 'auto');
    expect([r.status, code(r)]).toEqual([502, 'not-confirmed']);
    expect(await getMode('s1')).toBe('acceptEdits');
  });
});

describe('POST /api/sessions/<sid>/terminal/mode (terminal mode)', () => {
  it('switches through the open terminal, Bypass permissions included, and releases the held keys', async () => {
    const session = new FakeSession(FULL, 'plan');
    const t = terminals(session);
    const u = await start({ listLive: async () => [bgLive()], terminals: t as unknown as TerminalManager, switchMode: fastSwitch });
    const r = await term(u, 'bypassPermissions');
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).mode).toBe('bypassPermissions');
    expect(await getMode('s1')).toBe('bypassPermissions');
    expect(t.released).toBe(1);
    expect((await term(u, 'default')).status).toBe(200);
    expect(session.mode).toBe('default');
  });
  it('403 without the terminal\'s ticket; 400 for an invalid mode; 409 while busy', async () => {
    const session = new FakeSession(FULL, 'plan');
    let list = [bgLive()];
    const u = await start({ listLive: async () => list, terminals: terminals(session) as unknown as TerminalManager, switchMode: fastSwitch });
    expect((await term(u, 'bypassPermissions', 'c'.repeat(64))).status).toBe(403);
    expect((await term(u, 'dontAsk')).status).toBe(400);
    list = [bgLive({ status: 'busy' })];
    await setBusy('s1');
    const r = await term(u, 'auto');
    expect([r.status, code(r)]).toEqual([409, 'busy']);
    expect(session.presses).toBe(0);
  });
  it('Bypass not allowed for this session (not in its cycle): 409 mode-unavailable', async () => {
    const session = new FakeSession(USUAL, 'default');
    const u = await start({ listLive: async () => [bgLive()], terminals: terminals(session) as unknown as TerminalManager, switchMode: fastSwitch });
    const r = await term(u, 'bypassPermissions');
    expect([r.status, code(r)]).toEqual([409, 'mode-unavailable']);
    expect(session.mode).toBe('default');
  });
});

describe('POST /api/sessions with an initial mode', () => {
  it('passes --permission-mode for the four modes (Manual as manual); refuses Bypass and anything else', async () => {
    const dir = path.join(home, 'proj');
    fs.mkdirSync(dir);
    const started: unknown[] = [];
    const u = await start({ listLive: async () => [], start: async (s) => (started.push(s), { ok: true as const, bgId: '0123abcd' }), home });
    const post = (permissionMode: unknown) => req(u, '/api/sessions', { method: 'POST', headers: json, body: JSON.stringify({ cwd: dir, permissionMode }) });
    expect((await post('plan')).status).toBe(201);
    expect((await post('default')).status).toBe(201);
    expect((await post('')).status).toBe(201);
    expect(started.map((s) => (s as { initialMode?: string }).initialMode)).toEqual(['plan', 'default', undefined]);
    for (const m of ['bypassPermissions', 'dontAsk', 'xyz', 7]) expect((await post(m)).status, String(m)).toBe(400);
    expect(started).toHaveLength(3);
  });
});
