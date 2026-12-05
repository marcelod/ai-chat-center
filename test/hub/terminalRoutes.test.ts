import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHub } from '../../src/hub/server.js';
import type { Provider } from '../../src/hub/provider.js';
import type { LiveSession } from '../../src/shared/types.js';
import { TooManyTerminalsError, type TerminalManager, type TerminalSubscriber } from '../../src/hub/terminal.js';
import { saveConfig } from '../../src/core/config.js';
import { register } from '../../src/core/registry.js';
import { tmpDir } from '../helpers/tmp.js';

const TOKEN = 'a'.repeat(64);
const TICKET = 'b'.repeat(64);
const LEASE = 'd'.repeat(32);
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

type Stub = TerminalManager & { subs: TerminalSubscriber[]; openCalls: unknown[][]; inputs: [string, string][]; resizes: unknown[][]; closes: unknown[][]; leaves: unknown[][]; openState: boolean; closeAll: ReturnType<typeof vi.fn> };
function stubTerminals(): Stub {
  const s = {
    subs: [] as TerminalSubscriber[],
    openCalls: [] as unknown[][],
    inputs: [] as [string, string][],
    resizes: [] as unknown[][],
    closes: [] as unknown[][],
    leaves: [] as unknown[][],
    openState: false,
    tooMany: false,
    openSessions: () => (s.openState ? ['s1'] : []),
    open(sid: string, bgId: string, cols: number, rows: number, configDir?: string) {
      if (s.tooMany) throw new TooManyTerminalsError();
      s.openCalls.push([sid, bgId, cols, rows, configDir]);
      s.openState = true;
      return { ticket: TICKET, lease: LEASE };
    },
    isOpen: () => s.openState,
    ticketOk: (sid: string, t: string) => sid === 's1' && t === TICKET,
    subLeases: [] as (string | undefined)[],
    subscribe(_sid: string, sub: TerminalSubscriber, lease?: string) {
      s.subs.push(sub);
      s.subLeases.push(lease);
      sub.frame('FULL');
      return () => {};
    },
    full: false,
    input: (sid: string, d: string) => {
      s.inputs.push([sid, d]);
      return !s.full;
    },
    resize: (...a: unknown[]) => s.resizes.push(a),
    close: (...a: unknown[]) => s.closes.push(a),
    leave: (...a: unknown[]) => s.leaves.push(a),
    closeAll: vi.fn(async () => {}),
  };
  return s as unknown as Stub;
}

const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });

let secretsOf: (() => string[]) | null = null;
async function start(terminals: Stub, over: { platform?: NodeJS.Platform; list?: LiveSession[]; type?: (id: string, t: string) => Promise<void> } = {}) {
  secretsOf = null;
  hub = await createHub({
    provider: provider(),
    token: TOKEN,
    port: 0,
    staticDir: path.join(home, 'nope'),
    pollMs: 20,
    log: (m) => logs.push(m),
    bg: {
      listLive: async () => over.list ?? [bgLive()],
      platform: over.platform ?? 'linux',
      terminals: (secrets) => {
        secretsOf = secrets;
        return terminals;
      },
      terminalWatchMs: 30,
      type: over.type ?? vi.fn(async () => {}),
    },
  });
  return new URL(hub.url);
}

function req(u: URL, p: string, o: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: u.port, path: p, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${u.port}`, ...o.headers } }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: b }));
    });
    r.on('error', reject);
    r.end(o.body);
  });
}
function stream(u: URL, p: string) {
  return new Promise<{ status: number; next: (re: RegExp) => Promise<string>; close: () => void }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: u.port, path: p, headers: { host: `127.0.0.1:${u.port}` } }, (res) => {
      let buf = '';
      const waiters: { re: RegExp; ok: (s: string) => void }[] = [];
      res.setEncoding('utf8');
      res.on('data', (c) => {
        buf += c;
        for (const w of [...waiters]) if (w.re.test(buf)) { waiters.splice(waiters.indexOf(w), 1); w.ok(buf); }
      });
      resolve({ status: res.statusCode!, next: (re) => new Promise((ok) => (re.test(buf) ? ok(buf) : waiters.push({ re, ok }))), close: () => r.destroy() });
    });
    r.on('error', () => {});
    r.on('close', () => {});
    r.end();
    void reject;
  });
}

const auth = { authorization: `Bearer ${TOKEN}` };
const json = { ...auth, 'content-type': 'application/json' };
const ticketH = { ...auth, 'x-terminal-ticket': TICKET };
const openT = (u: URL, body: unknown = { cols: 120, rows: 40 }) => req(u, '/api/sessions/s1/terminal', { method: 'POST', headers: json, body: JSON.stringify(body) });

beforeEach(async () => {
  home = tmpDir('acc-termr-');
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

describe('POST /api/sessions/:sid/terminal', () => {
  it('403 terminal-off while terminal mode is off', async () => {
    await saveConfig({ terminalMode: false });
    const t = stubTerminals();
    const r = await openT(await start(t));
    expect(r.status).toBe(403);
    expect(JSON.parse(r.body).code).toBe('terminal-off');
    expect(t.openCalls).toEqual([]);
  });
  it('501 on Windows, 409 for an interactive session, 401 without the token', async () => {
    await saveConfig({ terminalMode: true });
    expect((await openT(await start(stubTerminals(), { platform: 'win32' }))).status).toBe(501);
    await hub!.close();
    const t = stubTerminals();
    const u = await start(t, { list: [bgLive({ kind: 'interactive', bgId: undefined })] });
    const r = await openT(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('not-background');
    expect((await req(u, '/api/sessions/s1/terminal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(401);
  });
  it('opens the attach and returns the ticket; 400 for a bad size; 429 when two are open', async () => {
    await saveConfig({ terminalMode: true });
    const t = stubTerminals();
    const u = await start(t);
    const r = await openT(u);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ ticket: TICKET, lease: LEASE });
    expect(t.openCalls).toEqual([['s1', '5e1b5e9b', 120, 40, undefined]]);
    expect((await openT(u, { cols: 'x', rows: 40 })).status).toBe(400);
    (t as unknown as { tooMany: boolean }).tooMany = true;
    const busy = await openT(u);
    expect(busy.status).toBe(429);
    expect(JSON.parse(busy.body).code).toBe('too-many-terminals');
  });
});

describe('POST /api/sessions/:sid/terminal with a custom config dir', () => {
  it("passes the session's CLAUDE_CONFIG_DIR to the terminal", async () => {
    await saveConfig({ terminalMode: true });
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, configDir: '/cfg/work' });
    const t = stubTerminals();
    expect((await openT(await start(t))).status).toBe(200);
    expect(t.openCalls).toEqual([['s1', '5e1b5e9b', 120, 40, '/cfg/work']]);
  });
});

describe('terminal stream, input, resize, close', () => {
  beforeEach(async () => {
    await saveConfig({ terminalMode: true });
  });
  it('stream needs the token and the ticket, then sends frames', async () => {
    const t = stubTerminals();
    const u = await start(t);
    expect((await req(u, `/api/sessions/s1/terminal/stream?ticket=${TICKET}`)).status).toBe(401);
    expect((await req(u, `/api/sessions/s1/terminal/stream?token=${TOKEN}&ticket=${'c'.repeat(64)}`)).status).toBe(403);
    const s = await stream(u, `/api/sessions/s1/terminal/stream?token=${TOKEN}&ticket=${TICKET}`);
    expect(s.status).toBe(200);
    await s.next(/event: frame\ndata: "FULL"/);
    t.subs[0].frame('\x1b[1;1Hhi');
    await s.next(/data: "\\u001b\[1;1Hhi"/);
    t.subs[0].notice('agent-view');
    await s.next(/event: notice\ndata: \{"code":"agent-view"\}/);
    t.subs[0].closed('exited');
    await s.next(/event: closed\ndata: \{"reason":"exited"\}/);
    s.close();
  });
  it('input needs the ticket header, is limited to 64 KB and rate-limited', async () => {
    const t = stubTerminals();
    const u = await start(t);
    expect((await req(u, '/api/sessions/s1/terminal/input', { method: 'POST', headers: auth, body: 'ls\r' })).status).toBe(403);
    expect((await req(u, '/api/sessions/s1/terminal/input', { method: 'POST', headers: ticketH, body: 'ls\r' })).status).toBe(204);
    expect(t.inputs).toEqual([['s1', 'ls\r']]);
    expect((await req(u, '/api/sessions/s1/terminal/input', { method: 'POST', headers: ticketH, body: Buffer.alloc(65 * 1024, 97) })).status).toBe(413);
    const all = await Promise.all(Array.from({ length: 101 }, () => req(u, '/api/sessions/s1/terminal/input', { method: 'POST', headers: ticketH, body: 'a' })));
    expect(all.some((r) => r.status === 429)).toBe(true);
  });
  it('the stream says which open it belongs to (its lease)', async () => {
    const t = stubTerminals();
    const u = await start(t);
    const s = await stream(u, `/api/sessions/s1/terminal/stream?token=${TOKEN}&ticket=${TICKET}&lease=${LEASE}`);
    await s.next(/FULL/);
    s.close();
    expect((t as unknown as { subLeases: unknown[] }).subLeases).toEqual([LEASE]);
  });
  it('input the attach cannot take yet (pipe full): 429 terminal-busy, so the app sends it again', async () => {
    const t = stubTerminals();
    const u = await start(t);
    (t as unknown as { full: boolean }).full = true;
    const r = await req(u, '/api/sessions/s1/terminal/input', { method: 'POST', headers: ticketH, body: 'ls\r' });
    expect(r.status).toBe(429);
    expect(JSON.parse(r.body).code).toBe('terminal-busy');
  });
  it('resize and close need the ticket; close needs the lease of this open', async () => {
    const t = stubTerminals();
    const u = await start(t);
    const h = { ...ticketH, 'content-type': 'application/json' };
    expect((await req(u, '/api/sessions/s1/terminal/resize', { method: 'POST', headers: json, body: '{"cols":100,"rows":30}' })).status).toBe(403);
    expect((await req(u, '/api/sessions/s1/terminal/resize', { method: 'POST', headers: h, body: '{"cols":100,"rows":30}' })).status).toBe(204);
    expect(t.resizes).toEqual([['s1', 100, 30]]);
    expect((await req(u, '/api/sessions/s1/terminal/resize', { method: 'POST', headers: h, body: '{"cols":1.5,"rows":"a"}' })).status).toBe(400);
    expect((await req(u, '/api/sessions/s1/terminal', { method: 'DELETE', headers: auth })).status).toBe(403);
    expect((await req(u, '/api/sessions/s1/terminal', { method: 'DELETE', headers: ticketH })).status).toBe(400);
    expect((await req(u, '/api/sessions/s1/terminal', { method: 'DELETE', headers: { ...ticketH, 'x-terminal-lease': LEASE } })).status).toBe(204);
    // Only this tab's hold is released: the terminal closes when the last holder leaves.
    expect(t.leaves).toEqual([['s1', LEASE]]);
    expect(t.closes).toEqual([]);
  });
  it('/cc terminal off closes an open terminal (reason disabled)', async () => {
    const t = stubTerminals();
    await saveConfig({ terminalMode: true });
    const u = await start(t);
    expect((await openT(u)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 100));
    expect(t.closes).toEqual([]);
    await saveConfig({ terminalMode: false });
    await vi.waitFor(() => expect(t.closes).toContainEqual(['s1', 'disabled']), { timeout: 1000 });
  });
  it('a key created while a terminal is open is masked too', async () => {
    const t = stubTerminals();
    await saveConfig({ terminalMode: true });
    const u = await start(t);
    expect((await openT(u)).status).toBe(200);
    const key = 'c'.repeat(32);
    expect(secretsOf!()).not.toContain(key);
    await register({ sessionId: 's2', transcriptPath: '/t2.jsonl', cwd: '/y', pid: 43, key });
    await vi.waitFor(() => expect(secretsOf!()).toContain(key), { timeout: 1000 });
  });
  it('closing the hub closes every terminal', async () => {
    const t = stubTerminals();
    await start(t);
    await hub!.close();
    hub = undefined;
    expect(t.closeAll).toHaveBeenCalled();
  });
  it('no log line carries frame data', async () => {
    const t = stubTerminals();
    const u = await start(t);
    const s = await stream(u, `/api/sessions/s1/terminal/stream?token=${TOKEN}&ticket=${TICKET}`);
    await s.next(/FULL/);
    t.subs[0].frame('SECRET-FRAME');
    await s.next(/SECRET-FRAME/);
    s.close();
    expect(logs.join('\n')).not.toContain('SECRET-FRAME');
    expect(logs.join('\n')).not.toContain('FULL');
  });
});

describe('commands while a terminal is open', () => {
  it('command is refused while a terminal is open', async () => {
    const type = vi.fn(async () => {});
    const t = stubTerminals();
    t.openState = true;
    const u = await start(t, { type });
    const r = await req(u, '/api/sessions/s1/command', { method: 'POST', headers: json, body: JSON.stringify({ text: '/compact' }) });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('terminal-open');
    expect(type).not.toHaveBeenCalled();
  });
  it('connect is refused while a terminal is open', async () => {
    const type = vi.fn(async () => {});
    const t = stubTerminals();
    t.openState = true;
    const u = await start(t, { type, list: [bgLive({ sessionId: '00000000-0000-4000-8000-000000000001' })] });
    const r = await req(u, '/api/background/5e1b5e9b/connect', { method: 'POST', headers: auth });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('terminal-open');
    expect(type).not.toHaveBeenCalled();
  });
  it('opening a terminal is refused while the app is typing a command into the session', async () => {
    await saveConfig({ terminalMode: true });
    let done: () => void = () => {};
    const type = vi.fn(() => new Promise<void>((r) => (done = r)));
    const t = stubTerminals();
    const u = await start(t, { type });
    const cmd = req(u, '/api/sessions/s1/command', { method: 'POST', headers: json, body: JSON.stringify({ text: '/compact' }) });
    await vi.waitFor(() => expect(type).toHaveBeenCalled(), { timeout: 1000 });
    const r = await openT(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('command-typing');
    expect(t.openCalls).toEqual([]);
    done();
    expect((await cmd).status).toBe(200);
    expect((await openT(u)).status).toBe(200);
  });
  it('opening a terminal is refused while Connect is typing /cc into the session', async () => {
    await saveConfig({ terminalMode: true });
    const sid = '00000000-0000-4000-8000-000000000001';
    let done: () => void = () => {};
    const type = vi.fn(() => new Promise<void>((r) => (done = r)));
    const t = stubTerminals();
    const u = await start(t, { type, list: [bgLive({ sessionId: sid })] });
    const connect = req(u, '/api/background/5e1b5e9b/connect', { method: 'POST', headers: auth });
    await vi.waitFor(() => expect(type).toHaveBeenCalled(), { timeout: 1000 });
    await register({ sessionId: sid, transcriptPath: '/t3.jsonl', cwd: '/x', pid: 44 });
    const r = await req(u, `/api/sessions/${sid}/terminal`, { method: 'POST', headers: json, body: JSON.stringify({ cols: 120, rows: 40 }) });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('command-typing');
    done();
    expect((await connect).status).toBe(200);
  });
  it('/cc terminal on cannot be typed by the app', async () => {
    const type = vi.fn(async () => {});
    const u = await start(stubTerminals(), { type });
    const r = await req(u, '/api/sessions/s1/command', { method: 'POST', headers: json, body: JSON.stringify({ text: '/cc terminal on' }) });
    expect(r.status).toBe(403);
    expect(type).not.toHaveBeenCalled();
  });
});

void fs;
