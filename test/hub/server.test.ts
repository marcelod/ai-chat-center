import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createHub, CONNECT_COOLDOWN_MS, WINDOW_FRESH_MS, type HubOptions } from '../../src/hub/server.js';
import { isResuming, resetResumeStates, resumeView } from '../../src/hub/resumeState.js';
import type { LiveSession } from '../../src/shared/types.js';
import { SessionDisconnectedError, SessionProtocolError, type Provider } from '../../src/hub/provider.js';
import type { ProviderChange } from '../../src/shared/types.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import { FOLDER_BLOCKS } from '../../src/shared/updateCheck.js';
import { tmpDir } from '../helpers/tmp.js';
import { fakePng } from '../helpers/png.js';
import { saveConfig, loadConfig } from '../../src/core/config.js';
import { putPending, readAnswer, verifyAnswer } from '../../src/core/questions.js';
import { setBusy, clearBusy } from '../../src/core/busy.js';
import { installSecret } from '../../src/core/secret.js';
import { paths } from '../../src/core/paths.js';
import { ClaudeMissingError } from '../../src/core/claudePath.js';
import { writeStatuslineState } from '../../src/core/statuslineState.js';
import { getDisplayName } from '../../src/core/names.js';
import { isPinned } from '../../src/core/pins.js';
import { register, markDisconnected, markRemoved, getRegistration, isActive, isRemoved, updateRegistration } from '../../src/core/registry.js';

const TOKEN = 'a'.repeat(64);
let home: string;
let hub: Awaited<ReturnType<typeof createHub>> | undefined;
let prevHome: string | undefined;

/** Waits (bounded) until the poll count stays the same for 200 ms: the chain stopped. */
async function stopsPolling(p: { pollCalls: number }): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const n = p.pollCalls;
    await new Promise((r) => setTimeout(r, 200));
    if (p.pollCalls === n) return;
    if (Date.now() > deadline) throw new Error('polling never stopped');
  }
}

function fakeProvider(over: Partial<Provider> = {}): Provider & { pollCalls: number; queue: ProviderChange[][] } {
  const p: any = {
    pollCalls: 0,
    queue: [],
    listSessions: async () => ({ connected: [{ sessionId: 's1', name: 'n', cwd: '/x', state: 'idle', pendingAppMessageIds: [] }], others: [] }),
    events: async () => [],
    poll: async () => {
      p.pollCalls++;
      return p.queue.shift() ?? [];
    },
    send: vi.fn(async () => ({ id: 'm1' })),
    ...over,
  };
  return p;
}

async function start(provider: Provider, extra: { staticDir?: string; pollMs?: number; pollTimeoutMs?: number; now?: () => number; bg?: HubOptions['bg']; changelogFile?: string; log?: (m: string) => void; updates?: HubOptions['updates']; pluginOptions?: HubOptions['pluginOptions']; pairPeer?: HubOptions['pairPeer'] } = {}) {
  // Settings → Plugin never reads the real ~/.claude/settings.json nor the test runner's environment.
  const pluginOptions = { settingsFile: path.join(home, 'claude', 'settings.json'), env: {}, ...extra.pluginOptions };
  // claude is "found" unless a test says otherwise: the routes check it before running it (never the real lookup).
  // The plugins of the machine running the tests never show in the start templates.
  const bg: HubOptions['bg'] = { claude: () => '/usr/bin/claude', listPlugins: async () => [], ...extra.bg };
  hub = await createHub({ provider, token: TOKEN, port: 0, staticDir: extra.staticDir ?? path.join(home, 'nope'), pollMs: extra.pollMs ?? 20, pollTimeoutMs: extra.pollTimeoutMs, now: extra.now, bg, changelogFile: extra.changelogFile, log: extra.log, updates: extra.updates, pluginOptions, pairPeer: extra.pairPeer });
  return new URL(hub.url);
}

function req(u: URL, p: string, o: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const r = http.request(
      { host: '127.0.0.1', port: u.port, path: p, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${u.port}`, ...o.headers } },
      (res) => {
        let b = '';
        res.on('data', (c) => (b += c));
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: b }));
      },
    );
    r.on('error', reject);
    r.end(o.body);
  });
}
const auth = { authorization: `Bearer ${TOKEN}` };
const json = { ...auth, 'content-type': 'application/json' };

function openStream(u: URL, p: string, headers: Record<string, string> = {}) {
  return new Promise<{ res: http.IncomingMessage; req: http.ClientRequest; next: (re: RegExp) => Promise<string> }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: u.port, path: p, headers: { host: `127.0.0.1:${u.port}`, ...headers } }, (res) => {
      let buf = '';
      const waiters: { re: RegExp; ok: (s: string) => void }[] = [];
      res.setEncoding('utf8');
      res.on('data', (c) => {
        buf += c;
        for (const w of [...waiters]) if (w.re.test(buf)) { waiters.splice(waiters.indexOf(w), 1); w.ok(buf); }
      });
      resolve({
        res, req: r,
        next: (re) => new Promise((ok) => { if (re.test(buf)) ok(buf); else waiters.push({ re, ok }); }),
      });
    });
    r.on('error', reject);
    r.end();
  });
}

beforeEach(async () => {
  home = tmpDir('acc-hub-');
  prevHome = process.env.AI_CHAT_CENTER_HOME;
  process.env.AI_CHAT_CENTER_HOME = home;
});
afterEach(async () => {
  await hub?.close();
  hub = undefined;
  if (prevHome === undefined) delete process.env.AI_CHAT_CENTER_HOME; else process.env.AI_CHAT_CENTER_HOME = prevHome;
  await fsp.rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

describe('auth and host checks', () => {
  it('rejects missing token', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions')).status).toBe(401);
    expect((await req(u, '/api/sessions', { headers: { authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await req(u, '/api/sessions', { headers: { authorization: `Bearer ${'b'.repeat(64)}` } })).status).toBe(401);
  });
  it('health needs no token and reveals no pid', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/health');
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ ok: true, version: VERSION });
  });
  // Audit SEC-F1: a squatter on the port could pass the old pid check and receive the token URL.
  // The challenge form proves knowledge of the token: HMAC-SHA256(token, challenge|port|pid|version).
  // Audit S2-N1: the proof binds the port the hub listens on, so a relay on another port is caught.
  it('health with a challenge returns pid and an HMAC proof over challenge, listening port, pid and version', async () => {
    const u = await start(fakeProvider());
    const challenge = crypto.randomBytes(16).toString('hex');
    const r = await req(u, `/api/health?challenge=${challenge}`);
    expect(r.status).toBe(200);
    const body = JSON.parse(r.body);
    const proof = crypto.createHmac('sha256', TOKEN).update(`${challenge}|${u.port}|${process.pid}|${VERSION}`).digest('hex');
    expect(body).toEqual({ ok: true, version: VERSION, pid: process.pid, proof });
    for (const bad of ['xyz', 'a'.repeat(31), 'A'.repeat(32), 'a'.repeat(33)]) {
      expect((await req(u, `/api/health?challenge=${bad}`)).status).toBe(400);
    }
  });
  it('rejects foreign Origin', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions', { headers: { ...auth, origin: 'http://evil.com' } })).status).toBe(403);
    expect((await req(u, '/api/health', { headers: { origin: 'http://evil.com' } })).status).toBe(403);
    expect((await req(u, '/api/sessions', { headers: { ...auth, origin: `http://localhost:${u.port}` } })).status).toBe(200);
  });
  it('rejects foreign Host', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions', { headers: { ...auth, host: 'evil.com' } })).status).toBe(403);
    expect((await req(u, '/', { headers: { host: 'evil.com' } })).status).toBe(403);
    expect((await req(u, '/api/health', { headers: { host: `localhost:${u.port}` } })).status).toBe(200);
  });
  it('token via query rejected outside /api/stream', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, `/api/sessions?token=${TOKEN}`)).status).toBe(401);
    const s = await openStream(u, `/api/stream?token=${TOKEN}`);
    expect(s.res.statusCode).toBe(200);
    s.req.destroy();
  });
  it('security headers present', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/sessions', { headers: auth });
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(Object.keys(r.headers).some((h) => h.startsWith('access-control-'))).toBe(false);
    const h = await req(u, '/');
    expect(h.headers['content-security-policy']).toBe(
      "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src blob:; object-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    expect(h.headers['x-content-type-options']).toBe('nosniff');
    const bad = await req(u, '/api/sessions');
    expect(bad.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('api', () => {
  it('lists sessions', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/sessions', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).connected[0].sessionId).toBe('s1');
  });
  it('lists events', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/sessions/s1/events', { headers: auth });
    expect(JSON.parse(r.body)).toEqual([]);
  });
  it('posts message returns 202 and calls provider.send', async () => {
    const p = fakeProvider();
    const u = await start(p);
    const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: ' hi ' }) });
    expect(r.status).toBe(202);
    expect(JSON.parse(r.body)).toEqual({ id: 'm1' });
    expect(p.send).toHaveBeenCalledWith('s1', ' hi ');
  });
  it('posting to disconnected returns 409', async () => {
    const u = await start(fakeProvider({ send: async (sid) => { throw new SessionDisconnectedError(sid); } }));
    const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: 'x' }) });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body)).toEqual({ error: 'session disconnected', code: 'session-disconnected' });
  });
  // Audit R5-M1: the app tells "restart this session" apart from "disconnected".
  it('posting to a session of another protocol returns 409 with its code', async () => {
    for (const direction of ['older', 'newer'] as const) {
      const u = await start(fakeProvider({ send: async (sid) => { throw new SessionProtocolError(sid, direction); } }));
      const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: 'x' }) });
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body)).toEqual({ error: `session runs ${direction === 'older' ? 'an older' : 'a newer'} version`, code: `session-${direction}-version` });
    }
  });
  it('other errors return generic 500', async () => {
    const u = await start(fakeProvider({ send: async () => { throw new Error('secret detail ' + TOKEN); } }));
    const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: 'x' }) });
    expect(r.status).toBe(500);
    expect(r.body).not.toContain('secret');
  });
  it('empty text returns 400', async () => {
    const u = await start(fakeProvider());
    for (const body of [{ text: '   ' }, { text: 5 }, {}, { text: 'x'.repeat(32_001) }]) {
      const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify(body) });
      expect(r.status).toBe(400);
    }
  });
  it('invalid JSON returns 400', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: '{nope' });
    expect(r.status).toBe(400);
  });
  it('body too large returns 413', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(200_000) }) });
    expect(r.status).toBe(413);
  });
  // Spec 2026-11-30-small-fixes-b: the text limit counts characters, the body limit bytes; a long CJK or emoji
  // message under the text limit got 413.
  it('accepts a message at the text limit whatever its characters or escaping', async () => {
    const p = fakeProvider();
    const u = await start(p);
    const texts = [
      '中'.repeat(32_000), // 3 bytes each in UTF-8
      '😀'.repeat(16_000), // 2 UTF-16 units, 4 bytes each
      '中😀'.repeat(10_666) + '中中', // mixed, 32,000 units
      '\u0001'.repeat(32_000), // escaped as \u0001 by JSON.stringify: 6 bytes each, the worst case
    ];
    for (const text of texts) {
      expect(text.length).toBe(32_000);
      const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text }) });
      expect(r.status).toBe(202);
    }
    expect(p.send).toHaveBeenCalledTimes(texts.length);
    const over = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: '中'.repeat(32_001) }) });
    expect(over.status).toBe(400);
  });
  it('wrong content type returns 415', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: { ...auth, 'content-type': 'text/plain' }, body: '{"text":"x"}' });
    expect(r.status).toBe(415);
  });
  it('config roundtrip', async () => {
    const u = await start(fakeProvider());
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body)).toEqual({ language: 'en', answersFromApp: false, openWindow: true, terminalMode: true, checkUpdates: true, terminal: process.platform !== 'win32', platform: process.platform, plugin: { answers: false, window: true, terminal: true, usage: 'off', updates: true, updatesLocked: false } });
    const put = await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ language: 'pt-BR' }) });
    expect(put.status).toBe(200);
    expect(JSON.parse(put.body)).toMatchObject({ language: 'pt-BR' });
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body)).toEqual({ language: 'pt-BR', answersFromApp: false, openWindow: true, terminalMode: true, checkUpdates: true, terminal: process.platform !== 'win32', platform: process.platform, plugin: { answers: false, window: true, terminal: true, usage: 'off', updates: true, updatesLocked: false } });
  });
  it('invalid language returns 400', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ language: 'xx' }) });
    expect(r.status).toBe(400);
  });
  it('PUT /api/window-size saves a normalized size that GET /api/config returns', async () => {
    const u = await start(fakeProvider());
    const put = await req(u, '/api/window-size', { method: 'PUT', headers: json, body: JSON.stringify({ width: 1400.4, height: 900, extra: 'x' }) });
    expect(put.status).toBe(200);
    expect(JSON.parse(put.body)).toEqual({ windowSize: { width: 1400, height: 900 } });
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body).windowSize).toEqual({ width: 1400, height: 900 });
    await req(u, '/api/window-size', { method: 'PUT', headers: json, body: JSON.stringify({ width: 1e9, height: 1 }) });
    expect((await loadConfig()).windowSize).toEqual({ width: 8192, height: 480 });
  });
  it('PUT /api/window-size refuses no token, a bad body or a non-JSON body, and keeps the other settings', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ language: 'pt-BR', openWindow: false });
    const body = JSON.stringify({ width: 1400, height: 900 });
    expect((await req(u, '/api/window-size', { method: 'PUT', headers: { 'content-type': 'application/json' }, body })).status).toBe(401);
    expect((await req(u, '/api/window-size', { method: 'PUT', headers: json, body: JSON.stringify({ width: '1400', height: 900 }) })).status).toBe(400);
    expect((await req(u, '/api/window-size', { method: 'PUT', headers: json, body: '[]' })).status).toBe(400);
    expect((await req(u, '/api/window-size', { method: 'PUT', headers: { ...auth, 'content-type': 'text/plain' }, body })).status).toBe(415);
    expect((await loadConfig()).windowSize).toBeUndefined();
    await req(u, '/api/window-size', { method: 'PUT', headers: json, body });
    expect(await loadConfig()).toEqual({ language: 'pt-BR', answersFromApp: false, openWindow: false, terminalMode: true, checkUpdates: true, windowSize: { width: 1400, height: 900 } });
  });
  it('PUT /api/config refuses a window size and keeps the saved one', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ windowSize: { width: 1400, height: 900 } });
    const r = await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ language: 'pt-BR', windowSize: { width: 600, height: 600 } }) });
    expect(r.status).toBe(400);
    expect(await loadConfig()).toMatchObject({ language: 'en', windowSize: { width: 1400, height: 900 } });
    await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ language: 'pt-BR' }) });
    expect((await loadConfig()).windowSize).toEqual({ width: 1400, height: 900 });
  });
  it('unknown api route returns 404', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/nope', { headers: auth })).status).toBe(404);
  });
});

describe('session list snapshot (spec 2026-12-01-perf-hub)', () => {
  it('GET /api/sessions answers with currentSessions; a POST invalidates it before and after its handler', async () => {
    const calls: string[] = [];
    const p = fakeProvider({
      currentSessions: async () => (calls.push('current'), { connected: [], others: [] }),
      invalidateSessions: () => void calls.push('invalidate'),
    });
    const u = await start(p);
    expect((await req(u, '/api/sessions', { headers: auth })).status).toBe(200);
    expect(calls).toEqual(['current']);
    calls.length = 0;
    await req(u, '/api/window', { method: 'POST', headers: json, body: JSON.stringify({ id: 'a'.repeat(32) }) });
    expect(calls).toEqual(['invalidate', 'invalidate']);
    calls.length = 0;
    await req(u, '/api/folders', { headers: auth });
    expect(calls).toEqual([]);
  });

  it('a provider without currentSessions is asked for listSessions', async () => {
    const listSessions = vi.fn(async () => ({ connected: [], others: [] }));
    const u = await start(fakeProvider({ listSessions }));
    expect((await req(u, '/api/sessions', { headers: auth })).status).toBe(200);
    expect(listSessions).toHaveBeenCalledTimes(1);
  });
});

describe('answers endpoint', () => {
  const Q = { question: 'Which?', options: [{ label: 'A' }, { label: 'B' }] };
  const post = (u: URL, id: string, body: unknown, sid = 's1') =>
    req(u, `/api/sessions/${sid}/questions/${id}`, { method: 'POST', headers: json, body: JSON.stringify(body) });
  const seed = (id = 'tu1') => putPending('s1', { toolUseId: id, questions: [Q], createdAt: '2026-01-01T00:00:00.000Z' });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });

  it('requires auth and a valid Origin', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions/s1/questions/tu1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(401);
    expect((await req(u, '/api/sessions/s1/questions/tu1', { method: 'POST', headers: { ...json, origin: 'http://evil.com' }, body: '{}' })).status).toBe(403);
  });
  it('403 when answersFromApp is off (answers and release)', async () => {
    const u = await start(fakeProvider());
    await seed();
    expect((await post(u, 'tu1', { answers: { 'Which?': 'A' } })).status).toBe(403);
    expect((await post(u, 'tu1', { release: true })).status).toBe(403);
    expect(await readAnswer('s1', 'tu1')).toBeNull();
  });
  it('202 writes the answer; a second one is 409', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ answersFromApp: true });
    await seed();
    const r = await post(u, 'tu1', { answers: { 'Which?': 'A' } });
    expect(r.status).toBe(202);
    expect(JSON.parse(r.body)).toEqual({ ok: true });
    const a = (await readAnswer('s1', 'tu1'))!;
    expect(a).toMatchObject({ answers: { 'Which?': 'A' } });
    expect(verifyAnswer(a, 's1', 'tu1', await installSecret())).toBe(true); // signed for the ask hook
    expect((await post(u, 'tu1', { release: true })).status).toBe(409);
  });
  it('202 for release', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ answersFromApp: true });
    await seed();
    expect((await post(u, 'tu1', { release: true })).status).toBe(202);
    const a = (await readAnswer('s1', 'tu1'))!;
    expect(a).toMatchObject({ release: true });
    expect(verifyAnswer(a, 's1', 'tu1', await installSecret())).toBe(true);
  });
  it('400 for invalid tool use id, body or answers', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ answersFromApp: true });
    await seed();
    expect((await post(u, 'bad.id', { release: true })).status).toBe(400);
    expect((await post(u, '..%2Fx', { release: true })).status).toBe(400);
    expect((await post(u, 'tu1', {})).status).toBe(400);
    expect((await post(u, 'tu1', { release: false })).status).toBe(400);
    expect((await post(u, 'tu1', 'str')).status).toBe(400);
    expect((await post(u, 'tu1', { answers: { 'Other?': 'A' } })).status).toBe(400);
    expect((await post(u, 'tu1', { answers: { 'Which?': '' } })).status).toBe(400);
    expect(await readAnswer('s1', 'tu1')).toBeNull();
  });
  it('404 when nothing is pending with that id, or the session id is invalid', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ answersFromApp: true });
    expect((await post(u, 'tu1', { release: true })).status).toBe(404);
    await seed('other');
    expect((await post(u, 'tu1', { release: true })).status).toBe(404);
    expect((await post(u, 'tu1', { release: true }, '..%2Fx')).status).toBe(404);
  });
  it('404 when the session is not registered or no longer active (a stale pending question)', async () => {
    const u = await start(fakeProvider());
    await saveConfig({ answersFromApp: true });
    await seed();
    await markDisconnected('s1', 'off');
    expect((await post(u, 'tu1', { answers: { 'Which?': 'A' } })).status).toBe(404);
    expect((await post(u, 'tu1', { release: true })).status).toBe(404);
    await putPending('s2', { toolUseId: 'tu1', questions: [Q], createdAt: '2026-01-01T00:00:00.000Z' });
    expect((await post(u, 'tu1', { release: true }, 's2')).status).toBe(404);
    expect(await readAnswer('s1', 'tu1')).toBeNull();
    expect(await readAnswer('s2', 'tu1')).toBeNull();
  });
  it('GET /api/config says terminal mode is available only when on and not on Windows', async () => {
    await saveConfig({ terminalMode: true });
    const u = await start(fakeProvider(), { bg: { platform: 'linux' } });
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body)).toMatchObject({ terminalMode: true, terminal: true });
    const w = await start(fakeProvider(), { bg: { platform: 'win32' } });
    expect(JSON.parse((await req(w, '/api/config', { headers: auth })).body)).toMatchObject({ terminalMode: true, terminal: false });
  });
  it('GET /api/config reports the platform the hub runs on, so the app hides what Windows cannot do', async () => {
    const u = await start(fakeProvider(), { bg: { platform: 'linux' } });
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body).platform).toBe('linux');
    const w = await start(fakeProvider(), { bg: { platform: 'win32' } });
    expect(JSON.parse((await req(w, '/api/config', { headers: auth })).body).platform).toBe('win32');
  });
  it('PUT /api/config refuses terminalMode and terminal in the body, either way (only /cc terminal on|off changes it)', async () => {
    await saveConfig({ terminalMode: false });
    const u = await start(fakeProvider(), { bg: { platform: 'linux' } });
    const put = (body: unknown) => req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify(body) });
    expect((await put({ language: 'pt-BR', terminalMode: true })).status).toBe(400);
    expect((await put({ language: 'pt-BR', terminal: true })).status).toBe(400);
    expect(await loadConfig()).toMatchObject({ language: 'en', terminalMode: false });
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body)).toMatchObject({ terminalMode: false, terminal: false, plugin: { terminal: false } });
    await saveConfig({ terminalMode: true });
    expect((await put({ language: 'en', terminalMode: false, terminal: false })).status).toBe(400);
    expect((await loadConfig()).terminalMode).toBe(true);
  });
  it('PUT /api/config refuses answersFromApp in the body, either way', async () => {
    const u = await start(fakeProvider());
    const put = (body: unknown) => req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify(body) });
    expect((await put({ language: 'pt-BR', answersFromApp: true })).status).toBe(400);
    expect((await loadConfig()).answersFromApp).toBe(false);
    await saveConfig({ answersFromApp: true });
    expect((await put({ language: 'en', answersFromApp: false })).status).toBe(400);
    expect(await loadConfig()).toEqual({ language: 'en', answersFromApp: true, openWindow: true, terminalMode: true, checkUpdates: true });
  });
  it('PUT /api/config turns the app window and the update check on and off, and GET shows them', async () => {
    const u = await start(fakeProvider());
    const put = (body: unknown) => req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify(body) });
    const off = await put({ openWindow: false });
    expect(off.status).toBe(200);
    expect(JSON.parse(off.body)).toMatchObject({ openWindow: false, plugin: { window: false } });
    expect(await loadConfig()).toEqual({ language: 'en', answersFromApp: false, openWindow: false, terminalMode: true, checkUpdates: true });
    expect((await put({ checkUpdates: false })).status).toBe(200);
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body).plugin).toEqual({ answers: false, window: false, terminal: true, usage: 'off', updates: false, updatesLocked: false });
    expect((await put({ openWindow: true, checkUpdates: true, language: 'pt-BR' })).status).toBe(200);
    expect(await loadConfig()).toEqual({ language: 'pt-BR', answersFromApp: false, openWindow: true, terminalMode: true, checkUpdates: true });
  });
  it('PUT /api/config saves requests that come at once one after the other, so none is lost', async () => {
    const u = await start(fakeProvider());
    const put = (body: unknown, p = '/api/config') => req(u, p, { method: 'PUT', headers: json, body: JSON.stringify(body) });
    const rs = await Promise.all([put({ openWindow: false }), put({ checkUpdates: false }), put({ language: 'pt-BR' }), put({ width: 1400, height: 900 }, '/api/window-size')]);
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await loadConfig()).toEqual({ language: 'pt-BR', answersFromApp: false, openWindow: false, terminalMode: true, checkUpdates: false, windowSize: { width: 1400, height: 900 } });
  });
  it('an accepted PUT keeps answersFromApp and terminalMode as they were saved, off their defaults', async () => {
    await saveConfig({ answersFromApp: true, terminalMode: false });
    const u = await start(fakeProvider());
    const r = await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ language: 'pt-BR', openWindow: false, checkUpdates: false }) });
    expect(r.status).toBe(200);
    expect(await loadConfig()).toEqual({ language: 'pt-BR', answersFromApp: true, openWindow: false, terminalMode: false, checkUpdates: false });
    expect(JSON.parse(r.body).plugin).toMatchObject({ answers: true, terminal: false });
  });
  it('PUT /api/config only saves checkUpdates: the update check cache is left alone', async () => {
    const u = await start(fakeProvider());
    const cache = path.join(home, 'update-check.json');
    const raw = '{"checkedAt": 1, "kind":"marketplace", "current":"0.11.3"}';
    fs.writeFileSync(cache, raw);
    await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ checkUpdates: false }) });
    await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ checkUpdates: true }) });
    expect(fs.readFileSync(cache, 'utf8')).toBe(raw);
  });
  it('PUT /api/config needs strict booleans and a known language, and checks the whole body before saving', async () => {
    const u = await start(fakeProvider());
    const put = (body: string) => req(u, '/api/config', { method: 'PUT', headers: json, body });
    for (const v of ['"true"', '1', '0', 'null', '"on"', '{}', '[]']) {
      expect((await put(`{"openWindow":${v}}`)).status).toBe(400);
      expect((await put(`{"checkUpdates":${v}}`)).status).toBe(400);
    }
    for (const body of ['{}', '[]', 'null', '"x"', '1', 'true', '{"language":"pt-BR","openWindow":"false"}', '{"openWindow":false,"language":"xx"}']) {
      expect((await put(body)).status).toBe(400);
    }
    expect(await loadConfig()).toEqual({ language: 'en', answersFromApp: false, openWindow: true, terminalMode: true, checkUpdates: true });
  });
  it('the new settings keep the token and Host/Origin checks', async () => {
    const u = await start(fakeProvider());
    const body = JSON.stringify({ openWindow: false, checkUpdates: false });
    expect((await req(u, '/api/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body })).status).toBe(401);
    expect((await req(u, '/api/config', { method: 'PUT', headers: { authorization: `Bearer ${'b'.repeat(64)}`, 'content-type': 'application/json' }, body })).status).toBe(401);
    expect((await req(u, '/api/config', { method: 'PUT', headers: { ...json, origin: 'http://evil.example' }, body })).status).toBe(403);
    expect((await req(u, '/api/config', { method: 'PUT', headers: { ...json, host: 'evil.example' }, body })).status).toBe(403);
    expect((await req(u, '/api/config')).status).toBe(401);
    expect((await req(u, '/api/config', { method: 'PUT', headers: { ...auth, 'content-type': 'text/plain' }, body })).status).toBe(415);
    expect(await loadConfig()).toMatchObject({ openWindow: true, checkUpdates: true });
  });
  it('with AI_CHAT_CENTER_NO_UPDATE_CHECK set, updates shows off and locked and the app cannot change it', async () => {
    const u = await start(fakeProvider(), { pluginOptions: { env: { AI_CHAT_CENTER_NO_UPDATE_CHECK: '1' } } });
    expect(JSON.parse((await req(u, '/api/config', { headers: auth })).body)).toMatchObject({ checkUpdates: true, plugin: { updates: false, updatesLocked: true } });
    for (const v of [true, false]) {
      const r = await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ checkUpdates: v }) });
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body).code).toBe('updates-locked');
    }
    expect((await loadConfig()).checkUpdates).toBe(true);
    expect((await req(u, '/api/config', { method: 'PUT', headers: json, body: JSON.stringify({ openWindow: false }) })).status).toBe(200);
  });
});

// Settings → Plugin (backlog item of 2026-12-15): the app may change `window` and `updates`, never `answers`,
// `terminal` or `usage`. A refused body leaves config.json, the status line record and Claude's settings.json as
// they were, byte for byte.
describe('PUT /api/config never writes what gives the app more power', () => {
  const FORBIDDEN: Record<string, unknown>[] = [
    { answersFromApp: true },
    { answersFromApp: false },
    { terminalMode: true },
    { terminalMode: false },
    { terminal: true },
    { usage: 'on' },
    { usage: true },
    { statusLine: { type: 'command', command: 'echo pwned' } },
    { off: true },
    { windowSize: { width: 800, height: 600 } },
    { __proto__: { answersFromApp: true } },
    { openWindow: false, answersFromApp: true },
    { checkUpdates: true, terminalMode: true },
    { language: 'pt-BR', usage: 'on' },
  ];
  it.each([true, false])('refuses each one with 400 and leaves every file byte-identical (config.json present: %s)', async (present) => {
    const settingsFile = path.join(home, 'claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    const settings = '{ "statusLine": {"type":"command","command":"my-line"},\n  "model": "x" }\n';
    fs.writeFileSync(settingsFile, settings);
    const statusline = '{"original":null,"sig":"00"}';
    fs.writeFileSync(paths().statuslineFile, statusline);
    // Hand-written, so a rewrite by saveConfig (even of the same values) would show.
    const config = '{"terminalMode":false,  "answersFromApp":false,\n"language":"en"}';
    if (present) fs.writeFileSync(paths().config, config);
    const u = await start(fakeProvider(), { pluginOptions: { settingsFile } });
    // JSON.stringify drops a literal __proto__ key, so the bodies are written by hand where needed.
    const bodies = FORBIDDEN.map((b) => JSON.stringify(b)).concat(['{"__proto__":{"answersFromApp":true}}', '{"constructor":{"prototype":{"answersFromApp":true}}}']);
    for (const body of bodies) {
      const r = await req(u, '/api/config', { method: 'PUT', headers: json, body });
      expect(r.status, body).toBe(400);
    }
    if (present) expect(fs.readFileSync(paths().config, 'utf8')).toBe(config);
    else expect(fs.existsSync(paths().config)).toBe(false);
    expect(fs.readFileSync(settingsFile, 'utf8')).toBe(settings);
    expect(fs.readFileSync(paths().statuslineFile, 'utf8')).toBe(statusline);
    expect(await loadConfig()).toMatchObject({ answersFromApp: false, terminalMode: !present });
  });
});

describe('GET /api/config: the usage state', () => {
  const ourLine = () => ({ type: 'command', command: `"/usr/bin/node" "${paths().statuslineScript.replace(/\\/g, '/')}"` });
  it('is on only with the wrapper in settings.json and a signed record; the record never reaches the app', async () => {
    const settingsFile = path.join(home, 'claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify({ statusLine: ourLine() }));
    await writeStatuslineState({ type: 'command', command: 'my-secret-line' });
    const u = await start(fakeProvider(), { pluginOptions: { settingsFile } });
    const r = await req(u, '/api/config', { headers: auth });
    expect(JSON.parse(r.body).plugin.usage).toBe('on');
    expect(r.body).not.toContain('my-secret-line');
  });
});

describe('app presence', () => {
  const readPresence = () => JSON.parse(fs.readFileSync(paths().presenceFile, 'utf8')) as { clients: number; at: number };
  const until = async (f: () => boolean) => {
    const end = Date.now() + 3000;
    while (!f()) {
      if (Date.now() > end) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  it('tracks connected tabs and zeroes on close', async () => {
    const u = await start(fakeProvider());
    const a = await openStream(u, '/api/stream', auth);
    await until(() => fs.existsSync(paths().presenceFile) && readPresence().clients === 1);
    const b = await openStream(u, '/api/stream', auth);
    await until(() => readPresence().clients === 2);
    a.req.destroy();
    await until(() => readPresence().clients === 1);
    await hub!.close();
    hub = undefined;
    expect(readPresence().clients).toBe(0);
    b.req.destroy();
  });
  it('the heartbeat refreshes at', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const u = await start(fakeProvider());
      const s = await openStream(u, '/api/stream', auth);
      await vi.waitFor(() => expect(fs.existsSync(paths().presenceFile)).toBe(true));
      const t0 = readPresence().at;
      await vi.advanceTimersByTimeAsync(16_000);
      await vi.waitFor(() => expect(readPresence().at).toBeGreaterThan(t0));
      s.req.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('stream', () => {
  it('stream delivers events after provider change', async () => {
    const p = fakeProvider();
    const u = await start(p);
    const s = await openStream(u, '/api/stream', auth);
    expect(s.res.headers['content-type']).toContain('text/event-stream');
    await s.next(/retry: 3000/);
    p.queue.push([{ type: 'events', sessionId: 's1', events: [{ kind: 'assistant', id: 'e1', ts: 't', text: 'yo' }] }]);
    const got = await s.next(/event: events\ndata: .*\n\n/);
    expect(got.indexOf('retry: 3000')).toBe(0);
    expect(got).toContain('"sessionId":"s1"');
    s.req.destroy();
  });
  it('stream requires token', async () => {
    const u = await start(fakeProvider());
    const s = await openStream(u, '/api/stream');
    expect(s.res.statusCode).toBe(401);
    s.req.destroy();
  });
  it('one poll timer shared by two stream clients', async () => {
    const p = fakeProvider();
    const u = await start(p, { pollMs: 50 });
    const a = await openStream(u, '/api/stream', auth);
    const b = await openStream(u, '/api/stream', auth);
    await a.next(/retry/); await b.next(/retry/);
    const before = p.pollCalls;
    const t0 = Date.now();
    await vi.waitFor(() => expect(p.pollCalls - before).toBeGreaterThanOrEqual(6), { timeout: 10_000, interval: 10 });
    const calls = p.pollCalls - before;
    // one 50 ms chain: at most elapsed/50 (+1); two timers would give about twice that
    expect(calls).toBeLessThanOrEqual(Math.floor((Date.now() - t0) / 50) + 1);
    p.queue.push([{ type: 'sessions' }]);
    await a.next(/event: sessions/); await b.next(/event: sessions/);
    a.req.destroy(); b.req.destroy();
    await stopsPolling(p);
  });
  it('reconnect during in-flight poll keeps a single poll chain', async () => {
    let active = 0, maxActive = 0, calls = 0;
    const p = fakeProvider({
      poll: async () => {
        calls++; active++; maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 120));
        active--;
        return [];
      },
    });
    const u = await start(p, { pollMs: 20 });
    const a = await openStream(u, '/api/stream', auth);
    await a.next(/retry/);
    await new Promise((r) => setTimeout(r, 60)); // poll is now in flight
    a.req.destroy();
    await new Promise((r) => setTimeout(r, 20));
    const b = await openStream(u, '/api/stream', auth);
    await b.next(/retry/);
    await new Promise((r) => setTimeout(r, 200));
    const before = calls;
    const t0 = Date.now();
    await vi.waitFor(() => expect(calls - before).toBeGreaterThanOrEqual(5), { timeout: 10_000, interval: 10 });
    expect(maxActive).toBe(1);
    // one chain: each poll lasts 120 ms, so at most elapsed/120 (+1); two chains would double it
    expect(calls - before).toBeLessThanOrEqual(Math.floor((Date.now() - t0) / 120) + 1);
    b.req.destroy();
    await stopsPolling({ get pollCalls() { return calls; } });
  });
  it('invalid session id returns 404', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions/a.b/events', { headers: auth })).status).toBe(404);
    expect((await req(u, '/api/sessions/%E0%A4%A/events', { headers: auth })).status).toBe(404);
  });
  // Spec 2026-11-30-small-fixes-b: a poll that keeps failing wrote the same line twice a second, forever.
  it('a poll that keeps failing logs its error once, not on every pass', async () => {
    let calls = 0;
    const p = fakeProvider({
      poll: async () => {
        calls++;
        throw new Error('disk gone');
      },
    });
    const logs: string[] = [];
    hub = await createHub({ provider: p, token: TOKEN, port: 0, staticDir: path.join(home, 'nope'), pollMs: 5, log: (m) => logs.push(m) });
    const u = new URL(hub.url);
    const s = await openStream(u, '/api/stream', auth);
    await s.next(/retry/);
    await vi.waitFor(() => expect(calls).toBeGreaterThanOrEqual(6), { timeout: 10_000, interval: 10 });
    expect(logs.filter((l) => l === 'poll failed: disk gone')).toHaveLength(1);
    s.req.destroy();
    await stopsPolling({ get pollCalls() { return calls; } });
  });
  // Review 2026-11-27: a poll slower than the timeout had already taken its changes from the provider; they
  // were never sent. They now reach the pages when that poll ends, once, and no other poll overlaps it.
  it('a poll that outlives the timeout still sends its changes when it ends, once, without overlap', async () => {
    let calls = 0, active = 0, maxActive = 0;
    const p = fakeProvider({
      poll: async () => {
        calls++; active++; maxActive = Math.max(maxActive, active);
        const first = calls === 1;
        await new Promise((r) => setTimeout(r, first ? 300 : 5));
        active--;
        return first ? [{ type: 'events', sessionId: 's1', events: [{ kind: 'assistant', id: 'late', ts: 't', text: 'late' }] }] : [];
      },
    });
    const logs: string[] = [];
    hub = await createHub({ provider: p, token: TOKEN, port: 0, staticDir: path.join(home, 'nope'), pollMs: 20, pollTimeoutMs: 50, log: (m) => logs.push(m) });
    const u = new URL(hub.url);
    const s = await openStream(u, '/api/stream', auth);
    const got = await s.next(/"id":"late"/);
    expect(logs).toContain('poll timed out');
    await vi.waitFor(() => expect(calls).toBeGreaterThanOrEqual(5), { timeout: 10_000, interval: 10 });
    expect((got.match(/"id":"late"/g) ?? []).length).toBe(1);
    expect(((await s.next(/heartbeat|$/)).match(/"id":"late"/g) ?? []).length).toBe(1);
    expect(maxActive).toBe(1);
    s.req.destroy();
    await stopsPolling({ get pollCalls() { return calls; } });
  });
  it('survives a throwing poll', async () => {
    let n = 0;
    const p = fakeProvider({ poll: async () => { n++; if (n === 1) throw new Error('boom'); return n === 3 ? [{ type: 'sessions' }] : []; } });
    const u = await start(p);
    const s = await openStream(u, '/api/stream', auth);
    await s.next(/event: sessions/);
    s.req.destroy();
  });
});

describe('static', () => {
  it('serves built-in page when staticDir missing', async () => {
    const u = await start(fakeProvider());
    const r = await req(u, '/');
    expect(r.status).toBe(200);
    expect(r.body).toContain('UI not built');
  });
  it('serves files with content types and SPA fallback', async () => {
    const dir = path.join(home, 'ui');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>app</h1>');
    fs.writeFileSync(path.join(dir, 'a.js'), 'x');
    fs.writeFileSync(path.join(dir, 'a.css'), 'x');
    fs.writeFileSync(path.join(dir, 'favicon.svg'), '<svg/>');
    fs.writeFileSync(path.join(dir, 'favicon-32.png'), 'x');
    fs.writeFileSync(path.join(dir, 'manifest.webmanifest'), '{}');
    const u = await start(fakeProvider(), { staticDir: dir });
    expect((await req(u, '/manifest.webmanifest')).headers['content-type']).toBe('application/manifest+json');
    const svg = await req(u, '/favicon.svg');
    expect(svg.status).toBe(200);
    expect(svg.headers['content-type']).toBe('image/svg+xml');
    expect((await req(u, '/favicon-32.png')).headers['content-type']).toBe('image/png');
    const js = await req(u, '/a.js');
    expect(js.headers['content-type']).toContain('text/javascript');
    expect((await req(u, '/a.css')).headers['content-type']).toContain('text/css');
    const spa = await req(u, '/chat/s1', { headers: { accept: 'text/html' } });
    expect(spa.body).toBe('<h1>app</h1>');
    expect(spa.headers['content-security-policy']).toBeDefined();
    expect((await req(u, '/missing.js', { headers: { accept: 'text/html' } })).status).toBe(404);
    expect((await req(u, '/chat/s1', { headers: { accept: 'application/json' } })).status).toBe(404);
    expect((await req(u, '/x', { method: 'POST', headers: { accept: 'text/html' } })).status).toBe(404);
  });
  it('path traversal is blocked', async () => {
    const dir = path.join(home, 'ui');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), 'ok');
    fs.writeFileSync(path.join(home, 'secret.txt'), 'SECRET');
    const u = await start(fakeProvider(), { staticDir: dir });
    for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/a%00b']) {
      const r = await req(u, p);
      expect(r.status).toBe(404);
      expect(r.body).not.toContain('SECRET');
    }
  });
});

// Audit R3-F7: the only 'error' listener was removed once listening, so an accept-time error (EMFILE)
// emitted on the server crashed the hub.
describe('server errors after listen', () => {
  it('are logged and the hub keeps serving', async () => {
    const lines: string[] = [];
    const h = await createHub({ provider: fakeProvider(), token: TOKEN, port: 0, staticDir: path.join(os.tmpdir(), 'nope'), log: (m) => lines.push(m) });
    try {
      expect(() => h.server.emit('error', Object.assign(new Error('too many open files'), { code: 'EMFILE' }))).not.toThrow();
      expect(lines.some((l) => l.includes('EMFILE'))).toBe(true);
      const port = new URL(h.url).port;
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(r.status).toBe(200);
    } finally {
      await h.close();
    }
  });
});

describe('name endpoint', () => {
  const put = (u: URL, body: unknown, sid = 's1', headers: Record<string, string> = json) =>
    req(u, `/api/sessions/${sid}/name`, { method: 'PUT', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });
  it('200 sets the name and returns the displayed one; "" clears', async () => {
    const u = await start(fakeProvider());
    const r = await put(u, { name: 'Mine' });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ name: 'Mine' });
    expect(await getDisplayName('s1')).toBe('Mine');
    const c = await put(u, { name: '' });
    expect(c.status).toBe(200);
    expect(JSON.parse(c.body)).toEqual({ name: 'n' });
    expect(await getDisplayName('s1')).toBeNull();
  });
  it('400 for invalid body or name', async () => {
    const u = await start(fakeProvider());
    for (const b of ['not json', '[]', 'null', {}, { name: 5 }, { name: ' a' }, { name: 'a'.repeat(81) }]) {
      expect((await put(u, b)).status).toBe(400);
    }
    expect(await getDisplayName('s1')).toBeNull();
  });
  it('404 for a session without registration or an invalid id', async () => {
    const u = await start(fakeProvider());
    expect((await put(u, { name: 'x' }, 'nope')).status).toBe(404);
    expect((await put(u, { name: 'x' }, '..%2Fx')).status).toBe(404);
  });
  it('401 without token and 403 for a foreign Origin', async () => {
    const u = await start(fakeProvider());
    expect((await put(u, { name: 'x' }, 's1', { 'content-type': 'application/json' })).status).toBe(401);
    expect((await put(u, { name: 'x' }, 's1', { ...json, origin: 'http://evil.com' })).status).toBe(403);
    expect(await getDisplayName('s1')).toBeNull();
  });
});

describe('changelog endpoint (what\'s new)', () => {
  it('200 with the entries of the file the hub was given, in file order', async () => {
    const file = path.join(home, 'CHANGELOG.md');
    fs.writeFileSync(file, '# Changelog\n\n## 0.8.10\n\n- Ten\n\n## 0.8.9\n\n- Nine\n');
    const u = await start(fakeProvider(), { changelogFile: file });
    const r = await req(u, '/api/changelog', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual([
      { version: '0.8.10', body: '- Ten' },
      { version: '0.8.9', body: '- Nine' },
    ]);
  });
  it('an empty list when the file is missing or no file was given', async () => {
    let u = await start(fakeProvider(), { changelogFile: path.join(home, 'missing.md') });
    expect(JSON.parse((await req(u, '/api/changelog', { headers: auth })).body)).toEqual([]);
    await hub!.close();
    hub = undefined;
    u = await start(fakeProvider());
    const r = await req(u, '/api/changelog', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual([]);
  });
  it('500 with a fixed message (no path) when the file cannot be read', async () => {
    const dir = path.join(home, 'a-folder.md');
    fs.mkdirSync(dir);
    const u = await start(fakeProvider(), { changelogFile: dir });
    const r = await req(u, '/api/changelog', { headers: auth });
    expect(r.status).toBe(500);
    expect(r.body).not.toContain(home);
    expect(JSON.parse(r.body).code).toBe('changelog-unreadable');
  });
  it('401 without the token (also with ?token=) and 403 for a foreign Origin', async () => {
    const file = path.join(home, 'CHANGELOG.md');
    fs.writeFileSync(file, '## 1.0.0\n- a\n');
    const u = await start(fakeProvider(), { changelogFile: file });
    expect((await req(u, '/api/changelog')).status).toBe(401);
    expect((await req(u, `/api/changelog?token=${TOKEN}`)).status).toBe(401);
    expect((await req(u, '/api/changelog', { headers: { ...auth, origin: 'http://evil.com' } })).status).toBe(403);
  });
});

describe('background endpoints', () => {
  const put = (u: URL, body: unknown, sid = 's1', headers: Record<string, string> = json) =>
    req(u, `/api/sessions/${sid}/background`, { method: 'PUT', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const upload = (u: URL, body: Buffer, sid = 's1', headers: Record<string, string> = { ...auth, 'content-type': 'application/octet-stream' }) =>
    req(u, `/api/sessions/${sid}/background-image`, { method: 'POST', headers, body });
  const image = (u: URL, sid = 's1', headers: Record<string, string> = auth) => req(u, `/api/sessions/${sid}/background-image`, { headers });
  /** Like req, but keeps the body as bytes. */
  const rawGet = (u: URL, p: string) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port: u.port, path: p, headers: { host: `127.0.0.1:${u.port}`, ...auth } }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      r.on('error', reject);
      r.end();
    });
  const imagesOnDisk = () => {
    try {
      return fs.readdirSync(paths().backgroundsDir).filter((n) => !n.endsWith('.json'));
    } catch {
      return [];
    }
  };
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });

  it('PUT sets a preset or none, and tells open pages at once', async () => {
    const { getBackground } = await import('../../src/core/background.js');
    const u = await start(fakeProvider(), { pollMs: 60_000 });
    const s = await openStream(u, '/api/stream', auth);
    try {
      const r = await put(u, { kind: 'gradient', value: 'aurora' });
      expect(r.status).toBe(200);
      expect(JSON.parse(r.body)).toEqual({ background: { kind: 'gradient', value: 'aurora' } });
      expect(await getBackground('s1')).toEqual({ kind: 'gradient', value: 'aurora' });
      await s.next(/event: sessions/);
      expect((await put(u, null)).status).toBe(200);
      expect(await getBackground('s1')).toBeNull();
    } finally {
      s.req.destroy();
    }
  });
  it('PUT: 400 for raw CSS, unknown ids or an image; 404 for an unknown session; 401/403', async () => {
    const { getBackground } = await import('../../src/core/background.js');
    const u = await start(fakeProvider());
    for (const b of ['nope', '[]', '"rose"', {}, { kind: 'color', value: 'url(x)' }, { kind: 'image', file: 's1-0123456789abcdef.png' }]) {
      expect((await put(u, b)).status).toBe(400);
    }
    expect((await put(u, { kind: 'color', value: 'rose' }, 'nope')).status).toBe(404);
    expect((await put(u, { kind: 'color', value: 'rose' }, '..%2Fx')).status).toBe(404);
    expect((await put(u, { kind: 'color', value: 'rose' }, 's1', { 'content-type': 'application/json' })).status).toBe(401);
    expect((await put(u, { kind: 'color', value: 'rose' }, 's1', { ...json, origin: 'http://evil.com' })).status).toBe(403);
    expect(await getBackground('s1')).toBeNull();
  });

  it('POST image stores it; GET returns it with its type; a new upload replaces it; a preset removes it', async () => {
    const u = await start(fakeProvider());
    const png = fakePng(3, 3);
    const r = await upload(u, png);
    expect(r.status).toBe(200);
    const bg = JSON.parse(r.body).background;
    expect(bg).toMatchObject({ kind: 'image' });
    const g = await rawGet(u, '/api/sessions/s1/background-image');
    expect(g.status).toBe(200);
    expect(g.headers['content-type']).toBe('image/png');
    expect(g.headers['cache-control']).toBe('no-store');
    expect(g.body.equals(png)).toBe(true);
    const gif = Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1');
    const r2 = await upload(u, gif, 's1', { ...auth, 'content-type': 'image/gif' });
    expect(r2.status).toBe(200);
    expect(imagesOnDisk()).toEqual([JSON.parse(r2.body).background.file]);
    if (process.platform !== 'win32') expect(fs.statSync(path.join(paths().backgroundsDir, imagesOnDisk()[0])).mode & 0o777).toBe(0o600);
    expect((await put(u, { kind: 'color', value: 'slate' })).status).toBe(200);
    expect(imagesOnDisk()).toEqual([]);
    expect((await image(u)).status).toBe(404);
  });
  it('POST image: 415 for something that is not png/jpeg/webp/gif (an SVG, say)', async () => {
    const u = await start(fakeProvider());
    const r = await upload(u, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 's1', {
      ...auth,
      'content-type': 'image/png',
    });
    expect(r.status).toBe(415);
    expect(imagesOnDisk()).toEqual([]);
  });
  it('POST image: 413 over 5 MB, declared or streamed, and nothing is stored', async () => {
    const u = await start(fakeProvider());
    const big = Buffer.concat([fakePng(1, 1), Buffer.alloc(5 * 1024 * 1024)]);
    expect((await upload(u, big)).status).toBe(413);
    // Chunked: no content-length, the limit applies while reading.
    const status = await new Promise<number>((resolve, reject) => {
      const r = http.request(
        {
          host: '127.0.0.1',
          port: u.port,
          path: '/api/sessions/s1/background-image',
          method: 'POST',
          headers: { host: `127.0.0.1:${u.port}`, ...auth, 'transfer-encoding': 'chunked' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode!);
        },
      );
      r.on('error', (e) => ((e as NodeJS.ErrnoException).code === 'EPIPE' || (e as NodeJS.ErrnoException).code === 'ECONNRESET' ? undefined : reject(e)));
      r.write(fakePng(1, 1));
      for (let i = 0; i < 6; i++) r.write(Buffer.alloc(1024 * 1024));
      r.end();
    });
    expect(status).toBe(413);
    expect(imagesOnDisk()).toEqual([]);
  });
  it('image routes: 404 for an unknown session; 401 without the bearer (also with ?token=); 403 for a foreign Origin', async () => {
    const u = await start(fakeProvider());
    expect((await upload(u, fakePng(1, 1), 'nope')).status).toBe(404);
    expect((await upload(u, fakePng(1, 1), 's1', {})).status).toBe(401);
    expect((await upload(u, fakePng(1, 1), 's1', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect(imagesOnDisk()).toEqual([]);
    expect((await upload(u, fakePng(1, 1))).status).toBe(200);
    expect((await image(u, 's1', {})).status).toBe(401);
    expect((await req(u, `/api/sessions/s1/background-image?token=${TOKEN}`)).status).toBe(401);
    expect((await image(u, 's1', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect((await image(u, 'nope')).status).toBe(404);
  });
  it('the page CSP lets the app show the image from a blob: URL', async () => {
    const dir = tmpDir('acc-static-');
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html>');
    const u = await start(fakeProvider(), { staticDir: dir });
    const r = await req(u, '/', { headers: { accept: 'text/html' } });
    expect(r.headers['content-security-policy']).toMatch(/img-src 'self' data: blob:/);
  });
  it("the page CSP forbids a <base> tag and form submissions (an injected one cannot redirect them)", async () => {
    const dir = tmpDir('acc-static-');
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html>');
    const u = await start(fakeProvider(), { staticDir: dir });
    const csp = (await req(u, '/', { headers: { accept: 'text/html' } })).headers['content-security-policy'] as string;
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");
  });
});

describe('pairing endpoints', () => {
  const pairCode = (u: URL, headers: Record<string, string> = auth) => req(u, '/api/pair-code', { method: 'POST', headers });
  const pair = (u: URL, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    req(u, '/api/pair', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

  it('pair-code needs the token and returns a one-time code that pair trades for the token', async () => {
    const u = await start(fakeProvider());
    expect((await pairCode(u, {})).status).toBe(401);
    expect((await pairCode(u, { authorization: 'Bearer wrong' })).status).toBe(401);
    const r = await pairCode(u);
    expect(r.status).toBe(200);
    const { code } = JSON.parse(r.body);
    expect(code).toMatch(/^[0-9a-f]{64}$/);
    const ok = await pair(u, { code });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ token: TOKEN });
    expect(ok.headers['cache-control']).toBe('no-store');
    const again = await pair(u, { code });
    expect(again.status).toBe(400);
    expect(again.body.includes(TOKEN)).toBe(false);
  });
  it('pair-code only answers POST', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/pair-code', { headers: auth })).status).toBe(404);
    expect((await req(u, '/api/pair', { headers: auth })).status).toBe(404);
  });
  it('pair rejects unknown codes and bad bodies with 400', async () => {
    const u = await start(fakeProvider());
    for (const body of [{ code: 'f'.repeat(64) }, { code: 1 }, {}, [], null, 'nope']) {
      expect((await pair(u, body)).status).toBe(400);
    }
  });
  it('pair keeps the Origin/Host checks, content type and body limit', async () => {
    const u = await start(fakeProvider());
    const { code } = JSON.parse((await pairCode(u)).body);
    expect((await pair(u, { code }, { 'content-type': 'application/json', origin: 'http://evil.com' })).status).toBe(403);
    expect((await pair(u, { code }, { 'content-type': 'application/json', host: 'evil.com' })).status).toBe(403);
    expect((await pair(u, { code }, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await pair(u, 'x'.repeat(70 * 1024))).status).toBe(413);
    // none of the rejected attempts consumed the code
    const ok = await pair(u, { code }, { 'content-type': 'application/json', origin: `http://127.0.0.1:${u.port}` });
    expect(ok.status).toBe(200);
  });
});

describe('pairing peer check (only the hub\'s own account trades a code, Linux outside WSL)', () => {
  // The client side of each /api/pair connection, as the fake /proc/net/tcp reports it: the test records the port
  // its fresh socket got and the uid that socket "belongs" to.
  let client: { port: number; uid: number } | null = null;
  const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
  const fakeProc = (u: URL) => async (file: string) => {
    if (file !== '/proc/net/tcp') throw new Error('ENOENT');
    const lines = ['  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode'];
    if (client) lines.push(`   0: 0100007F:${hex4(client.port)} 0100007F:${hex4(Number(u.port))} 01 00000000:00000000 00:00000000 00000000 ${client.uid} 0 4242 1 0 100 0 0 10 0`);
    return lines.join('\n') + '\n';
  };
  /** POST /api/pair on a fresh socket (agent: false), recording its local port for the fake /proc. */
  const pairAs = (u: URL, uid: number, code: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const body = JSON.stringify({ code });
      const r = http.request(
        { host: '127.0.0.1', port: u.port, path: '/api/pair', method: 'POST', agent: false, headers: { host: `127.0.0.1:${u.port}`, 'content-type': 'application/json' } },
        (res) => {
          let b = '';
          res.on('data', (c) => (b += c));
          res.on('end', () => resolve({ status: res.statusCode!, body: b }));
        },
      );
      r.on('socket', (s) => s.once('connect', () => (client = { port: s.localPort!, uid })));
      r.on('error', reject);
      r.end(body);
    });
  const issue = async (u: URL) => JSON.parse((await req(u, '/api/pair-code', { method: 'POST', headers: auth })).body).code as string;
  const linux = (u: () => URL, more: Partial<NonNullable<HubOptions['pairPeer']>> = {}) => ({
    platform: 'linux' as const, wsl: () => false, uid: () => 1000, littleEndian: true, read: (f: string) => fakeProc(u())(f), ...more,
  });
  let url: URL;
  beforeEach(() => { client = null; });

  it('same account: trades the code as before', async () => {
    url = await start(fakeProvider(), { pairPeer: linux(() => url) });
    const r = await pairAs(url, 1000, await issue(url));
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ token: TOKEN });
  });
  it('another account: 403 without the token, and the code still works for the same account afterwards', async () => {
    const lines: string[] = [];
    url = await start(fakeProvider(), { pairPeer: linux(() => url), log: (m) => lines.push(m) });
    const code = await issue(url);
    const bad = await pairAs(url, 4242, code);
    expect(bad.status).toBe(403);
    expect(bad.body.includes(TOKEN)).toBe(false);
    const ok = await pairAs(url, 1000, code);
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ token: TOKEN });
    expect(lines.some((l) => /pairing refused: .*uid 4242/.test(l))).toBe(true);
    expect(lines.join('\n')).not.toContain(code);
  });
  it('the connection not in /proc/net/tcp: 403, the code stays valid', async () => {
    url = await start(fakeProvider(), { pairPeer: linux(() => url, { read: async (f) => (f === '/proc/net/tcp' ? 'header\n' : Promise.reject(new Error('ENOENT'))) }) });
    const code = await issue(url);
    expect((await pairAs(url, 1000, code)).status).toBe(403);
  });
  it('/proc/net/tcp unreadable: the old behaviour, and one log line without the code', async () => {
    const lines: string[] = [];
    url = await start(fakeProvider(), { pairPeer: linux(() => url, { read: async () => { throw new Error('EACCES'); } }), log: (m) => lines.push(m) });
    const c1 = await issue(url);
    const c2 = await issue(url);
    expect((await pairAs(url, 4242, c1)).status).toBe(200);
    expect((await pairAs(url, 4242, c2)).status).toBe(200);
    const warned = lines.filter((l) => /cannot be read/.test(l));
    expect(warned).toHaveLength(1);
    expect(lines.join('\n')).not.toContain(c1);
  });
  it('WSL, macOS and Windows skip the check', async () => {
    for (const more of [{ wsl: () => true }, { platform: 'darwin' as const }, { platform: 'win32' as const }]) {
      const read = vi.fn(async (f: string) => fakeProc(url)(f));
      url = await start(fakeProvider(), { pairPeer: linux(() => url, { ...more, read }) });
      expect((await pairAs(url, 4242, await issue(url))).status).toBe(200);
      expect(read).not.toHaveBeenCalled();
      await hub?.close();
      hub = undefined;
    }
  });
  it.runIf(process.platform === 'linux')('on this Linux machine, with the real /proc, the test\'s own account pairs', async () => {
    const lines: string[] = [];
    url = await start(fakeProvider(), { log: (m) => lines.push(m) });
    const r = await pairAs(url, 0, await issue(url)); // the uid recorded is unused: the real /proc is read
    expect(r.status).toBe(200);
    expect(lines.filter((l) => /pairing refused/.test(l))).toEqual([]);
  });
});

describe('one app window', () => {
  const J = { ...auth, 'content-type': 'application/json' };
  const ping = (u: URL, body: unknown, headers: Record<string, string> = J) =>
    req(u, '/api/window', { method: 'POST', headers, body: JSON.stringify(body) });
  const ask = (u: URL, body?: unknown) =>
    req(u, '/api/pair-code', { method: 'POST', headers: body === undefined ? auth : J, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const W1 = 'a'.repeat(32);
  const W2 = 'b'.repeat(32);

  it('no page open: pair-code issues a code, with or without a body', async () => {
    const u = await start(fakeProvider());
    expect(JSON.parse((await ask(u)).body).code).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse((await ask(u, { sessionId: 's1' })).body).code).toMatch(/^[0-9a-f]{64}$/);
  });

  it('a page that pings counts as open: pair-code answers live, no code, and the page gets the session', async () => {
    const u = await start(fakeProvider());
    expect(JSON.parse((await ping(u, { id: W1 })).body)).toEqual({ focus: null });
    const r = JSON.parse((await ask(u, { sessionId: 's1' })).body);
    expect(r).toEqual({ live: true });
    expect(JSON.parse((await ping(u, { id: W1 })).body)).toEqual({ focus: { seq: 1, sessionId: 's1' } });
    await ask(u, { sessionId: 's2' });
    expect(JSON.parse((await ping(u, { id: W1 })).body).focus).toEqual({ seq: 2, sessionId: 's2' });
    // an invalid session id is not passed on
    await ask(u, { sessionId: '../x' });
    expect(JSON.parse((await ping(u, { id: W1 })).body).focus.seq).toBe(2);
  });

  it('a page with an open stream is told at once that a session asks for it', async () => {
    const u = await start(fakeProvider());
    await ping(u, { id: W1 });
    const st = await openStream(u, '/api/stream', auth);
    await ask(u, { sessionId: 's1' });
    expect(await st.next(/event: focus\ndata: \{\}\n\n/)).toMatch(/event: focus/);
    st.req.destroy();
  });

  it('closing the hub tells the open pages before ending their streams (spec 2026-11-27-old-window-after-update)', async () => {
    const u = await start(fakeProvider());
    const st = await openStream(u, '/api/stream', auth);
    const ended = new Promise<void>((ok) => st.res.on('end', () => ok()));
    const h = hub!;
    hub = undefined;
    await h.close();
    expect(await st.next(/event: bye\n/)).toMatch(/event: bye\ndata: \{"reason":"stopped"\}\n\n/);
    await ended;
  });

  it('a page that closed or stopped pinging no longer counts', async () => {
    let t = 1_000_000;
    const u = await start(fakeProvider(), { now: () => t });
    await ping(u, { id: W1 });
    await ping(u, { id: W2 });
    await ping(u, { id: W1, closing: true });
    expect(JSON.parse((await ask(u)).body).live).toBe(true); // W2 still open
    expect(hub!.windows()).toBe(1); // holds the hub up (main.ts idle check)
    t += WINDOW_FRESH_MS;
    expect(hub!.windows()).toBe(0);
    expect(JSON.parse((await ask(u)).body).code).toMatch(/^[0-9a-f]{64}$/);
  });

  it('the window route needs the token and a valid id', async () => {
    const u = await start(fakeProvider());
    expect((await ping(u, { id: W1 }, { 'content-type': 'application/json' })).status).toBe(401);
    for (const body of [{}, { id: 'x' }, { id: 'A'.repeat(32) }, []]) expect((await ping(u, body)).status).toBe(400);
    expect(JSON.parse((await ask(u)).body).code).toBeDefined();
  });
});

describe('pin and disconnect endpoints', () => {
  const call = (u: URL, what: string, method: string, body?: unknown, sid = 's1', headers: Record<string, string> = auth) =>
    req(u, `/api/sessions/${sid}/${what}`, { method, headers: { ...headers, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });
  it('pin: 200 stores and clears; 400 bad body; 404 unknown; 401/403 without checks', async () => {
    const u = await start(fakeProvider());
    const r = await call(u, 'pin', 'PUT', { pinned: true });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ pinned: true });
    expect(await isPinned('s1')).toBe(true);
    expect((await call(u, 'pin', 'PUT', { pinned: false })).status).toBe(200);
    expect(await isPinned('s1')).toBe(false);
    for (const b of [{}, { pinned: 'yes' }, [], { pinned: 1 }]) expect((await call(u, 'pin', 'PUT', b)).status).toBe(400);
    expect((await call(u, 'pin', 'PUT', { pinned: true }, 'nope')).status).toBe(404);
    expect((await call(u, 'pin', 'PUT', { pinned: true }, 's1', {})).status).toBe(401);
    expect((await call(u, 'pin', 'PUT', { pinned: true }, 's1', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect(await isPinned('s1')).toBe(false);
    expect((await call(u, 'pin', 'POST', { pinned: true })).status).toBe(404);
  });
  it('disconnect: 200 ends an active session like /cc off and keeps it listed (not removed); 409 when already ended', async () => {
    const u = await start(fakeProvider());
    const r = await call(u, 'disconnect', 'POST');
    expect(r.status).toBe(200);
    const reg = (await getRegistration('s1'))!;
    expect(reg.disconnectReason).toBe('off');
    expect(reg.disconnectedAt).toBeDefined();
    expect(isRemoved(reg)).toBe(false);
    expect((await call(u, 'disconnect', 'POST')).status).toBe(409);
  });
  it('disconnect: 404 unknown, 401/403 without checks (nothing changes), only POST', async () => {
    const u = await start(fakeProvider());
    expect((await call(u, 'disconnect', 'POST', undefined, 'nope')).status).toBe(404);
    expect((await call(u, 'disconnect', 'POST', undefined, 's1', {})).status).toBe(401);
    expect((await call(u, 'disconnect', 'POST', undefined, 's1', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect((await call(u, 'disconnect', 'GET')).status).toBe(404);
    expect((await getRegistration('s1'))!.disconnectedAt).toBeUndefined();
  });
});

describe('remove endpoint', () => {
  const post = (u: URL, sid = 's1', headers: Record<string, string> = auth) => req(u, `/api/sessions/${sid}/remove`, { method: 'POST', headers });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });
  it('200 disconnects an active session with reason removed and marks it removed', async () => {
    const u = await start(fakeProvider());
    const r = await post(u);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ ok: true });
    const reg = (await getRegistration('s1'))!;
    expect(reg.disconnectReason).toBe('removed');
    expect(isRemoved(reg)).toBe(true);
  });
  it('200 for an ended session: only marks it', async () => {
    await markDisconnected('s1', 'off');
    const u = await start(fakeProvider());
    expect((await post(u)).status).toBe(200);
    const reg = (await getRegistration('s1'))!;
    expect(reg.disconnectReason).toBe('off');
    expect(isRemoved(reg)).toBe(true);
  });
  it('404 for an unknown session or an invalid id', async () => {
    const u = await start(fakeProvider());
    expect((await post(u, 'nope')).status).toBe(404);
    expect((await post(u, '..%2Fx')).status).toBe(404);
  });
  it('401 without token and 403 for a foreign Origin; nothing changes', async () => {
    const u = await start(fakeProvider());
    expect((await post(u, 's1', {})).status).toBe(401);
    expect((await post(u, 's1', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    const reg = (await getRegistration('s1'))!;
    expect(reg.disconnectedAt).toBeUndefined();
    expect(isRemoved(reg)).toBe(false);
  });
  it('only POST', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions/s1/remove', { headers: auth })).status).toBe(404);
  });
  it('open streams get a sessions change at once', async () => {
    const u = await start(fakeProvider(), { pollMs: 60_000 });
    const s = await openStream(u, '/api/stream', auth);
    try {
      expect((await post(u)).status).toBe(200);
      await s.next(/event: sessions/);
    } finally {
      s.req.destroy();
    }
  });
});

describe('attachments endpoint', () => {
  const up = (u: URL, body: Buffer | string, o: { sid?: string; name?: string | null; headers?: Record<string, string> } = {}) =>
    req(u, `/api/sessions/${o.sid ?? 's1'}/attachments`, {
      method: 'POST',
      headers: {
        ...auth,
        'content-type': 'image/png',
        ...(o.name === null ? {} : { 'x-file-name': encodeURIComponent(o.name ?? 'shot é.png') }),
        ...o.headers,
      },
      body,
    });
  const stored = () => {
    const dir = path.join(paths().attachmentsDir, 's1');
    return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  };
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, protocol: PROTOCOL });
  });
  it('stores the raw body and returns its absolute path', async () => {
    const u = await start(fakeProvider());
    const r = await up(u, Buffer.from([1, 2, 3, 4]));
    expect(r.status).toBe(200);
    const { path: p } = JSON.parse(r.body) as { path: string };
    expect(path.isAbsolute(p)).toBe(true);
    expect(path.dirname(p)).toBe(path.join(paths().attachmentsDir, 's1'));
    expect(path.basename(p)).toMatch(/^[0-9a-f]{16}-shot é\.png$/);
    expect([...fs.readFileSync(p)]).toEqual([1, 2, 3, 4]);
    if (process.platform !== 'win32') expect(fs.statSync(p).mode & 0o777).toBe(0o600);
  });
  it('sanitizes the name: base name only', async () => {
    const u = await start(fakeProvider());
    const r = await up(u, 'x', { name: '../../evil.sh' });
    expect(r.status).toBe(200);
    const p = JSON.parse(r.body).path as string;
    expect(path.dirname(p)).toBe(path.join(paths().attachmentsDir, 's1'));
    expect(path.basename(p)).toMatch(/^[0-9a-f]{16}-evil\.sh$/);
  });
  it('400 without a file name or with a badly encoded one', async () => {
    const u = await start(fakeProvider());
    expect((await up(u, 'x', { name: null })).status).toBe(400);
    expect((await req(u, '/api/sessions/s1/attachments', { method: 'POST', headers: { ...auth, 'x-file-name': '%E0%A4%A' }, body: 'x' })).status).toBe(400);
    expect(stored()).toEqual([]);
  });
  it('413 over 20 MB (declared or streamed) and nothing is kept', async () => {
    const u = await start(fakeProvider());
    expect((await up(u, Buffer.alloc(20 * 1024 * 1024 + 1))).status).toBe(413);
    expect(stored()).toEqual([]);
    // Chunked (no Content-Length): caught while streaming.
    const status = await new Promise<number>((resolve, reject) => {
      const r = http.request(
        {
          host: '127.0.0.1', port: u.port, path: '/api/sessions/s1/attachments', method: 'POST',
          headers: { host: `127.0.0.1:${u.port}`, ...auth, 'x-file-name': 'a.bin', 'transfer-encoding': 'chunked' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode!);
        },
      );
      r.on('error', reject);
      for (let i = 0; i < 21; i++) r.write(Buffer.alloc(1024 * 1024));
      r.end();
    });
    expect(status).toBe(413);
    expect(stored()).toEqual([]);
  });
  it('404 for an unknown session or an invalid id, 409 for a disconnected one', async () => {
    const u = await start(fakeProvider());
    expect((await up(u, 'x', { sid: 'nope' })).status).toBe(404);
    expect((await up(u, 'x', { sid: '..%2Fx' })).status).toBe(404);
    await markDisconnected('s1', 'off');
    const r = await up(u, 'x');
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('session-disconnected');
    expect(stored()).toEqual([]);
  });
  it('409 with the version code for a session of another protocol, and nothing is stored', async () => {
    const u = await start(fakeProvider());
    for (const [protocol, direction] of [[PROTOCOL - 1, 'older'], [PROTOCOL + 1, 'newer'], [undefined, 'older']] as const) {
      await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, protocol });
      const r = await up(u, 'x');
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body).code).toBe(`session-${direction}-version`);
    }
    expect(stored()).toEqual([]);
  });
  it('401 without token and 403 for a foreign Origin; nothing is stored', async () => {
    const u = await start(fakeProvider());
    expect((await up(u, 'x', { headers: { authorization: '' } })).status).toBe(401);
    expect((await up(u, 'x', { headers: { origin: 'http://evil.com' } })).status).toBe(403);
    expect(fs.existsSync(paths().attachmentsDir)).toBe(false);
  });
  it('only POST', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/sessions/s1/attachments', { headers: auth })).status).toBe(404);
  });
});

describe('resume endpoint (background sessions)', () => {
  const post = (u: URL, sid = 's1', headers: Record<string, string> = auth) => req(u, `/api/sessions/${sid}/resume`, { method: 'POST', headers });
  const live = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'interactive', sessionId: 's1', name: 'n', status: 'idle', ...over });
  /** The folders that exist (the registered '/x' unless a test says otherwise). */
  let dirs: Set<string>;
  const folderExists = async (p: string) => dirs.has(p);
  beforeEach(async () => {
    resetResumeStates();
    dirs = new Set(['/x']);
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });
  it('202 starts claude --bg --resume for an ended session that no longer runs', async () => {
    await markDisconnected('s1', 'exited');
    const resume = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [live({ sessionId: 'other' })], resume } });
    const r = await post(u);
    expect(r.status).toBe(202);
    expect(resume).toHaveBeenCalledTimes(1);
    expect((resume.mock.calls[0] as unknown as [{ sessionId: string; cwd: string }])[0]).toMatchObject({ sessionId: 's1', cwd: '/x' });
    expect(isResuming('s1')).toBe(true);
    expect((await post(u)).status).toBe(409); // already resuming
  });
  it('409 for a connected session, and for one still running in a terminal (after /cc off)', async () => {
    const resume = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [live()], resume } });
    expect((await post(u)).status).toBe(409);
    await markDisconnected('s1', 'off');
    expect((await post(u)).status).toBe(409);
    expect(resume).not.toHaveBeenCalled();
  });
  it('503 when running sessions cannot be listed: never guesses', async () => {
    await markDisconnected('s1', 'exited');
    const resume = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => null, resume } });
    expect((await post(u)).status).toBe(503);
    expect(resume).not.toHaveBeenCalled();
  });
  it('a failure of claude --bg becomes the resume error', async () => {
    await markDisconnected('s1', 'exited');
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [], resume: async () => ({ ok: false as const, error: 'Workspace not trusted.' }) } });
    expect((await post(u)).status).toBe(202);
    await new Promise((r) => setTimeout(r, 20));
    expect(resumeView('s1', null)).toEqual({ resumeError: 'Workspace not trusted.' });
  });
  it('a resume that started a copy records it on the session and keeps waiting for the copy', async () => {
    await markDisconnected('s1', 'clear');
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [], resume: async () => ({ ok: true as const, copyId: '12d07505' }) } });
    expect((await post(u)).status).toBe(202);
    await vi.waitFor(async () => expect((await getRegistration('s1'))?.continuedAs).toBe('12d07505'), { timeout: 5000 });
    expect(isResuming('s1')).toBe(true);
  });
  it('409 copy-running while the copy an earlier resume started still runs or is connected', async () => {
    const COPY = '12d07505-0000-4000-8000-000000000002';
    await markDisconnected('s1', 'clear');
    const resume = vi.fn(async () => ({ ok: true as const }));
    let list: LiveSession[] = [live({ sessionId: COPY, kind: 'background', bgId: '12d07505' })];
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => list, resume } });
    // The copy has not registered yet: known by its short id only.
    await updateRegistration('s1', { continuedAs: '12d07505' });
    let r = await post(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('copy-running');
    // Registered and linked: refused while it runs, or while it is connected to the app.
    await updateRegistration('s1', { continuedAs: COPY });
    expect((await post(u)).status).toBe(409);
    list = [];
    await register({ sessionId: COPY, transcriptPath: '/t.jsonl', cwd: '/x', pid: 43 });
    expect(JSON.parse((await post(u)).body).code).toBe('copy-running');
    // The copy ended too: a new resume is allowed.
    await markDisconnected(COPY, 'exited');
    expect((await post(u)).status).toBe(202);
    expect(resume).toHaveBeenCalledTimes(1);
  });
  it('a background job that ran /clear keeps its short id but holds another conversation: no refusal', async () => {
    await markDisconnected('s1', 'clear');
    await updateRegistration('s1', { continuedAs: '12d07505' });
    const resume = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [live({ sessionId: 'c7aea875-0000-4000-8000-000000000003', kind: 'background', bgId: '12d07505' })], resume } });
    expect((await post(u)).status).toBe(202);
  });
  it('Claude Code refusing the home folder in the background gives the code home-folder (the app explains it)', async () => {
    await markDisconnected('s1', 'exited');
    const msg = 'Workspace not trusted. The home directory is trusted one session at a time — start this from an interactive terminal there, or from a project directory.';
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [], resume: async () => ({ ok: false as const, error: msg }) } });
    expect((await post(u)).status).toBe(202);
    await vi.waitFor(() => expect(resumeView('s1', null)).toEqual({ resumeError: msg, resumeErrorCode: 'home-folder' }), { timeout: 5000 });
  });
  // Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): the session's folder was a deleted worktree.
  // The platform is pinned and the paths are that platform's own (a POSIX path read as a Windows one would not walk
  // back to the same string): both run on every OS.
  describe.each([
    { platform: 'linux' as const, repo: '/repo', home: '/h', wt: (root: string, n: string) => `${root}/.claude/worktrees/${n}` },
    { platform: 'win32' as const, repo: 'C:\\repo', home: 'C:\\Users\\h', wt: (root: string, n: string) => `${root}\\.claude\\worktrees\\${n}` },
  ])('a registered folder that no longer exists ($platform)', ({ platform, repo, home: h, wt }) => {
    const transcript = (cwd: string) => {
      const f = path.join(home, 'proj', 's1.jsonl');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify({ type: 'user', cwd: '/elsewhere' }) + '\n' + JSON.stringify({ type: 'assistant', cwd }) + '\n');
      return f;
    };
    const bg = (resume: () => Promise<{ ok: true }>) => ({ platform, folderExists, home: h, listLive: async () => [], resume });
    it("resumes in the folder of the transcript's last line, and records it", async () => {
      await register({ sessionId: 's1', transcriptPath: transcript(repo), cwd: wt(repo, 'w'), pid: 42 });
      await markDisconnected('s1', 'exited');
      dirs = new Set([repo]);
      const resume = vi.fn(async () => ({ ok: true as const }));
      const u = await start(fakeProvider(), { bg: bg(resume) });
      expect((await post(u)).status).toBe(202);
      expect((resume.mock.calls[0] as unknown as [{ cwd: string }])[0].cwd).toBe(repo);
      expect((await getRegistration('s1'))?.cwd).toBe(repo);
    });
    it('both gone: walks back to the main checkout of the worktree', async () => {
      await register({ sessionId: 's1', transcriptPath: transcript(`${wt(repo, 'w2')}${platform === 'win32' ? '\\' : '/'}sub`), cwd: wt(repo, 'w'), pid: 42 });
      await markDisconnected('s1', 'exited');
      dirs = new Set([repo]);
      const resume = vi.fn(async () => ({ ok: true as const }));
      const u = await start(fakeProvider(), { bg: bg(resume) });
      expect((await post(u)).status).toBe(202);
      expect((resume.mock.calls[0] as unknown as [{ cwd: string }])[0].cwd).toBe(repo);
      expect((await getRegistration('s1'))?.cwd).toBe(repo);
    });
    it('none exists: 409 folder-missing, nothing runs and the registry keeps its folder', async () => {
      await register({ sessionId: 's1', transcriptPath: transcript(wt(repo, 'w')), cwd: wt(repo, 'w'), pid: 42 });
      await markDisconnected('s1', 'exited');
      dirs = new Set();
      const resume = vi.fn(async () => ({ ok: true as const }));
      const u = await start(fakeProvider(), { bg: bg(resume) });
      const r = await post(u);
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body).code).toBe('folder-missing');
      expect(resume).not.toHaveBeenCalled();
      expect(isResuming('s1')).toBe(false);
      expect((await getRegistration('s1'))?.cwd).toBe(wt(repo, 'w'));
    });
    it('never walks back to the home folder', async () => {
      await register({ sessionId: 's1', transcriptPath: transcript(h), cwd: wt(h, 'w'), pid: 42 });
      await markDisconnected('s1', 'exited');
      // The home folder exists: only the rule keeps Resume out of it.
      dirs = new Set([h]);
      const resume = vi.fn(async () => ({ ok: true as const }));
      const u = await start(fakeProvider(), { bg: bg(resume) });
      expect(JSON.parse((await post(u)).body).code).toBe('folder-missing');
      expect(resume).not.toHaveBeenCalled();
    });
  });
  it('claude nowhere: 503 claude-missing before anything runs', async () => {
    await markDisconnected('s1', 'exited');
    const resume = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { claude: () => null, folderExists, listLive: async () => [], resume } });
    const r = await post(u);
    expect(r.status).toBe(503);
    expect(JSON.parse(r.body).code).toBe('claude-missing');
    expect(resume).not.toHaveBeenCalled();
  });
  it('404 for unknown or removed sessions; 401 without token', async () => {
    const u = await start(fakeProvider(), { bg: { folderExists, listLive: async () => [], resume: async () => ({ ok: true as const }) } });
    expect((await post(u, 'nope')).status).toBe(404);
    expect((await post(u, 's1', {})).status).toBe(401);
    await markRemoved('s1');
    expect((await post(u)).status).toBe(404);
  });
});

describe('command endpoint (background sessions)', () => {
  const post = (u: URL, body: unknown, sid = 's1', headers: Record<string, string> = json) =>
    req(u, `/api/sessions/${sid}/command`, { method: 'POST', headers, body: JSON.stringify(body) });
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
  });
  it('200 types the command into the background session', async () => {
    let startedAt = 0;
    const type = vi.fn(async () => {
      startedAt = Date.now();
      await new Promise((r) => setTimeout(r, 30));
    });
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    const r = await post(u, { text: '/compact' });
    expect(r.status).toBe(200);
    // From before the typing: Claude Code may reject the command before the answer goes out.
    expect(Date.parse(JSON.parse(r.body).typedAt)).toBeLessThanOrEqual(startedAt);
    expect(type).toHaveBeenCalledWith('5e1b5e9b', '/compact');
  });
  it('400 for anything but a one-line slash command', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    for (const text of ['compact', '/compact\n/clear', 7, '']) expect((await post(u, { text })).status).toBe(400);
    expect(type).not.toHaveBeenCalled();
  });
  it('503 with code claude-missing when the hub cannot find claude (the app says so)', async () => {
    const listLive = Object.assign(async () => null, { claudeMissing: () => true });
    const u = await start(fakeProvider(), { bg: { listLive, type: vi.fn(async () => {}), platform: 'linux' } });
    const r = await post(u, { text: '/compact' });
    expect(r.status).toBe(503);
    expect(JSON.parse(r.body).code).toBe('claude-missing');
  });
  it('403 for the /cc settings and /cc off: only a command typed in the terminal changes them; a bare /cc runs', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    for (const text of ['/ai-chat-center:cc answers on', '/cc answers on', '/ai-chat-center:cc window off', '/ai-chat-center:cc usage on', '/ai-chat-center:cc off', '/AI-CHAT-CENTER:CC  Answers  On', '/ai-chat-center:cc whatever']) {
      expect((await post(u, { text })).status, text).toBe(403);
    }
    expect(type).not.toHaveBeenCalled();
    expect((await post(u, { text: '/ai-chat-center:cc' })).status).toBe(200);
    expect(type).toHaveBeenCalledWith('5e1b5e9b', '/ai-chat-center:cc');
  });
  it('404 for an interactive session or an ended one; 409 while busy; 501 on Windows', async () => {
    const type = vi.fn(async () => {});
    let list: LiveSession[] = [bgLive({ kind: 'interactive', bgId: undefined })];
    const u = await start(fakeProvider(), { bg: { listLive: async () => list, type, platform: 'linux' } });
    expect((await post(u, { text: '/compact' })).status).toBe(404);
    list = [bgLive({ status: 'busy' })];
    await setBusy('s1'); // a turn is on
    expect((await post(u, { text: '/compact' })).status).toBe(409);
    await clearBusy('s1');
    list = [bgLive({ status: 'waiting' })];
    expect((await post(u, { text: '/compact' })).status).toBe(409);
    await markDisconnected('s1', 'exited');
    list = [bgLive()];
    expect((await post(u, { text: '/compact' })).status).toBe(404);
    expect(type).not.toHaveBeenCalled();
    await hub!.close();
    hub = undefined;
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
    const w = await start(fakeProvider(), { bg: { listLive: async () => list, type, platform: 'win32' } });
    expect((await post(w, { text: '/compact' })).status).toBe(501);
  });
  // Review 2026-11-27: same rule as the session list. `claude agents` says busy while a background task runs
  // after the turn ended; without the hub's turn marker the app shows the session idle, and commands work.
  it('busy in `claude agents` without the turn marker (a background task) is idle: 200', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive({ status: 'busy' })], type, platform: 'linux' } });
    expect((await post(u, { text: '/model sonnet' })).status).toBe(200);
    expect(type).toHaveBeenCalledWith('5e1b5e9b', '/model sonnet');
    await setBusy('s1');
    expect((await post(u, { text: '/model sonnet' })).status).toBe(409);
    expect(type).toHaveBeenCalledTimes(1);
  });
  it('one command at a time per session; a failure is 502', async () => {
    let release!: () => void;
    const type = vi.fn(() => new Promise<void>((r) => (release = r)));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    const first = post(u, { text: '/compact' });
    await vi.waitFor(() => expect(type).toHaveBeenCalledTimes(1));
    expect((await post(u, { text: '/compact' })).status).toBe(409);
    release();
    expect((await first).status).toBe(200);
    await hub!.close();
    hub = undefined;
    const f = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type: async () => { throw new Error('the session prompt did not show'); }, platform: 'linux' } });
    expect((await post(f, { text: '/compact' })).status).toBe(502);
  });
});

describe('connect endpoint (overview panel, spec 2026-12-02-overview-panel)', () => {
  const post = (u: URL, id = '5e1b5e9b', headers: Record<string, string> = auth) => req(u, `/api/background/${id}/connect`, { method: 'POST', headers });
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's9', name: 'n', status: 'idle', ...over });
  it('200 types the bare /cc (and nothing else) into a running background session that is not connected', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive({ state: 'blocked' })], type, platform: 'linux' } });
    expect((await post(u)).status).toBe(200);
    expect(type).toHaveBeenCalledWith('5e1b5e9b', '/ai-chat-center:cc');
  });
  it('401 without the token; 400 for an invalid id; 404 for an unknown or interactive session', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive(), bgLive({ kind: 'interactive', bgId: undefined, sessionId: 's8' })], type, platform: 'linux' } });
    expect((await post(u, '5e1b5e9b', {})).status).toBe(401);
    for (const id of ['5E1B5E9B', '5e1b5e9', 'x;rm -rf', '..']) expect((await post(u, encodeURIComponent(id))).status, id).not.toBe(200);
    expect((await post(u, '5e1b5e9')).status).toBe(400);
    expect((await post(u, '00000000')).status).toBe(404);
    expect(type).not.toHaveBeenCalled();
  });
  it('409 when already connected, busy or waiting on a dialog; 501 on Windows', async () => {
    const type = vi.fn(async () => {});
    let list: LiveSession[] = [bgLive({ status: 'busy' })];
    const u = await start(fakeProvider(), { bg: { listLive: async () => list, type, platform: 'linux' } });
    expect((await post(u)).status).toBe(409);
    list = [bgLive({ status: 'waiting' })];
    expect((await post(u)).status).toBe(409);
    await register({ sessionId: 's9', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
    list = [bgLive()];
    const r = await post(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('already-connected');
    expect(type).not.toHaveBeenCalled();
    await hub!.close();
    hub = undefined;
    const w = await start(fakeProvider(), { bg: { listLive: async () => [bgLive({ sessionId: 's7' })], type, platform: 'win32' } });
    expect((await post(w)).status).toBe(501);
  });
  it('an ended registration may connect again', async () => {
    const type = vi.fn(async () => {});
    await register({ sessionId: 's9', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
    await markDisconnected('s9', 'exited');
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    expect((await post(u)).status).toBe(200);
  });
  it('one at a time and a cooldown per session; a failure is 502 and lifts the cooldown', async () => {
    let t = 1_000_000;
    let release!: () => void;
    const type = vi.fn(() => new Promise<void>((r) => (release = r)));
    const u = await start(fakeProvider(), { now: () => t, bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    const first = post(u);
    await vi.waitFor(() => expect(type).toHaveBeenCalledTimes(1));
    expect((await post(u)).status).toBe(429);
    release();
    expect((await first).status).toBe(200);
    expect((await post(u)).status).toBe(429);
    t += CONNECT_COOLDOWN_MS;
    const again = post(u);
    await vi.waitFor(() => expect(type).toHaveBeenCalledTimes(2));
    release();
    expect((await again).status).toBe(200);
    await hub!.close();
    hub = undefined;
    const fail = vi.fn(async () => {
      throw new Error('the session prompt did not show');
    });
    const f = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type: fail, platform: 'linux' } });
    expect((await post(f)).status).toBe(502);
    expect((await post(f)).status).toBe(502);
    expect(fail).toHaveBeenCalledTimes(2);
  });
});

describe('open-terminal endpoint (background sessions)', () => {
  const post = (u: URL, sid = 's1', headers: Record<string, string> = auth) => req(u, `/api/sessions/${sid}/open-terminal`, { method: 'POST', headers });
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'waiting', ...over });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/proj/x', pid: 42, configDir: '/home/u/.claude-work' });
  });
  it('200 opens a terminal on the background session, in its folder, even while it waits', async () => {
    const openTerminal = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], openTerminal } });
    const r = await post(u);
    expect(r.status).toBe(200);
    expect(openTerminal).toHaveBeenCalledWith({ bgId: '5e1b5e9b', cwd: '/proj/x', configDir: '/home/u/.claude-work' });
  });
  it('409 for an interactive session and for a disconnected one; 404 unknown; 401 without token; 503 failed lookup', async () => {
    const openTerminal = vi.fn(async () => ({ ok: true as const }));
    let list: LiveSession[] | null = [bgLive({ kind: 'interactive', bgId: undefined })];
    const u = await start(fakeProvider(), { bg: { listLive: async () => list, openTerminal } });
    let r = await post(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('not-background');
    list = null;
    expect((await post(u)).status).toBe(503);
    list = [bgLive()];
    expect((await post(u, 'nope')).status).toBe(404);
    expect((await post(u, 's1', {})).status).toBe(401);
    await markDisconnected('s1', 'exited');
    r = await post(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('session-disconnected');
    expect(openTerminal).not.toHaveBeenCalled();
  });
  it('502 with a code when no terminal opens; the message carries no token', async () => {
    const u = await start(fakeProvider(), {
      bg: { listLive: async () => [bgLive()], openTerminal: async () => ({ ok: false as const, code: 'no-terminal' as const, error: 'no terminal program found' }) },
    });
    const r = await post(u);
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: 'no terminal program found', code: 'no-terminal' });
    expect(r.body).not.toContain(TOKEN);
  });
  it('409 folder-missing when the session folder is gone', async () => {
    const u = await start(fakeProvider(), {
      bg: { listLive: async () => [bgLive()], openTerminal: async () => ({ ok: false as const, code: 'folder-missing' as const, error: 'the session folder does not exist' }) },
    });
    const r = await post(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('folder-missing');
  });
});

describe('stop, respawn and rm endpoints (spec 2026-11-26-stop-respawn-rm)', () => {
  const post = (u: URL, action: string, sid = 's1', headers: Record<string, string> = auth) => req(u, `/api/sessions/${sid}/${action}`, { method: 'POST', headers });
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });
  const ok = () => vi.fn(async (_a: string, _id: string, _c?: string) => ({ ok: true as const }));
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, configDir: '/home/u/.claude-work' });
  });

  it('stop runs claude stop <bgId> with the session config dir and disconnects it at once', async () => {
    const manage = ok();
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], manage } });
    const r = await post(u, 'stop');
    expect(r.status).toBe(200);
    expect(manage).toHaveBeenCalledWith('stop', '5e1b5e9b', '/home/u/.claude-work');
    const reg = (await getRegistration('s1'))!;
    expect(reg.disconnectReason).toBe('exited');
    expect(isRemoved(reg)).toBe(false);
  });

  it('respawn runs claude respawn <bgId>, keeps the session connected and tells the provider a restart is coming', async () => {
    const manage = ok();
    const expectRestart = vi.fn();
    const u = await start(fakeProvider({ expectRestart }), { bg: { listLive: async () => [bgLive({ status: 'busy' })], manage } });
    expect((await post(u, 'respawn')).status).toBe(200);
    expect(manage).toHaveBeenCalledWith('respawn', '5e1b5e9b', '/home/u/.claude-work');
    expect(expectRestart).toHaveBeenCalledWith('s1');
    expect(isActive((await getRegistration('s1'))!)).toBe(true);
  });

  it('rm runs claude rm <bgId> and takes the session out of the app', async () => {
    const manage = ok();
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], manage } });
    expect((await post(u, 'rm')).status).toBe(200);
    expect(manage).toHaveBeenCalledWith('rm', '5e1b5e9b', '/home/u/.claude-work');
    expect(isRemoved((await getRegistration('s1'))!)).toBe(true);
  });

  it('rm of an ended session finds its short id among the stopped ones', async () => {
    await markDisconnected('s1', 'exited');
    const manage = ok();
    const listStopped = async () => [{ bgId: 'abcdef01', sessionId: 's1', cwd: '/x', name: 'n' }];
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], listStopped, manage } });
    expect((await post(u, 'rm')).status).toBe(200);
    expect(manage).toHaveBeenCalledWith('rm', 'abcdef01', '/home/u/.claude-work');
    // stop and respawn need a running session
    expect((await post(u, 'stop')).status).toBe(404);
  });

  it('409 not-background for an interactive session; 409 for a disconnected one; 503 when the lookup fails', async () => {
    const manage = ok();
    let list: LiveSession[] | null = [bgLive({ kind: 'interactive', bgId: undefined })];
    const u = await start(fakeProvider(), { bg: { listLive: async () => list, listStopped: async () => [], manage } });
    for (const a of ['stop', 'respawn', 'rm']) {
      const r = await post(u, a);
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body).code).toBe('not-background');
    }
    list = null;
    expect((await post(u, 'stop')).status).toBe(503);
    list = [bgLive()];
    await markDisconnected('s1', 'off');
    const r = await post(u, 'respawn');
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('session-disconnected');
    expect(manage).not.toHaveBeenCalled();
  });

  it("a refusal of claude is 502 with a fixed message (claude's output, which may hold paths, stays in the hub log), and the registration is untouched", async () => {
    const u = await start(fakeProvider(), {
      bg: { listLive: async () => [bgLive()], manage: async () => ({ ok: false as const, error: 'Not safe to remove: /home/u/proj has unpushed commits' }) },
    });
    const r = await post(u, 'rm');
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: 'claude rm failed', code: 'claude-failed' });
    expect(r.body).not.toContain(TOKEN);
    const reg = (await getRegistration('s1'))!;
    expect(isActive(reg)).toBe(true);
    expect(isRemoved(reg)).toBe(false);
  });

  it("the hub log keeps claude's error with its addresses, but never the token", async () => {
    const logs: string[] = [];
    const error = `failed near ${TOKEN} after GET http://localhost:4000/graphql`;
    const u = await start(fakeProvider(), { log: (m) => logs.push(m), bg: { listLive: async () => [bgLive()], manage: async () => ({ ok: false as const, error }) } });
    expect((await post(u, 'rm')).status).toBe(502);
    const line = logs.find((l) => l.startsWith('claude rm '));
    expect(line).toBe('claude rm 5e1b5e9b failed: failed near [redacted] after GET http://localhost:4000/graphql');
  });

  it('one action at a time per session', async () => {
    let release!: () => void;
    const manage = vi.fn(() => new Promise<{ ok: true }>((r) => (release = () => r({ ok: true }))));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], manage } });
    const first = post(u, 'respawn');
    await vi.waitFor(() => expect(manage).toHaveBeenCalledTimes(1));
    expect((await post(u, 'stop')).status).toBe(409);
    release();
    expect((await first).status).toBe(200);
  });

  it('404 unknown or removed; 401 without token; 403 foreign Origin; only POST', async () => {
    const manage = ok();
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], manage } });
    expect((await post(u, 'stop', 'nope')).status).toBe(404);
    expect((await post(u, 'stop', 's1', {})).status).toBe(401);
    expect((await post(u, 'stop', 's1', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect((await req(u, '/api/sessions/s1/stop', { headers: auth })).status).toBe(404);
    await markRemoved('s1');
    expect((await post(u, 'rm')).status).toBe(404);
    expect(manage).not.toHaveBeenCalled();
  });
});

describe('stopped background sessions (spec 2026-11-26-stop-respawn-rm)', () => {
  const stopped = [
    { bgId: 'abcdef01', sessionId: 's1', cwd: '/x', name: 'old', state: 'done' },
    { bgId: 'abcdef02', sessionId: 's9', cwd: '/y', name: 'other' },
  ];
  const rm = (u: URL, id: string, headers: Record<string, string> = auth) => req(u, `/api/background/${id}/rm`, { method: 'POST', headers });

  it('GET lists them; 503 when the lookup fails; 401 without token', async () => {
    let list: typeof stopped | null = stopped;
    const u = await start(fakeProvider(), { bg: { listStopped: async () => list } });
    const r = await req(u, '/api/background/stopped', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ sessions: stopped });
    expect((await req(u, '/api/background/stopped')).status).toBe(401);
    list = null;
    expect((await req(u, '/api/background/stopped', { headers: auth })).status).toBe(503);
  });

  it('rm removes a stopped one and takes its conversation out of the app', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
    await markDisconnected('s1', 'exited');
    const manage = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listStopped: async () => stopped, manage } });
    expect((await rm(u, 'abcdef01')).status).toBe(200);
    expect(manage).toHaveBeenCalledWith('rm', 'abcdef01', undefined);
    expect(isRemoved((await getRegistration('s1'))!)).toBe(true);
    expect((await rm(u, 'abcdef02')).status).toBe(200); // no registration: fine
  });

  it('rm of a stopped entry leaves a conversation that runs again (resumed with the same session id) connected', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
    const manage = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listStopped: async () => stopped, manage } });
    expect((await rm(u, 'abcdef01')).status).toBe(200);
    const reg = (await getRegistration('s1'))!;
    expect(isRemoved(reg)).toBe(false);
    expect(isActive(reg)).toBe(true);
  });

  it('the same claude rm from the ⋮ menu and from the clean-up is one action at a time', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42 });
    await markDisconnected('s1', 'exited');
    let release!: () => void;
    const manage = vi.fn(() => new Promise<{ ok: true }>((r) => (release = () => r({ ok: true }))));
    const u = await start(fakeProvider(), { bg: { listStopped: async () => stopped, manage } });
    const first = rm(u, 'abcdef01');
    await vi.waitFor(() => expect(manage).toHaveBeenCalledTimes(1));
    const r = await req(u, '/api/sessions/s1/rm', { method: 'POST', headers: auth });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('busy');
    release();
    expect((await first).status).toBe(200);
  });

  it('refuses an id that is not a stopped session (400 invalid, 409 not stopped), and 502 on a refusal', async () => {
    const manage = vi.fn(async () => ({ ok: false as const, error: 'nope' }));
    const u = await start(fakeProvider(), { bg: { listStopped: async () => stopped, manage } });
    expect((await rm(u, 'ABCDEF01')).status).toBe(400);
    expect((await rm(u, '11111111')).status).toBe(409);
    expect(manage).not.toHaveBeenCalled();
    expect((await rm(u, 'abcdef01', {})).status).toBe(401);
    const r = await rm(u, 'abcdef01');
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: 'claude rm failed', code: 'claude-failed' });
  });
});

describe('resume a background session stopped at "Needs input" (overview, 2026-12-04)', () => {
  const stopped = [
    { bgId: 'abcdef01', sessionId: 's1', cwd: '/x', name: 'parked', state: 'blocked' },
    { bgId: 'abcdef02', sessionId: 's2', cwd: '/y', name: 'finished', state: 'done' },
    { bgId: 'abcdef03', sessionId: 's3', cwd: '/z', name: 'stopped', state: 'stopped' },
  ];
  const respawn = (u: URL, id: string, headers: Record<string, string> = auth) => req(u, `/api/background/${id}/respawn`, { method: 'POST', headers });

  it('claude respawn brings back one stopped at "Needs input", and the list looks again soon', async () => {
    const manage = vi.fn(async () => ({ ok: true as const }));
    const expectLiveChange = vi.fn();
    const u = await start(fakeProvider({ expectLiveChange }), { bg: { listStopped: async () => stopped, manage } });
    const r = await respawn(u, 'abcdef01');
    expect(r.status).toBe(200);
    expect(manage).toHaveBeenCalledWith('respawn', 'abcdef01', undefined);
    expect(expectLiveChange).toHaveBeenCalledTimes(1);
  });

  it('only one stopped at "Needs input": 409 for a finished or stopped one, or one that runs; 400 bad id; 401', async () => {
    const manage = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listStopped: async () => stopped, manage } });
    for (const id of ['abcdef02', 'abcdef03', '11111111']) {
      const r = await respawn(u, id);
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body).code).toBe('not-parked');
    }
    expect((await respawn(u, 'ABCDEF01')).status).toBe(400);
    expect((await respawn(u, 'abcdef01', {})).status).toBe(401);
    expect((await respawn(u, 'abcdef01', { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect((await req(u, '/api/background/abcdef01/respawn', { headers: auth })).status).toBe(404);
    expect(manage).not.toHaveBeenCalled();
  });

  it('503 when the lookup fails; 502 with a fixed message when claude refuses', async () => {
    let list: typeof stopped | null = null;
    const manage = vi.fn(async () => ({ ok: false as const, error: 'nope /home/me' }));
    const u = await start(fakeProvider(), { bg: { listStopped: async () => list, manage } });
    expect((await respawn(u, 'abcdef01')).status).toBe(503);
    list = stopped;
    const r = await respawn(u, 'abcdef01');
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: 'claude respawn failed', code: 'claude-failed' });
  });
});

describe('new session endpoint (spec 2026-11-25-app-batch)', () => {
  const live = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/live/dir', kind: 'interactive', sessionId: 'l1', name: 'n', status: 'idle', ...over });
  const post = (u: URL, body: unknown) => req(u, '/api/sessions', { method: 'POST', headers: json, body: JSON.stringify(body) });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/proj/a', pid: 42 });
  });
  const exists = async (p: string) => p !== '/gone';

  it('lists the known folders: of registrations and of running sessions, only existing ones', async () => {
    await register({ sessionId: 's2', transcriptPath: '/t2.jsonl', cwd: '/gone', pid: 43 });
    const u = await start(fakeProvider(), { bg: { listLive: async () => [live()], folderExists: exists } });
    const r = await req(u, '/api/folders', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).folders.map((f: { cwd: string }) => f.cwd).sort()).toEqual(['/live/dir', '/proj/a']);
    expect((await req(u, '/api/folders')).status).toBe(401);
  });

  it('201 starts claude --bg in a known folder with the validated options and returns the short id', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: 'abcd1234' }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, folderExists: exists } });
    const r = await post(u, { cwd: '/proj/a', name: 'minha sessão', model: 'opus', effort: 'high' });
    expect(r.status).toBe(201);
    expect(JSON.parse(r.body)).toEqual({ ok: true, bgId: 'abcd1234' });
    expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ cwd: '/proj/a', name: 'minha sessão', model: 'opus', effort: 'high' }));
  });

  it('400 for an unknown folder or an invalid option; nothing is started', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, folderExists: exists } });
    for (const body of [{ cwd: '/etc' }, { cwd: '/proj/a', name: 'a"; rm' }, { cwd: '/proj/a', model: 'x y' }, { cwd: '/proj/a', effort: 'huge' }, { cwd: 3 }, []]) {
      expect((await post(u, body)).status).toBe(400);
    }
    expect(startFn).not.toHaveBeenCalled();
  });

  it('lists whether each known folder is in a git repository (the worktree checkbox)', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [live()], folderExists: exists, isGitFolder: async (p) => p === '/proj/a' } });
    const r = JSON.parse((await req(u, '/api/folders', { headers: auth })).body);
    expect(Object.fromEntries(r.folders.map((f: { cwd: string; git: boolean }) => [f.cwd, f.git]))).toEqual({ '/proj/a': true, '/live/dir': false });
  });

  it('an isolated session (worktree) starts with the validated name, only in a git folder (idea 8)', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: 'abcd1234' }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [live()], start: startFn, folderExists: exists, isGitFolder: async (p) => p === '/proj/a' } });
    expect((await post(u, { cwd: '/proj/a', worktree: 'billing-fix' })).status).toBe(201);
    expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ cwd: '/proj/a', worktree: 'billing-fix' }));
    startFn.mockClear();
    const notGit = await post(u, { cwd: '/live/dir', worktree: 'x' });
    expect(notGit.status).toBe(400);
    expect(JSON.parse(notGit.body)).toEqual({ error: 'not a git folder', code: 'not-git' });
    for (const worktree of ['a b', '-x', 'a..b', 7]) expect((await post(u, { cwd: '/proj/a', worktree })).status).toBe(400);
    expect(startFn).not.toHaveBeenCalled();
    // An empty value means no worktree.
    expect((await post(u, { cwd: '/live/dir', worktree: '' })).status).toBe(201);
  });

  it('Windows: a folder known as C:\\Work is listed once and accepted as c:\\work', async () => {
    await register({ sessionId: 's3', transcriptPath: '/t3.jsonl', cwd: 'c:\\work', pid: 44 });
    await register({ sessionId: 's4', transcriptPath: '/t4.jsonl', cwd: 'C:\\Work', pid: 45 });
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: 'abcd1234' }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, folderExists: exists, platform: 'win32' } });
    const listed = JSON.parse((await req(u, '/api/folders', { headers: auth })).body).folders.map((f: { cwd: string }) => f.cwd);
    expect(listed.filter((c: string) => c.toLowerCase() === 'c:\\work')).toHaveLength(1);
    expect((await post(u, { cwd: 'c:\\work' })).status).toBe(201);
    expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ cwd: 'c:\\work' }));
  });

  it('502 with the output of claude --bg when it fails', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: async () => ({ ok: false as const, error: 'Workspace not trusted.' }), folderExists: exists } });
    const r = await post(u, { cwd: '/proj/a' });
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body).error).toBe('Workspace not trusted.');
  });
});

describe('start templates (backlog idea 32)', () => {
  const post = (u: URL, body: unknown) => req(u, '/api/sessions', { method: 'POST', headers: json, body: JSON.stringify(body) });
  const list = (u: URL, cwd: string) => req(u, `/api/templates?cwd=${encodeURIComponent(cwd)}`, { headers: auth });
  let me: string;
  let proj: string;
  const BG = 'abcd1234';
  const SID = 'abcd1234-0000-4000-8000-000000000000';
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  beforeEach(() => {
    // The native realpath, like the hub's: on Windows it also expands 8.3 short names (RUNNER~1).
    me = fs.realpathSync.native(tmpDir('acc-me-'));
    proj = path.join(me, 'proj');
    write(path.join(me, '.claude', 'skills', 'coordinator', 'SKILL.md'), '---\nname: coordinator\ndescription: Coordinates developer agents.\n---\nTHE BODY\n');
    write(path.join(me, '.claude', 'agents', 'r.md'), '---\nname: code-reviewer\ndescription: Reviews code\n---\nTHE PROMPT\n');
    write(path.join(proj, '.claude', 'skills', 'release', 'SKILL.md'), '---\ndescription: Releases\n---\n');
  });
  // Skills are not offered on Windows (0.9.13): the tests of skill templates pin a platform that has them, so
  // they run the same on every host; the Windows tests below pin win32.
  const SKILLS = 'linux' as const;
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: proj, kind: 'background', sessionId: SID, bgId: BG, name: 'n', status: 'idle', ...over });

  it('lists the user and folder templates (names and descriptions only) for a folder inside the home folder', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me, platform: SKILLS } });
    const r = await list(u, proj);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({
      templates: [
        { kind: 'skill', name: 'coordinator', scope: 'user', description: 'Coordinates developer agents.' },
        { kind: 'skill', name: 'release', scope: 'project', description: 'Releases' },
        { kind: 'agent', name: 'code-reviewer', scope: 'user', description: 'Reviews code' },
      ],
    });
    expect(r.body).not.toMatch(/THE BODY|THE PROMPT/);
    expect((await req(u, `/api/templates?cwd=${encodeURIComponent(proj)}`)).status).toBe(401);
  });

  it('refuses a folder outside the home folder or none: it never looks into another place', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me } });
    expect((await list(u, '/etc')).status).toBe(400);
    expect((await req(u, '/api/templates', { headers: auth })).status).toBe(400);
  });

  it('Windows lists agents only and says skills are unavailable', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me, platform: 'win32' } });
    expect(JSON.parse((await list(u, proj)).body)).toEqual({ templates: [{ kind: 'agent', name: 'code-reviewer', scope: 'user', description: 'Reviews code' }], skillsUnavailable: true });
  });

  it('an agent template starts claude --bg with --agent <name>; nothing is typed afterwards', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: BG }));
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, type, home: me } });
    const r = await post(u, { cwd: proj, template: { kind: 'agent', name: 'code-reviewer' } });
    expect(r.status).toBe(201);
    expect(JSON.parse(r.body)).toEqual({ ok: true, bgId: BG });
    expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ cwd: proj, agent: 'code-reviewer' }));
    expect(type).not.toHaveBeenCalled();
  });

  it('a template that is not offered for the folder, or malformed, gives 400 and starts nothing', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: BG }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me } });
    const unknown = await post(u, { cwd: proj, template: { kind: 'agent', name: 'coordinator' } });
    expect(unknown.status).toBe(400);
    expect(JSON.parse(unknown.body).code).toBe('unknown-template');
    // The folder's own skill is offered only for that folder.
    expect((await post(u, { cwd: me, template: { kind: 'skill', name: 'release' } })).status).toBe(400);
    for (const template of [{ kind: 'skill', name: 'a; rm' }, { kind: 'command', name: 'coordinator' }, 'coordinator', ['skill'], { kind: 'skill' }]) {
      expect((await post(u, { cwd: proj, template })).status).toBe(400);
    }
    expect(startFn).not.toHaveBeenCalled();
    // None (null or absent) starts a plain session.
    expect((await post(u, { cwd: proj, template: null })).status).toBe(201);
    expect(startFn).toHaveBeenCalledWith(expect.not.objectContaining({ agent: expect.anything() }));
  });

  it('a skill template types /<name> once the new session has connected and is free (two looks in a row)', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: BG }));
    let typed: (v: [string, string]) => void = () => {};
    const done = new Promise<[string, string]>((r) => (typed = r));
    const type = vi.fn(async (id: string, text: string) => typed([id, text]));
    let looks = 0;
    const listLive = async () => {
      looks++;
      return looks < 3 ? [] : [bgLive()];
    };
    const u = await start(fakeProvider(), { bg: { listLive, start: startFn, type, home: me, platform: SKILLS, templateWatch: { intervalMs: 1, sleep: () => new Promise((res) => setTimeout(res, 1)) } } });
    const r = await post(u, { cwd: proj, template: { kind: 'skill', name: 'coordinator' } });
    expect(r.status).toBe(201);
    expect(JSON.parse(r.body)).toEqual({ ok: true, bgId: BG, template: 'pending' });
    expect(startFn).toHaveBeenCalledWith(expect.not.objectContaining({ agent: expect.anything() }));
    // Not connected yet: nothing typed while the registration is missing.
    await new Promise((res) => setTimeout(res, 30));
    expect(type).not.toHaveBeenCalled();
    await register({ sessionId: SID, transcriptPath: '/t.jsonl', cwd: proj, pid: 7 });
    expect(await done).toEqual([BG, '/coordinator']);
    expect(type).toHaveBeenCalledTimes(1);
  });

  it('a skill template without a short id from claude --bg says it was not typed', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: async () => ({ ok: true as const }), type, home: me, platform: SKILLS } });
    const r = await post(u, { cwd: proj, template: { kind: 'skill', name: 'coordinator' } });
    expect(r.status).toBe(201);
    expect(JSON.parse(r.body)).toEqual({ ok: true, template: 'not-typed' });
    expect(type).not.toHaveBeenCalled();
  });

  describe('from plugins', () => {
    const enabled = () => {
      const root = path.join(me, 'plugins', 'coordinator');
      write(path.join(root, '.claude-plugin', 'plugin.json'), '{"name":"coordinator"}');
      write(path.join(root, 'skills', 'coordinator', 'SKILL.md'), '---\nname: coordinator\ndescription: From the plugin\n---\nTHE BODY\n');
      write(path.join(root, 'agents', 'dev.md'), '---\nname: dev\n---\nTHE PROMPT\n');
      return [{ id: 'coordinator@market', root, installPath: root }];
    };

    it("lists the enabled plugins' items after the user's and the folder's, with the plugin and no path", async () => {
      const listPlugins = vi.fn(async () => enabled());
      const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me, platform: SKILLS, listPlugins } });
      const r = await list(u, proj);
      expect(JSON.parse(r.body).templates.slice(3)).toEqual([
        { kind: 'skill', name: 'coordinator:coordinator', scope: 'plugin', plugin: 'coordinator', description: 'From the plugin' },
        { kind: 'agent', name: 'coordinator:dev', scope: 'plugin', plugin: 'coordinator' },
      ]);
      expect(JSON.parse(r.body).templates[0]).toMatchObject({ name: 'coordinator', scope: 'user' });
      expect(r.body).not.toContain(me);
      expect(r.body).not.toMatch(/THE BODY|THE PROMPT|market/);
      expect(listPlugins).toHaveBeenCalledWith(proj, undefined);
    });

    it('Windows: only the agents of the plugins', async () => {
      const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me, platform: 'win32', listPlugins: async () => enabled() } });
      expect(JSON.parse((await list(u, proj)).body).templates.map((t: { name: string }) => t.name)).toEqual(['code-reviewer', 'coordinator:dev']);
    });

    it('plugins that cannot be told: the rest is listed and says so, and a plugin template is refused', async () => {
      const startFn = vi.fn(async () => ({ ok: true as const, bgId: BG }));
      for (const listPlugins of [async () => null, async () => Promise.reject(new Error('boom'))]) {
        const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me, platform: SKILLS, listPlugins } });
        const body = JSON.parse((await list(u, proj)).body);
        expect(body.pluginsFailed).toBe(true);
        expect(body.templates).toHaveLength(3);
        const r = await post(u, { cwd: proj, template: { kind: 'skill', name: 'coordinator:coordinator' } });
        expect([r.status, JSON.parse(r.body).code]).toEqual([400, 'unknown-template']);
        await hub!.close();
        hub = undefined;
      }
      expect(startFn).not.toHaveBeenCalled();
    });

    it('a plugin agent starts with its full name; one not listed, or of a plugin not enabled, starts nothing', async () => {
      const startFn = vi.fn(async () => ({ ok: true as const, bgId: BG }));
      let on = enabled();
      const listPlugins = vi.fn(async () => on);
      const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me, listPlugins } });
      expect((await post(u, { cwd: proj, template: { kind: 'agent', name: 'coordinator:other' } })).status).toBe(400);
      expect(startFn).not.toHaveBeenCalled();
      expect((await post(u, { cwd: proj, template: { kind: 'agent', name: 'coordinator:dev' } })).status).toBe(201);
      expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ agent: 'coordinator:dev' }));
      on = [];
      expect((await post(u, { cwd: proj, template: { kind: 'agent', name: 'coordinator:dev' } })).status).toBe(400);
      expect(startFn).toHaveBeenCalledTimes(1);
      // The user's own agent never waits for the plugins.
      listPlugins.mockClear();
      expect((await post(u, { cwd: proj, template: { kind: 'agent', name: 'code-reviewer' } })).status).toBe(201);
      expect(listPlugins).not.toHaveBeenCalled();
    });

    it('a plugin skill is typed by its full name', async () => {
      let typed: (v: string) => void = () => {};
      const done = new Promise<string>((r) => (typed = r));
      await register({ sessionId: SID, transcriptPath: '/t.jsonl', cwd: proj, pid: 7 });
      const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], start: async () => ({ ok: true as const, bgId: BG }), type: async (_id, text) => typed(text), home: me, platform: SKILLS, listPlugins: async () => enabled(), templateWatch: { intervalMs: 1, sleep: () => new Promise((res) => setTimeout(res, 1)) } } });
      expect((await post(u, { cwd: proj, template: { kind: 'skill', name: 'coordinator:coordinator' } })).status).toBe(201);
      expect(await done).toBe('/coordinator:coordinator');
    });
  });

  it('Windows: a skill template is refused before anything starts', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: BG }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me, platform: 'win32' } });
    const r = await post(u, { cwd: proj, template: { kind: 'skill', name: 'coordinator' } });
    expect(r.status).toBe(400);
    expect(JSON.parse(r.body).code).toBe('template-unavailable');
    expect(startFn).not.toHaveBeenCalled();
  });
});

describe('folder browser and any folder (spec 2026-11-25-any-folder)', () => {
  const post = (u: URL, body: unknown) => req(u, '/api/sessions', { method: 'POST', headers: json, body: JSON.stringify(body) });
  let me: string;
  let root: string;
  beforeEach(() => {
    root = fs.realpathSync.native(tmpDir('acc-anyfolder-'));
    me = path.join(root, 'me');
    fs.mkdirSync(path.join(me, 'new-proj', 'src'), { recursive: true });
    fs.mkdirSync(path.join(me, '.secret'));
    fs.mkdirSync(path.join(root, 'other'));
  });
  const q = (p: string) => encodeURIComponent(p);

  it('lists the subfolders of the home folder by default; needs the token', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me } });
    expect((await req(u, '/api/folders/browse')).status).toBe(401);
    const r = await req(u, '/api/folders/browse', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ path: me, parent: null, entries: [{ name: 'new-proj', path: path.join(me, 'new-proj') }], truncated: false });
  });

  it('enters a subfolder; hidden=1 shows hidden folders', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me } });
    const r = JSON.parse((await req(u, `/api/folders/browse?path=${q(path.join(me, 'new-proj'))}`, { headers: auth })).body);
    expect(r.parent).toBe(me);
    expect(r.entries.map((e: { name: string }) => e.name)).toEqual(['src']);
    const h = JSON.parse((await req(u, '/api/folders/browse?hidden=1', { headers: auth })).body);
    expect(h.entries.map((e: { name: string }) => e.name)).toEqual(['.secret', 'new-proj']);
  });

  it('403 outside the home folder, 400 for a relative path, 404 for a missing one; no path in the error', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: me } });
    const out = await req(u, `/api/folders/browse?path=${q(path.join(root, 'other'))}`, { headers: auth });
    expect(out.status).toBe(403);
    expect(JSON.parse(out.body)).toEqual({ error: 'folder outside the home folder', code: 'folder-outside' });
    expect(out.body).not.toContain(root);
    expect((await req(u, `/api/folders/browse?path=${q('me/new-proj')}`, { headers: auth })).status).toBe(400);
    expect((await req(u, `/api/folders/browse?path=${q(path.join(me, 'nope'))}`, { headers: auth })).status).toBe(404);
  });

  it('starts a new session in a folder never used, inside the home folder, with no CLAUDE_CONFIG_DIR', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: 'abcd1234' }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me } });
    const r = await post(u, { cwd: path.join(me, 'new-proj', 'src', '..'), name: 'novo' });
    expect(r.status).toBe(201);
    expect(startFn).toHaveBeenCalledWith({ cwd: path.join(me, 'new-proj'), name: 'novo', model: undefined, effort: undefined, configDir: undefined });
  });

  it('a folder with an earlier session keeps its config dir', async () => {
    await register({ sessionId: 's9', transcriptPath: '/t9.jsonl', cwd: path.join(me, 'new-proj'), pid: 9, configDir: '/custom/cfg' });
    const startFn = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me } });
    expect((await post(u, { cwd: path.join(me, 'new-proj') })).status).toBe(201);
    expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ configDir: '/custom/cfg' }));
  });

  it('400 for a folder outside the home folder or missing; nothing is started', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me } });
    for (const cwd of [path.join(root, 'other'), path.join(me, 'nope'), 'me/new-proj', path.join(me + '2')]) {
      const r = await post(u, { cwd });
      expect(r.status).toBe(400);
      expect(r.body).not.toContain(root);
    }
    expect(startFn).not.toHaveBeenCalled();
  });

  it('the home folder itself is left to Claude Code: the hub does not refuse it (2.1.347 runs background sessions there)', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: 'abcd1234' }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: startFn, home: me } });
    expect((await post(u, { cwd: me })).status).toBe(201);
    expect(startFn).toHaveBeenCalledWith(expect.objectContaining({ cwd: me }));
  });

  it('502 with code "home-folder" when claude --bg refuses with the home folder message (not "untrusted")', async () => {
    const msg = 'Error: Workspace not trusted. The home directory is trusted one session at a time — start this from an interactive terminal there, or from a project directory.';
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: async () => ({ ok: false as const, error: msg }), home: me } });
    const r = await post(u, { cwd: path.join(me, 'new-proj') });
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: msg, code: 'home-folder' });
  });

  it('502 with code "untrusted" when claude --bg refuses the folder as not trusted', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], start: async () => ({ ok: false as const, error: 'Error: Workspace not trusted. Run claude here first.' }), home: me } });
    const r = await post(u, { cwd: path.join(me, 'new-proj') });
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: 'Error: Workspace not trusted. Run claude here first.', code: 'untrusted' });
  });
});

describe('search endpoint (spec 2026-11-25-app-batch)', () => {
  const ev = (id: string, ts: string, text: string, kind: 'user' | 'assistant' = 'assistant') =>
    kind === 'user' ? { kind, id, ts, text, origin: 'app' as const } : { kind, id, ts, text };
  const provider = () =>
    fakeProvider({
      listSessions: async () => ({
        connected: [
          { sessionId: 's1', name: 'billing', cwd: '/b', state: 'idle' as const, pendingAppMessageIds: [] },
          { sessionId: 's2', name: 'site', cwd: '/s', state: 'disconnected' as const, pendingAppMessageIds: [] },
        ],
        others: [],
      }),
      events: async (sid: string) =>
        sid === 's1'
          ? [ev('a', '2026-11-25T01:00:00.000Z', 'Corrigi a função de cobrança'), ev('b', '2026-11-25T02:00:00.000Z', 'nada aqui')]
          : [ev('c', '2026-11-25T03:00:00.000Z', 'A COBRANÇA do site', 'user'), { kind: 'actions' as const, id: 'd', ts: '2026-11-25T04:00:00.000Z', items: [] }],
    });

  it('finds the text in every conversation, ignoring case and accents, newest first', async () => {
    const u = await start(provider());
    const r = await req(u, `/api/search?q=${encodeURIComponent('cobranca')}`, { headers: auth });
    expect(r.status).toBe(200);
    const hits = JSON.parse(r.body).hits;
    expect(hits.map((h: { eventId: string }) => h.eventId)).toEqual(['c', 'a']);
    expect(hits[0]).toMatchObject({ sessionId: 's2', name: 'site', kind: 'user', snippet: 'A COBRANÇA do site' });
  });

  it('400 for a query too short or too long; 401 without the token', async () => {
    const u = await start(provider());
    expect((await req(u, '/api/search?q=a', { headers: auth })).status).toBe(400);
    expect((await req(u, `/api/search?q=${'x'.repeat(101)}`, { headers: auth })).status).toBe(400);
    expect((await req(u, '/api/search?q=abc')).status).toBe(401);
  });
});

describe('quick reply suggestions (spec 2026-11-27-suggested-quick-replies)', () => {
  it('suggests the messages repeated in the known transcripts, leaving out removed sessions', async () => {
    const cfg = path.join(home, 'claude');
    const dir = path.join(cfg, 'projects', 'p');
    fs.mkdirSync(dir, { recursive: true });
    const line = (text: string) =>
      JSON.stringify({ type: 'user', uuid: crypto.randomUUID(), timestamp: new Date().toISOString(), message: { role: 'user', content: text } });
    fs.writeFileSync(path.join(dir, 'a.jsonl'), ['go on', 'Go on!', 'go on'].map(line).join('\n') + '\n');
    fs.writeFileSync(path.join(dir, 'b.jsonl'), ['hidden', 'hidden', 'hidden'].map(line).join('\n') + '\n');
    await register({ sessionId: 's1', transcriptPath: path.join(dir, 'a.jsonl'), cwd: '/x', pid: null, configDir: cfg });
    await register({ sessionId: 's2', transcriptPath: path.join(dir, 'b.jsonl'), cwd: '/x', pid: null, configDir: cfg });
    await markRemoved('s2');
    const u = await start(fakeProvider());
    const r = await req(u, '/api/quick-replies/suggestions', { headers: auth });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ suggestions: [{ text: 'go on', count: 3 }] });
  });

  it('401 without the token; 403 from another origin', async () => {
    const u = await start(fakeProvider());
    expect((await req(u, '/api/quick-replies/suggestions')).status).toBe(401);
    expect((await req(u, '/api/quick-replies/suggestions', { headers: { ...auth, origin: 'http://evil.example' } })).status).toBe(403);
  });
});

// Spec 2026-12-01-queue-edit: edit, cancel, put back and resend a queued app message.
describe('queued message routes', () => {
  const ID = '0b8f4a52-6d0e-4c51-9a8e-1f2a3b4c5d6e';
  const ok = { ok: true as const, value: { id: ID, text: 'hello', createdAt: '2026-12-01T10:00:00.000Z' } };
  const gone = { ok: false as const, reason: 'gone' as const };
  const queueProvider = (over: Partial<Provider> = {}) =>
    fakeProvider({
      editQueued: vi.fn(async () => ok),
      cancelQueued: vi.fn(async () => ({ ok: true as const, value: undefined })),
      restoreQueued: vi.fn(async () => ({ ok: true as const, value: undefined })),
      resendQueued: vi.fn(async () => ok),
      ...over,
    });

  it('needs the token', async () => {
    const p = queueProvider();
    const u = await start(p);
    for (const [method, a] of [['POST', '/edit'], ['POST', '/cancel'], ['POST', '/restore'], ['PUT', '']]) {
      expect((await req(u, `/api/sessions/s1/messages/${ID}${a}`, { method, headers: { 'content-type': 'application/json' }, body: '{"text":"x"}' })).status).toBe(401);
    }
    expect(p.editQueued).not.toHaveBeenCalled();
    expect(p.resendQueued).not.toHaveBeenCalled();
  });
  it('edit returns the text; cancel and restore answer ok', async () => {
    const p = queueProvider();
    const u = await start(p);
    const e = await req(u, `/api/sessions/s1/messages/${ID}/edit`, { method: 'POST', headers: auth });
    expect(e.status).toBe(200);
    expect(JSON.parse(e.body)).toEqual({ id: ID, text: 'hello', createdAt: ok.value.createdAt });
    expect(p.editQueued).toHaveBeenCalledWith('s1', ID);
    expect((await req(u, `/api/sessions/s1/messages/${ID}/cancel`, { method: 'POST', headers: auth })).status).toBe(200);
    expect(p.cancelQueued).toHaveBeenCalledWith('s1', ID);
    expect((await req(u, `/api/sessions/s1/messages/${ID}/restore`, { method: 'POST', headers: auth })).status).toBe(200);
    expect(p.restoreQueued).toHaveBeenCalledWith('s1', ID);
  });
  it('a message the waiter took first answers 409 already-delivered; one no longer in edit 409 not-editing', async () => {
    const u = await start(queueProvider({ editQueued: async () => gone, cancelQueued: async () => gone, restoreQueued: async () => gone, resendQueued: async () => gone }));
    for (const a of ['edit', 'cancel']) {
      const r = await req(u, `/api/sessions/s1/messages/${ID}/${a}`, { method: 'POST', headers: auth });
      expect(r.status).toBe(409);
      expect(JSON.parse(r.body).code).toBe('already-delivered');
    }
    const r = await req(u, `/api/sessions/s1/messages/${ID}/restore`, { method: 'POST', headers: auth });
    expect(JSON.parse(r.body).code).toBe('not-editing');
    const s = await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'new' }) });
    expect(s.status).toBe(409);
    expect(JSON.parse(s.body).code).toBe('not-editing');
  });
  it('PUT sends the edited text with the message limits', async () => {
    const p = queueProvider();
    const u = await start(p);
    const r = await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'new text' }) });
    expect(r.status).toBe(202);
    expect(JSON.parse(r.body)).toEqual({ id: ID });
    expect(p.resendQueued).toHaveBeenCalledWith('s1', ID, 'new text');
    for (const body of [{ text: '  ' }, { text: 5 }, {}, { text: 'x'.repeat(32_001) }]) {
      expect((await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: json, body: JSON.stringify(body) })).status).toBe(400);
    }
    expect((await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'x'.repeat(200_000) }) })).status).toBe(413);
    expect((await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: auth, body: '{"text":"x"}' })).status).toBe(415);
  });
  it('PUT to a disconnected session answers 409 session-disconnected', async () => {
    const u = await start(queueProvider({ resendQueued: async (sid) => { throw new SessionDisconnectedError(sid); } }));
    const r = await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'x' }) });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('session-disconnected');
  });
  it('rejects ids that are not uuids, bad session ids and other methods', async () => {
    const p = queueProvider();
    const u = await start(p);
    for (const bad of ['..', '%2e%2e', 'abc', `${ID}%2F..`, '%E0%A4%A']) {
      expect((await req(u, `/api/sessions/s1/messages/${bad}/edit`, { method: 'POST', headers: auth })).status).toBe(404);
    }
    expect((await req(u, `/api/sessions/..%2Fx/messages/${ID}/edit`, { method: 'POST', headers: auth })).status).toBe(404);
    expect((await req(u, `/api/sessions/s1/messages/${ID}/edit`, { method: 'GET', headers: auth })).status).toBe(404);
    expect((await req(u, `/api/sessions/s1/messages/${ID}/other`, { method: 'POST', headers: auth })).status).toBe(404);
    expect(p.editQueued).not.toHaveBeenCalled();
  });

  // Spec 2026-12-02-send-now.
  describe('send now', () => {
    const nowProvider = (over: Partial<Provider> = {}) =>
      queueProvider({ sendQueuedNow: vi.fn(async () => ({ ok: true as const, value: undefined })), ...over });
    it('POST …/now marks a queued message; needs the token and a uuid', async () => {
      const p = nowProvider();
      const u = await start(p);
      expect((await req(u, `/api/sessions/s1/messages/${ID}/now`, { method: 'POST' })).status).toBe(401);
      expect((await req(u, `/api/sessions/s1/messages/abc/now`, { method: 'POST', headers: auth })).status).toBe(404);
      expect((await req(u, `/api/sessions/..%2Fx/messages/${ID}/now`, { method: 'POST', headers: auth })).status).toBe(404);
      expect((await req(u, `/api/sessions/s1/messages/${ID}/now`, { method: 'GET', headers: auth })).status).toBe(404);
      expect(p.sendQueuedNow).not.toHaveBeenCalled();
      const r = await req(u, `/api/sessions/s1/messages/${ID}/now`, { method: 'POST', headers: auth });
      expect(r.status).toBe(200);
      expect(p.sendQueuedNow).toHaveBeenCalledWith('s1', ID);
    });
    it('409 already-delivered when the waiter took it, 409 editing when it is in edit', async () => {
      let reason: 'gone' | 'editing' = 'gone';
      const u = await start(nowProvider({ sendQueuedNow: async () => ({ ok: false as const, reason }) }));
      const r1 = await req(u, `/api/sessions/s1/messages/${ID}/now`, { method: 'POST', headers: auth });
      expect(r1.status).toBe(409);
      expect(JSON.parse(r1.body).code).toBe('already-delivered');
      reason = 'editing';
      const r2 = await req(u, `/api/sessions/s1/messages/${ID}/now`, { method: 'POST', headers: auth });
      expect(r2.status).toBe(409);
      expect(JSON.parse(r2.body).code).toBe('editing');
    });
    it('a new message with now: true, and a resend with now: true, pass it on; anything else is a normal send', async () => {
      const p = nowProvider();
      const u = await start(p);
      expect((await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: 'hi', now: true }) })).status).toBe(202);
      expect(p.send).toHaveBeenLastCalledWith('s1', 'hi', { now: true });
      expect((await req(u, '/api/sessions/s1/messages', { method: 'POST', headers: json, body: JSON.stringify({ text: 'hi', now: 'yes' }) })).status).toBe(202);
      expect(p.send).toHaveBeenLastCalledWith('s1', 'hi');
      expect((await req(u, `/api/sessions/s1/messages/${ID}`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'new', now: true }) })).status).toBe(202);
      expect(p.resendQueued).toHaveBeenLastCalledWith('s1', ID, 'new', { now: true });
    });
  });
});

describe('file explorer: GET /api/sessions/:sid/files/list (2026-12-04)', () => {
  let root: string;
  let cwd: string;
  let outside: string;
  beforeEach(async () => {
    root = fs.realpathSync.native(tmpDir('acc-explorer-'));
    cwd = path.join(root, 'proj');
    outside = path.join(root, 'outside');
    fs.mkdirSync(path.join(cwd, 'src', 'deep'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'Docs'));
    fs.mkdirSync(path.join(cwd, 'node_modules', 'pkg'), { recursive: true });
    fs.mkdirSync(path.join(cwd, '.git'));
    fs.mkdirSync(path.join(cwd, '.github'));
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(cwd, 'README.md'), '# Hi');
    fs.writeFileSync(path.join(cwd, 'b.ts'), 'x');
    fs.writeFileSync(path.join(cwd, 'Makefile'), 'all:');
    fs.writeFileSync(path.join(cwd, '.env'), 'TOKEN=1');
    fs.writeFileSync(path.join(cwd, '.hidden.md'), 'h');
    fs.writeFileSync(path.join(cwd, 'server.key'), 'k');
    fs.writeFileSync(path.join(cwd, 'id_ed25519'), 'k');
    fs.writeFileSync(path.join(cwd, 'aws-credentials.json'), '{}');
    fs.writeFileSync(path.join(cwd, 'src', 'main.ts'), 'x');
    fs.writeFileSync(path.join(outside, 'secret.md'), '# Secret');
    fs.mkdirSync(path.join(outside, 'dir'));
    // Links: one inside (listed), two that leave the folder and one to a secret (left out), one to node_modules.
    fs.symlinkSync(path.join(cwd, 'src'), path.join(cwd, 'src-link'));
    fs.symlinkSync(path.join(outside, 'secret.md'), path.join(cwd, 'out.md'));
    fs.symlinkSync(path.join(outside, 'dir'), path.join(cwd, 'out-dir'));
    fs.symlinkSync(path.join(cwd, '.env'), path.join(cwd, 'notes.md'));
    fs.symlinkSync(path.join(cwd, 'node_modules'), path.join(cwd, 'vendor'));
    await register({ sessionId: 's1', transcriptPath: path.join(root, 's1.jsonl'), cwd, pid: 42 });
  });
  const list = (u: URL, p: string | null, headers: Record<string, string> = auth, sid = 's1') =>
    req(u, `/api/sessions/${sid}/files/list${p === null ? '' : `?path=${encodeURIComponent(p)}`}`, { headers });

  it('200: the session folder, folders first, by name; hidden, secret names, node_modules and .git left out', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    const r = await list(u, null);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({
      path: '',
      entries: [
        { name: 'Docs', path: 'Docs', dir: true },
        { name: 'src', path: 'src', dir: true },
        { name: 'src-link', path: 'src-link', dir: true },
        { name: 'b.ts', path: 'b.ts', dir: false },
        { name: 'Makefile', path: 'Makefile', dir: false },
        { name: 'README.md', path: 'README.md', dir: false },
      ],
      truncated: false,
    });
    expect(r.body).not.toContain(root);
  });

  it('lists a subfolder by its relative path; the entries carry paths relative to the session folder', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    const r = JSON.parse((await list(u, 'src')).body);
    expect(r).toEqual({ path: 'src', entries: [{ name: 'deep', path: 'src/deep', dir: true }, { name: 'main.ts', path: 'src/main.ts', dir: false }], truncated: false });
    // A link to a folder inside is listed like the folder.
    expect(JSON.parse((await list(u, 'src-link')).body).entries.map((e: { name: string }) => e.name)).toEqual(['deep', 'main.ts']);
  });

  it('401 without the token (also with ?token=), 403 for a foreign Origin, 404 for an unknown session', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    expect((await list(u, null, {})).status).toBe(401);
    expect((await req(u, `/api/sessions/s1/files/list?token=${TOKEN}`)).status).toBe(401);
    expect((await list(u, null, { ...auth, origin: 'http://evil.com' })).status).toBe(403);
    expect((await list(u, null, auth, 'nope')).status).toBe(404);
  });

  it('403 for a path out of the session folder (.., absolute) and for links that leave it; no path in the error', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    for (const p of ['..', '../outside', 'src/../../outside', outside, cwd, 'out-dir']) {
      const r = await list(u, p);
      expect(r.status, p).toBe(403);
      expect(r.body, p).not.toContain(root);
    }
    // A missing path beyond a link that leaves is refused the same way (never probed).
    expect((await list(u, 'out-dir/nope')).status).toBe(403);
    expect((await list(u, 'nope')).status).toBe(404);
    expect((await list(u, 'README.md')).status).toBe(404);
  });

  it('403 for hidden folders, node_modules and .git asked directly, and for a link into node_modules', async () => {
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    for (const p of ['.git', '.github', 'node_modules', 'node_modules/pkg', 'vendor', 'vendor/pkg', 'src/../.git']) {
      expect((await list(u, p)).status, p).toBe(403);
    }
  });

  it('cuts a big folder and says so', async () => {
    const big = path.join(cwd, 'big');
    fs.mkdirSync(big);
    for (let i = 0; i < 501; i++) fs.writeFileSync(path.join(big, `f${String(i).padStart(3, '0')}.txt`), '');
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    const r = JSON.parse((await list(u, 'big')).body);
    expect(r.truncated).toBe(true);
    expect(r.entries).toHaveLength(500);
    expect(r.entries[0].name).toBe('f000.txt');
  });

  it('a session in the home folder lists none of the home dot folders', async () => {
    fs.mkdirSync(path.join(root, '.ssh'));
    await register({ sessionId: 's2', transcriptPath: path.join(root, 's2.jsonl'), cwd: root, pid: 43 });
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], home: root } });
    const r = JSON.parse((await list(u, null, auth, 's2')).body);
    expect(r.entries.map((e: { name: string }) => e.name)).toEqual(['outside', 'proj']);
    expect((await list(u, '.ssh', auth, 's2')).status).toBe(403);
  });
});

describe('failure logs mask the secrets (0.9.0 test "Hub dividido em módulos")', () => {
  // Fake values only: another hub's token in an app link, a connection key in its two known shapes. A bare hash,
  // an address and an id are not secrets and stay as they are (decision of 2026-12-05).
  const OTHER_TOKEN = 'f0'.repeat(32);
  const KEY = 'k3y-' + 'b'.repeat(40);
  const HASH = 'deadbeef'.repeat(8);
  const failure = (head: string) =>
    `${head} ${TOKEN} http://127.0.0.1:7777/#token=${OTHER_TOKEN} AI Chat Center key: ${KEY} [AI Chat Center message id=m1 key=${KEY}] commit ${HASH} GET http://localhost:4000/graphql session 5e1b5e9b`;
  const masked = (head: string) =>
    `${head} [redacted] http://127.0.0.1:7777/#token=•••• AI Chat Center key: [redacted] [AI Chat Center message id=m1 key=[redacted]] commit ${HASH} GET http://localhost:4000/graphql session 5e1b5e9b`;
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'waiting', ...over });
  const newSession = (u: URL) => req(u, '/api/sessions', { method: 'POST', headers: json, body: JSON.stringify({ cwd: '/proj/a' }) });

  it('new session: the output of claude --bg is logged with the token and keys masked, the rest untouched', async () => {
    await register({ sessionId: 's9', transcriptPath: '/t9.jsonl', cwd: '/proj/a', pid: 49 });
    const logs: string[] = [];
    const u = await start(fakeProvider(), { log: (m) => logs.push(m), bg: { listLive: async () => [], start: async () => ({ ok: false as const, error: failure('boom') }), folderExists: async () => true } });
    expect((await newSession(u)).status).toBe(502);
    expect(logs.find((l) => l.startsWith('new session in '))).toBe(`new session in /proj/a failed: ${masked('boom')}`);
  });

  it('Resume: a failure of claude --bg is logged masked', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/proj/x', pid: 42 });
    await markDisconnected('s1', 'exited');
    const logs: string[] = [];
    const u = await start(fakeProvider(), { log: (m) => logs.push(m), bg: { folderExists: async () => true, listLive: async () => [], resume: async () => ({ ok: false as const, error: failure('nope') }) } });
    expect((await req(u, '/api/sessions/s1/resume', { method: 'POST', headers: auth })).status).toBe(202);
    await vi.waitFor(() => expect(logs.some((l) => l.startsWith('resume of s1'))).toBe(true));
    expect(logs.find((l) => l.startsWith('resume of s1'))).toBe(`resume of s1 failed: ${masked('nope')}`);
  });

  it('open terminal: a failure is logged masked', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/proj/x', pid: 42 });
    const logs: string[] = [];
    const openTerminal = async () => ({ ok: false as const, code: 'spawn-failed' as const, error: failure('no terminal') });
    const u = await start(fakeProvider(), { log: (m) => logs.push(m), bg: { listLive: async () => [bgLive()], openTerminal } });
    await req(u, '/api/sessions/s1/open-terminal', { method: 'POST', headers: auth });
    expect(logs.find((l) => l.startsWith('open terminal for s1'))).toBe(`open terminal for s1 failed: ${masked('no terminal')}`);
  });

  it('a line with no secret is logged as it is', async () => {
    await register({ sessionId: 's9', transcriptPath: '/t9.jsonl', cwd: '/proj/a', pid: 49 });
    const logs: string[] = [];
    const plain = `Workspace not trusted: /home/u/proj ${HASH} http://localhost:4000/graphql`;
    const u = await start(fakeProvider(), { log: (m) => logs.push(m), bg: { listLive: async () => [], start: async () => ({ ok: false as const, error: plain }), folderExists: async () => true } });
    await newSession(u);
    expect(logs.find((l) => l.startsWith('new session in '))).toBe(`new session in /proj/a failed: ${plain}`);
  });
});

describe('plugin update endpoint (Update button, backlog idea 29)', () => {
  const post = (u: URL, sid = 's1', headers: Record<string, string> = auth) => req(u, `/api/sessions/${sid}/plugin-update`, { method: 'POST', headers });
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });
  const CFG = '/home/u/.claude';
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, configDir: CFG, version: '0.0.1' });
  });

  it('runs the update with the session config dir, then types /reload-plugins into idle background sessions on an older plugin', async () => {
    // s2: a terminal window (manual); s3: already current; s4: another config dir; s5: a busy background session.
    await register({ sessionId: 's2', transcriptPath: '/t2.jsonl', cwd: '/x', pid: 43, configDir: CFG, version: '0.0.1' });
    await register({ sessionId: 's3', transcriptPath: '/t3.jsonl', cwd: '/x', pid: 44, configDir: CFG, version: '99.0.0' });
    await register({ sessionId: 's4', transcriptPath: '/t4.jsonl', cwd: '/x', pid: 45, configDir: '/other', version: '0.0.1' });
    await register({ sessionId: 's5', transcriptPath: '/t5.jsonl', cwd: '/x', pid: 46, configDir: CFG, version: '0.0.1' });
    await setBusy('s5');
    const updatePlugin = vi.fn(async () => ({ outcome: 'updated' as const, from: '0.0.1', to: '99.0.0' }));
    const type = vi.fn(async () => {});
    const live = [
      bgLive(),
      bgLive({ sessionId: 's2', kind: 'interactive', bgId: undefined, pid: 43 }),
      bgLive({ sessionId: 's3', bgId: '00000003' }),
      bgLive({ sessionId: 's4', bgId: '00000004' }),
      bgLive({ sessionId: 's5', bgId: '00000005', status: 'busy' }),
    ];
    const u = await start(fakeProvider(), { bg: { listLive: async () => live, type, updatePlugin, platform: 'linux' } });
    const r = await post(u);
    expect(r.status).toBe(200);
    expect(updatePlugin).toHaveBeenCalledWith(CFG);
    const body = JSON.parse(r.body);
    expect(body).toMatchObject({ outcome: 'updated', from: '0.0.1', to: '99.0.0', reloaded: ['s1'] });
    expect([...body.manual].sort()).toEqual(['s2', 's5']);
    expect(type).toHaveBeenCalledTimes(1);
    expect(type).toHaveBeenCalledWith('5e1b5e9b', '/reload-plugins');
  });

  it('up to date or installed from a folder: sessions older than the hub are still reloaded', async () => {
    const type = vi.fn(async () => {});
    let result: { outcome: 'up-to-date'; version: string } | { outcome: 'folder' } = { outcome: 'up-to-date', version: VERSION };
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, updatePlugin: async () => result, platform: 'linux' } });
    expect(JSON.parse((await post(u)).body)).toEqual({ outcome: 'up-to-date', version: VERSION, reloaded: ['s1'], manual: [] });
    result = { outcome: 'folder' };
    expect(JSON.parse((await post(u)).body)).toEqual({ outcome: 'folder', reloaded: ['s1'], manual: [] });
    // A session on the hub's version is left alone.
    await updateRegistration('s1', { version: VERSION });
    expect(JSON.parse((await post(u)).body)).toEqual({ outcome: 'folder', reloaded: [], manual: [] });
    expect(type).toHaveBeenCalledTimes(2);
  });

  it('a failure shows the start of the message with the token and home folder masked; sessions still reload', async () => {
    const homeDir = os.homedir();
    const updatePlugin = async () => ({ outcome: 'failed' as const, error: `Failed to refresh marketplace: clone into ${homeDir}/.claude/plugins/x failed #token=${TOKEN}` });
    const logs: string[] = [];
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type: async () => {}, updatePlugin, platform: 'linux' }, log: (m) => logs.push(m) });
    const body = JSON.parse((await post(u)).body);
    expect(body.outcome).toBe('failed');
    expect(body.error).toContain('clone into ~/.claude/plugins/x failed');
    expect(body.error).not.toContain(TOKEN);
    expect(body.reloaded).toEqual(['s1']);
    expect(logs.join('\n')).toContain('plugin update failed');
    expect(logs.join('\n')).not.toContain(TOKEN);
  });

  it('one update at a time (409 update-running); a session the hub could not type into is left for the terminal', async () => {
    let release!: () => void;
    const updatePlugin = vi.fn(() => new Promise<{ outcome: 'folder' }>((r) => (release = () => r({ outcome: 'folder' }))));
    const type = vi.fn(async () => {
      throw new Error('the session prompt did not show');
    });
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, updatePlugin, platform: 'linux' } });
    const first = post(u);
    await vi.waitFor(() => expect(updatePlugin).toHaveBeenCalledTimes(1));
    const second = await post(u);
    expect(second.status).toBe(409);
    expect(JSON.parse(second.body).code).toBe('update-running');
    release();
    expect(JSON.parse((await first).body)).toMatchObject({ reloaded: [], manual: ['s1'] });
    expect(updatePlugin).toHaveBeenCalledTimes(1);
  });

  it('on Windows nothing is typed: every older session is manual', async () => {
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], type, updatePlugin: async () => ({ outcome: 'folder' as const }), platform: 'win32' } });
    expect(JSON.parse((await post(u)).body)).toMatchObject({ reloaded: [], manual: ['s1'] });
    expect(type).not.toHaveBeenCalled();
  });

  it('POST only, with the token; 404 for an unknown or removed session', async () => {
    const updatePlugin = vi.fn(async () => ({ outcome: 'folder' as const }));
    const u = await start(fakeProvider(), { bg: { listLive: async () => [], updatePlugin, platform: 'linux' } });
    expect((await post(u, 's1', {})).status).toBe(401);
    expect((await req(u, '/api/sessions/s1/plugin-update', { headers: auth })).status).toBe(404);
    expect((await post(u, 'nope')).status).toBe(404);
    await markRemoved('s1');
    expect((await post(u)).status).toBe(404);
    expect(updatePlugin).not.toHaveBeenCalled();
  });
});

describe('new version notice: GET /api/sessions and POST /api/plugin-update (spec 2026-12-10-new-version-notice)', () => {
  const FOLDER = { kind: 'folder' as const, root: '/home/u/src/ai-chat-center/plugin' };
  const MARKET = { kind: 'marketplace' as const, configDir: '/home/u/.claude', repo: 'marcelod/ai-chat-center', pluginPath: 'plugin' };
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });
  /** HubUpdates with everything injected; `fire` sends a change as the checker does. */
  function fakeUpdates(over: Partial<NonNullable<HubOptions['updates']>> = {}) {
    const listeners = new Set<() => void>();
    const base = {
      newVersion: vi.fn((): { version: string; kind: 'marketplace' | 'folder' } | undefined => undefined),
      current: vi.fn(() => VERSION),
      install: vi.fn((): import('../../src/shared/updateCheck.js').PluginInstall | null => FOLDER),
      refresh: vi.fn(),
      onChange: (fn: () => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      updateFolder: vi.fn(async (): Promise<import('../../src/shared/updateCheck.js').FolderUpdateResult> => ({ outcome: 'updated', from: '0.0.1', to: '99.0.0' })),
      swapHub: vi.fn(),
    };
    const u = { ...base, ...over } as typeof base;
    return { u, fire: () => listeners.forEach((f) => f()) };
  }
  const post = (u: URL, headers: Record<string, string> = auth) => req(u, '/api/plugin-update', { method: 'POST', headers });

  it('the list carries newVersion while the check finds one; a change is sent on the stream', async () => {
    const { u: updates, fire } = fakeUpdates();
    const u = await start(fakeProvider(), { updates });
    expect(JSON.parse((await req(u, '/api/sessions', { headers: auth })).body).newVersion).toBeUndefined();
    updates.newVersion.mockReturnValue({ version: '99.0.0', kind: 'folder' });
    expect(JSON.parse((await req(u, '/api/sessions', { headers: auth })).body).newVersion).toEqual({ version: '99.0.0', kind: 'folder' });
    const s = await openStream(u, `/api/stream?token=${TOKEN}`);
    fire();
    expect(await s.next(/event: sessions/)).toContain('"type":"sessions"');
    s.req.destroy();
  });

  it('token and Origin required; no body taken; 409 no-install without an install', async () => {
    const { u: updates } = fakeUpdates();
    const u = await start(fakeProvider(), { updates, bg: { listLive: async () => [], platform: 'linux' } });
    expect((await post(u, {})).status).toBe(401);
    expect((await post(u, { ...auth, origin: 'http://evil.example' })).status).toBe(403);
    expect((await req(u, '/api/plugin-update', { headers: auth })).status).toBe(404);
    expect(updates.updateFolder).not.toHaveBeenCalled();
    updates.install.mockReturnValue(null);
    const r = await post(u);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.body).code).toBe('no-install');
    await hub!.close();
    hub = undefined;
    const bare = await start(fakeProvider());
    expect(JSON.parse((await post(bare)).body).code).toBe('no-install');
  });

  it('folder: fast-forward, reload the older sessions, refresh the notice, then the hub swap after the answer', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, version: '0.0.1' });
    const { u: updates } = fakeUpdates();
    const type = vi.fn(async () => {});
    const u = await start(fakeProvider(), { updates, bg: { listLive: async () => [bgLive()], type, platform: 'linux' } });
    const r = await post(u);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ outcome: 'updated', from: '0.0.1', to: '99.0.0', reloaded: ['s1'], manual: [], hubSwap: true });
    expect(updates.updateFolder).toHaveBeenCalledWith(FOLDER, expect.any(Function));
    expect(type).toHaveBeenCalledWith('5e1b5e9b', '/reload-plugins');
    expect(updates.refresh).toHaveBeenCalled();
    await vi.waitFor(() => expect(updates.swapHub).toHaveBeenCalledWith(FOLDER));
  });

  it('folder: every blocked reason is answered with its code only; up-to-date answers the current version; no swap', async () => {
    const { u: updates } = fakeUpdates();
    const u = await start(fakeProvider(), { updates, bg: { listLive: async () => [], platform: 'linux' } });
    for (const reason of FOLDER_BLOCKS) {
      updates.updateFolder.mockResolvedValueOnce({ outcome: 'blocked', reason });
      expect(JSON.parse((await post(u)).body)).toEqual({ outcome: 'blocked', reason, reloaded: [], manual: [] });
    }
    updates.updateFolder.mockResolvedValueOnce({ outcome: 'blocked', reason: 'up-to-date' });
    expect(JSON.parse((await post(u)).body)).toEqual({ outcome: 'up-to-date', version: VERSION, reloaded: [], manual: [] });
    expect(updates.swapHub).not.toHaveBeenCalled();
  });

  it('no path, URL or git output in any answer: extra fields, a bad reason and a throw carrying them', async () => {
    const homeDir = os.homedir();
    const secretUrl = 'https://user:ghp_token123@github.com/marcelod/ai-chat-center.git';
    const logs: string[] = [];
    const { u: updates } = fakeUpdates();
    const u = await start(fakeProvider(), { updates, log: (m) => logs.push(m), bg: { listLive: async () => [], platform: 'linux' } });
    const answers: string[] = [];
    const bad = [
      { outcome: 'updated', from: `${homeDir}/x`, to: secretUrl, stderr: `fatal: ${secretUrl}`, root: FOLDER.root },
      { outcome: 'blocked', reason: `fetch-failed: ${secretUrl}`, path: homeDir },
      { outcome: 'blocked', reason: 'dirty', stderr: `M ${homeDir}/plugin/x`, url: secretUrl },
      { weird: secretUrl },
    ];
    for (const b of bad) {
      updates.updateFolder.mockResolvedValueOnce(b as never);
      answers.push((await post(u)).body);
    }
    updates.updateFolder.mockRejectedValueOnce(new Error(`git fetch ${secretUrl} failed in ${homeDir}/src`));
    answers.push((await post(u)).body);
    for (const a of answers) {
      expect(a).not.toContain(homeDir);
      expect(a).not.toContain('ghp_token123');
      expect(a).not.toContain('github.com');
      expect(a).not.toContain('fatal');
    }
    expect(JSON.parse(answers[0])).toEqual({ outcome: 'updated', reloaded: [], manual: [], hubSwap: true });
    expect(JSON.parse(answers[2])).toEqual({ outcome: 'blocked', reason: 'dirty', reloaded: [], manual: [] });
    expect(JSON.parse(answers[4]).outcome).toBe('failed');
    const logged = logs.join('\n');
    expect(logged).toContain('plugin folder update failed: git fetch https://github.com/marcelod/ai-chat-center.git failed in ~/src');
    expect(logged).not.toContain('ghp_token123');
  });

  it("folder: git's error line (the note) goes to the hub log only: home as ~, no URL user info, no app token", async () => {
    const homeDir = os.homedir();
    const logs: string[] = [];
    const { u: updates } = fakeUpdates({
      updateFolder: vi.fn(async (_i: unknown, note?: (line: string) => void) => {
        note?.(`folder update: merge-refused (git merge (exit 1): error: https://me:ghp_tok3n@github.com/o/r.git in ${homeDir}/src/acc/plugin/new.txt ${TOKEN})`);
        return { outcome: 'blocked' as const, reason: 'refused' as const };
      }),
    });
    const u = await start(fakeProvider(), { updates, log: (m) => logs.push(m), bg: { listLive: async () => [], platform: 'linux' } });
    const r = await post(u);
    expect(JSON.parse(r.body)).toEqual({ outcome: 'blocked', reason: 'refused', reloaded: [], manual: [] });
    expect(r.body).not.toContain('merge-refused');
    const line = logs.find((l) => l.startsWith('folder update: merge-refused'));
    expect(line).toContain('error: https://github.com/o/r.git in ~/src/acc/plugin/new.txt');
    const logged = logs.join('\n');
    expect(logged).not.toContain('ghp_tok3n');
    expect(logged).not.toContain(homeDir);
    expect(logged).not.toContain(TOKEN);
  });

  it('marketplace: claude plugin update in the install config dir (undefined for the default one), no swap', async () => {
    const homeDir = path.join(home, 'h');
    const updatePlugin = vi.fn(async () => ({ outcome: 'updated' as const, from: '0.0.1', to: '99.0.0' }));
    const { u: updates } = fakeUpdates({ install: vi.fn(() => ({ ...MARKET, configDir: path.join(homeDir, '.claude') })) });
    const u = await start(fakeProvider(), { updates, bg: { listLive: async () => [], updatePlugin, home: homeDir, platform: 'linux' } });
    expect(JSON.parse((await post(u)).body)).toEqual({ outcome: 'updated', from: '0.0.1', to: '99.0.0', reloaded: [], manual: [] });
    expect(updatePlugin).toHaveBeenCalledWith(undefined);
    updates.install.mockReturnValue({ ...MARKET, configDir: '/work/.claude' });
    await post(u);
    expect(updatePlugin).toHaveBeenLastCalledWith('/work/.claude');
    expect(updates.updateFolder).not.toHaveBeenCalled();
    expect(updates.swapHub).not.toHaveBeenCalled();
    expect(updates.refresh).toHaveBeenCalledTimes(2);
  });

  it('one update at a time, shared with the per-session button (409 update-running)', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, version: '0.0.1' });
    let release!: () => void;
    const { u: updates } = fakeUpdates({
      updateFolder: vi.fn(() => new Promise<import('../../src/shared/updateCheck.js').FolderUpdateResult>((r) => (release = () => r({ outcome: 'blocked', reason: 'dirty' })))),
    });
    const u = await start(fakeProvider(), { updates, bg: { listLive: async () => [], updatePlugin: async () => ({ outcome: 'folder' as const }), platform: 'linux' } });
    const first = post(u);
    await vi.waitFor(() => expect(updates.updateFolder).toHaveBeenCalledTimes(1));
    const second = await post(u);
    expect(second.status).toBe(409);
    expect(JSON.parse(second.body).code).toBe('update-running');
    const perSession = await req(u, '/api/sessions/s1/plugin-update', { method: 'POST', headers: auth });
    expect(perSession.status).toBe(409);
    release();
    expect(JSON.parse((await first).body).reason).toBe('dirty');
  });

  it('the per-session button on a folder install fast-forwards the hub plugin folder', async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/x', pid: 42, version: '0.0.1' });
    const { u: updates } = fakeUpdates();
    const u = await start(fakeProvider(), { updates, bg: { listLive: async () => [], updatePlugin: async () => ({ outcome: 'folder' as const }), platform: 'linux' } });
    const r = await req(u, '/api/sessions/s1/plugin-update', { method: 'POST', headers: auth });
    expect(JSON.parse(r.body)).toEqual({ outcome: 'updated', from: '0.0.1', to: '99.0.0', reloaded: [], manual: ['s1'], hubSwap: true });
    await vi.waitFor(() => expect(updates.swapHub).toHaveBeenCalledWith(FOLDER));
    // The hub not on a plugin folder (a marketplace install): the per-session answer stays `folder`.
    updates.install.mockReturnValue(MARKET);
    const again = await req(u, '/api/sessions/s1/plugin-update', { method: 'POST', headers: auth });
    expect(JSON.parse(again.body).outcome).toBe('folder');
    expect(updates.updateFolder).toHaveBeenCalledTimes(1);
  });
});

// Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): every route that runs claude answers the same
// claude-missing (503) the app explains when its full path is nowhere, and nothing runs.
describe('claude nowhere: claude-missing (503) from every route that runs it', () => {
  const missing = (r: { status: number; body: string }) => {
    expect(r.status).toBe(503);
    expect(JSON.parse(r.body).code).toBe('claude-missing');
  };
  const bgLive = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });
  beforeEach(async () => {
    await register({ sessionId: 's1', transcriptPath: '/t.jsonl', cwd: '/proj/a', pid: 42 });
  });

  it('new session: checked before starting; a start that says so, and a folder gone meanwhile, too', async () => {
    const startFn = vi.fn(async () => ({ ok: true as const, bgId: 'abcd1234' }));
    let u = await start(fakeProvider(), { bg: { claude: () => null, listLive: async () => [], start: startFn, folderExists: async () => true } });
    const post = (body: unknown) => req(u, '/api/sessions', { method: 'POST', headers: json, body: JSON.stringify(body) });
    missing(await post({ cwd: '/proj/a' }));
    expect(startFn).not.toHaveBeenCalled();
    await hub?.close();
    let result: { ok: false; error: string; code: 'claude-missing' | 'folder-missing' } = { ok: false, error: 'claude not found on the PATH', code: 'claude-missing' };
    u = await start(fakeProvider(), { bg: { listLive: async () => [], start: async () => result, folderExists: async () => true } });
    missing(await post({ cwd: '/proj/a' }));
    result = { ok: false, error: 'the folder does not exist', code: 'folder-missing' };
    const r = await post({ cwd: '/proj/a' });
    expect(r.status).toBe(400);
    expect(JSON.parse(r.body).code).toBe('folder-missing');
  });

  it('stop, respawn, rm and the stopped list: checked first; a run that says so, too', async () => {
    const manage = vi.fn(async () => ({ ok: true as const }));
    const listStopped = vi.fn(async () => []);
    let u = await start(fakeProvider(), { bg: { claude: () => null, listLive: async () => [bgLive()], manage, listStopped } });
    for (const action of ['stop', 'respawn', 'rm']) missing(await req(u, `/api/sessions/s1/${action}`, { method: 'POST', headers: auth }));
    missing(await req(u, '/api/background/stopped', { headers: auth }));
    missing(await req(u, '/api/background/abcdef01/rm', { method: 'POST', headers: auth }));
    missing(await req(u, '/api/background/abcdef01/respawn', { method: 'POST', headers: auth }));
    expect(manage).not.toHaveBeenCalled();
    expect(listStopped).not.toHaveBeenCalled();
    await hub?.close();
    u = await start(fakeProvider(), { bg: { listLive: async () => [bgLive()], manage: async () => ({ ok: false as const, error: 'claude not found on the PATH', code: 'claude-missing' as const }) } });
    missing(await req(u, '/api/sessions/s1/stop', { method: 'POST', headers: auth }));
  });

  it('open in terminal, a typed command, the session screen and the plugin update', async () => {
    const u = await start(fakeProvider(), {
      bg: {
        listLive: async () => [bgLive()],
        openTerminal: async () => ({ ok: false as const, code: 'claude-missing' as const, error: 'claude not found on the PATH' }),
        type: async () => {
          throw new ClaudeMissingError('script');
        },
        screen: async () => {
          throw new ClaudeMissingError();
        },
        updatePlugin: async () => {
          throw new ClaudeMissingError();
        },
        platform: 'linux',
      },
    });
    missing(await req(u, '/api/sessions/s1/open-terminal', { method: 'POST', headers: auth }));
    missing(await req(u, '/api/sessions/s1/command', { method: 'POST', headers: json, body: JSON.stringify({ text: '/compact' }) }));
    missing(await req(u, '/api/sessions/s1/screen', { headers: auth }));
    missing(await req(u, '/api/sessions/s1/plugin-update', { method: 'POST', headers: auth }));
  });
});
