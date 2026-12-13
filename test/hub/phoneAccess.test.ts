import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { createHub } from '../../src/hub/server.js';
import type { Provider } from '../../src/hub/provider.js';
import type { LanAddress, PhoneNetwork } from '../../src/core/lan.js';
import type { Gateway } from '../../src/core/gateway.js';
import { GATEWAY_RECHECK_MS, MAX_FAILS } from '../../src/hub/phone/access.js';
import { IDLE_LIMIT_MS, MAX_DEVICES } from '../../src/hub/phone/devices.js';
import { phoneAllowed } from '../../src/hub/phone/allowList.js';
import { tmpDir } from '../helpers/tmp.js';

const TOKEN = 'b'.repeat(64);
let home: string;
let prevHome: string | undefined;
let hub: Awaited<ReturnType<typeof createHub>> | undefined;

type Res = { status: number; headers: http.IncomingHttpHeaders; body: string; raw: Buffer };

function provider(): Provider {
  return {
    listSessions: async () => ({ connected: [{ sessionId: 's1', name: 'n', cwd: '/x', state: 'idle', pendingAppMessageIds: [] }], others: [] }),
    events: async () => [],
    poll: async () => [],
    send: vi.fn(async () => ({ id: 'm1' })),
  } as unknown as Provider;
}

let clock = Date.now();

async function start(o: { lan?: LanAddress[]; cfg?: { phoneAccess: boolean; phoneNetwork?: PhoneNetwork }; gateway?: Gateway | null } = {}) {
  const cfg = o.cfg ?? { phoneAccess: true, phoneNetwork: { cidr: '127.0.0.0/8' } };
  const lan = o.lan ?? [{ address: '127.0.0.1', netmask: '255.0.0.0', cidr: '127.0.0.0/8', iface: 'eth0' }];
  const tlsDir = path.join(home, 'tls');
  // The router the hub reads (never the machine's own): tests change it to move the "computer" between networks.
  const router = { now: o.gateway === undefined ? null : o.gateway, reads: [] as string[] };
  clock = Date.now();
  hub = await createHub({
    now: () => clock,
    provider: provider(),
    token: TOKEN,
    port: 0,
    staticDir: path.join(home, 'nope'),
    pollMs: 20,
    phone: {
      port: 0,
      bindHost: '127.0.0.1',
      tlsDir,
      devicesFile: path.join(home, 'devices.json'),
      lan: () => lan,
      gateway: async (iface) => (router.reads.push(iface), router.now),
      hostname: () => 'testhost',
      readConfig: async () => cfg,
      saveConfig: async (p) => Object.assign(cfg, p),
      watchMs: 60_000,
    },
  });
  await hub.phone!.tick();
  const local = new URL(hub.url);
  return { cfg, lan, router, tlsDir, localPort: Number(local.port), phonePort: hub.phone!.status().port };
}

function phone(port: number, p: string, o: { method?: string; headers?: Record<string, string>; body?: unknown; host?: string } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const method = o.method ?? 'GET';
    const body = o.body === undefined ? undefined : JSON.stringify(o.body);
    const r = https.request(
      {
        host: '127.0.0.1',
        port,
        path: p,
        method,
        rejectUnauthorized: false,
        headers: {
          host: o.host ?? `127.0.0.1:${port}`,
          ...(method !== 'GET' ? { 'x-acc-device': '1' } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...o.headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, raw: Buffer.concat(chunks), body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    r.on('error', reject);
    r.end(body);
  });
}

function local(port: number, p: string, o: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const body = o.body === undefined ? undefined : JSON.stringify(o.body);
    const r = http.request(
      { host: '127.0.0.1', port, path: p, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${port}`, authorization: `Bearer ${TOKEN}`, ...(body ? { 'content-type': 'application/json' } : {}), ...o.headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, raw: Buffer.concat(chunks), body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    r.on('error', reject);
    r.end(body);
  });
}

const cookieOf = (r: Res) => /__Host-acc_device=([^;]+)/.exec(String(r.headers['set-cookie'] ?? ''))?.[1];

/** Opens the phone's event stream; `closed` resolves when the hub ends it (rejects if it stays open 5 s). */
async function openStream(port: number, cookie: string): Promise<{ closed: Promise<void>; isClosed: () => boolean }> {
  let done = false;
  let opened!: () => void;
  const ready = new Promise<void>((r) => (opened = r));
  const closed = new Promise<void>((resolve, reject) => {
    const end = () => ((done = true), resolve());
    const r = https.request({ host: '127.0.0.1', port, path: '/api/stream', rejectUnauthorized: false, headers: { host: `127.0.0.1:${port}`, cookie } }, (res) => {
      expect(res.statusCode).toBe(200);
      opened();
      res.on('data', () => {});
      res.on('close', end);
      res.on('error', end);
    });
    r.on('error', end);
    r.end();
    setTimeout(() => reject(new Error('stream stayed open')), 5000).unref();
  });
  closed.catch(() => {});
  await ready;
  await new Promise((r) => setTimeout(r, 50));
  return { closed, isClosed: () => done };
}

const HOME: PhoneNetwork = { cidr: '127.0.0.0/8', iface: 'eth0', gateway: '127.0.0.254', gatewayMac: 'a4:2b:b0:11:22:33' };
const HOME_ROUTER: Gateway = { ip: '127.0.0.254', mac: 'a4:2b:b0:11:22:33' };

/** Pairs a phone through the computer's confirmation; returns the cookie header. */
async function pair(ports: { localPort: number; phonePort: number }): Promise<string> {
  const code = JSON.parse((await local(ports.localPort, '/api/phone/pair-code', { method: 'POST' })).body);
  const asked = await phone(ports.phonePort, '/api/phone/pair', { method: 'POST', body: { code: code.code, name: 'Pixel (Chrome)' } });
  expect(asked.status).toBe(202);
  const { id, poll } = JSON.parse(asked.body);
  expect(await local(ports.localPort, `/api/phone/requests/${id}`, { method: 'POST', body: { allow: true } })).toMatchObject({ status: 200 });
  const done = await phone(ports.phonePort, '/api/phone/pair/status', { method: 'POST', body: { id, poll } });
  expect(JSON.parse(done.body)).toEqual({ state: 'allowed' });
  const c = cookieOf(done);
  expect(c).toBeTruthy();
  return `__Host-acc_device=${c}`;
}

beforeEach(() => {
  home = tmpDir('acc-phone-');
  prevHome = process.env.AI_CHAT_CENTER_HOME;
  process.env.AI_CHAT_CENTER_HOME = home;
});
afterEach(async () => {
  await hub?.close();
  hub = undefined;
  if (prevHome === undefined) delete process.env.AI_CHAT_CENTER_HOME;
  else process.env.AI_CHAT_CENTER_HOME = prevHome;
});

describe('phone listener', () => {
  it('opens only while phone access is on and the computer is in its network; pauses on another network', async () => {
    const s = await start();
    expect(hub!.phone!.status()).toMatchObject({ state: 'on', network: '127.0.0.0/8', addresses: ['127.0.0.1'], host: 'testhost' });
    expect(JSON.parse((await phone(s.phonePort, '/api/phone/hello')).body)).toEqual({ ok: true, host: 'testhost.local', port: s.phonePort });
    s.cfg.phoneNetwork = { cidr: '192.168.9.0/24' };
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('paused');
    await expect(phone(s.phonePort, '/api/phone/hello')).rejects.toThrow();
    s.cfg.phoneNetwork = { cidr: '127.0.0.0/8' };
    s.cfg.phoneAccess = false;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('off');
  });

  it('stays closed while off', async () => {
    await start({ cfg: { phoneAccess: false } });
    expect(hub!.phone!.status().state).toBe('off');
    expect(fs.existsSync(path.join(home, 'tls'))).toBe(false);
  });

  it('accepts connections only from the network to one of its addresses', async () => {
    await start({ lan: [{ address: '192.168.1.23', netmask: '255.255.255.0', cidr: '192.168.1.0/24', iface: 'wlan0' }], cfg: { phoneAccess: true, phoneNetwork: { cidr: '192.168.1.0/24' } } });
    const a = hub!.phone!;
    expect(a.connectionAllowed({ localAddress: '192.168.1.23', remoteAddress: '192.168.1.40' })).toBe(true);
    expect(a.connectionAllowed({ localAddress: '::ffff:192.168.1.23', remoteAddress: '::ffff:192.168.1.40' })).toBe(true);
    expect(a.connectionAllowed({ localAddress: '192.168.1.23', remoteAddress: '8.8.8.8' })).toBe(false);
    expect(a.connectionAllowed({ localAddress: '192.168.1.23', remoteAddress: '192.168.2.40' })).toBe(false);
    expect(a.connectionAllowed({ localAddress: '172.17.0.1', remoteAddress: '172.17.0.2' })).toBe(false);
  });

  it('checks Host and Origin against its own names, and asks a header on every change', async () => {
    const s = await start();
    expect((await phone(s.phonePort, '/api/phone/hello', { host: `evil.example:${s.phonePort}` })).status).toBe(403);
    expect((await phone(s.phonePort, '/api/phone/hello', { host: `testhost.local:${s.phonePort}` })).status).toBe(200);
    expect((await phone(s.phonePort, '/api/phone/hello', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await phone(s.phonePort, '/api/phone/hello', { headers: { origin: `https://127.0.0.1:${s.phonePort}` } })).status).toBe(200);
    expect((await phone(s.phonePort, '/api/phone/hello', { headers: { origin: `http://127.0.0.1:${s.phonePort}` } })).status).toBe(403);
    expect((await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: 'x' }, headers: { 'x-acc-device': '' } })).status).toBe(403);
  });

  it('never accepts the hub token, in the header or the query', async () => {
    const s = await start();
    const r = await phone(s.phonePort, '/api/sessions', { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(r.status).toBe(401);
    expect(r.body).not.toContain('s1');
    expect((await phone(s.phonePort, `/api/stream?token=${TOKEN}`)).status).toBe(401);
    expect((await phone(s.phonePort, '/api/pair', { method: 'POST', body: { code: 'a'.repeat(64) } })).status).toBe(401);
    expect((await phone(s.phonePort, '/api/health?challenge=' + 'a'.repeat(64))).status).toBe(401);
    // The computer's own listener stays as strict as before: the phone names and https origins are refused there.
    expect((await local(s.localPort, '/api/sessions', { headers: { host: `testhost.local:${s.localPort}` } })).status).toBe(403);
    expect((await local(s.localPort, '/api/sessions', { headers: { origin: `https://127.0.0.1:${s.phonePort}` } })).status).toBe(403);
    expect((await local(s.localPort, '/api/sessions')).status).toBe(200);
  });

  it('pairs a phone after the computer allows it, then lets it read and send', async () => {
    const s = await start();
    const cookie = await pair(s);
    const list = await phone(s.phonePort, '/api/sessions', { headers: { cookie } });
    expect(list.status).toBe(200);
    expect(JSON.parse(list.body).connected[0].sessionId).toBe('s1');
    const cfg = JSON.parse((await phone(s.phonePort, '/api/config', { headers: { cookie } })).body);
    expect(cfg).toMatchObject({ terminal: false, phone: true });
    expect(cfg).not.toHaveProperty('phoneNetwork');
    const me = JSON.parse((await phone(s.phonePort, '/api/phone/me', { headers: { cookie } })).body);
    expect(me).toMatchObject({ name: 'Pixel (Chrome)', push: false });
    expect(me.vapidKey).toMatch(/^[\w-]{87}$/);
    // The cookie: HttpOnly, Secure, SameSite=Strict, the __Host- prefix.
    const devices = JSON.parse((await local(s.localPort, '/api/phone')).body).devices;
    expect(devices).toEqual([expect.objectContaining({ name: 'Pixel (Chrome)', lastAddress: '127.0.0.1' })]);
    expect(JSON.stringify(devices)).not.toContain(cookie.split('.')[1]);
    // The device credential is not the token: the computer's listener refuses it.
    expect((await local(s.localPort, '/api/sessions', { headers: { authorization: '', cookie } })).status).toBe(401);
  });

  it('sets a strict cookie and never puts the credential in a body', async () => {
    const s = await start();
    const code = JSON.parse((await local(s.localPort, '/api/phone/pair-code', { method: 'POST' })).body);
    expect(code.url).toBe(`https://127.0.0.1:${s.phonePort}/#phone-pair=${code.code}`);
    expect(code.short).toHaveLength(8);
    expect(code.fingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    const asked = JSON.parse((await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: code.short, name: 'x' } })).body);
    await local(s.localPort, `/api/phone/requests/${asked.id}`, { method: 'POST', body: { allow: true } });
    const done = await phone(s.phonePort, '/api/phone/pair/status', { method: 'POST', body: { id: asked.id, poll: asked.poll } });
    const set = String(done.headers['set-cookie']);
    expect(set).toMatch(/^__Host-acc_device=[0-9a-f]{32}\.[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=15552000$/);
    expect(done.body).toBe('{"state":"allowed"}');
  });

  it('a denied or expired request gives nothing; a code works once', async () => {
    const s = await start();
    const code = JSON.parse((await local(s.localPort, '/api/phone/pair-code', { method: 'POST' })).body);
    const asked = JSON.parse((await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: code.code, name: 'x' } })).body);
    expect((await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: code.code, name: 'x' } })).status).toBe(400);
    expect(JSON.parse((await local(s.localPort, '/api/phone')).body).requests).toHaveLength(1);
    await local(s.localPort, `/api/phone/requests/${asked.id}`, { method: 'POST', body: { allow: false } });
    const done = await phone(s.phonePort, '/api/phone/pair/status', { method: 'POST', body: { id: asked.id, poll: asked.poll } });
    expect(JSON.parse(done.body)).toEqual({ state: 'denied' });
    expect(done.headers['set-cookie']).toBeUndefined();
  });

  it('a device still valid pairs again without asking the computer (first pairing only)', async () => {
    const s = await start();
    const cookie = await pair(s);
    const code = JSON.parse((await local(s.localPort, '/api/phone/pair-code', { method: 'POST' })).body);
    const again = await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: code.code, name: 'x' }, headers: { cookie } });
    expect(again.status).toBe(200);
    expect(JSON.parse(again.body)).toEqual({ state: 'allowed' });
    const fresh = `__Host-acc_device=${cookieOf(again)}`;
    expect(fresh).not.toBe(cookie);
    expect(JSON.parse((await local(s.localPort, '/api/phone')).body).requests).toEqual([]);
    expect((await phone(s.phonePort, '/api/sessions', { headers: { cookie: fresh } })).status).toBe(200);
    expect((await phone(s.phonePort, '/api/sessions', { headers: { cookie } })).status).toBe(401);
  });

  it('refuses every computer-only route to a paired phone', async () => {
    const s = await start();
    const cookie = await pair(s);
    const blocked: [string, string][] = [
      ['POST', '/api/sessions/s1/terminal'],
      ['GET', '/api/sessions/s1/terminal/stream'],
      ['POST', '/api/sessions/s1/resume'],
      ['POST', '/api/sessions/s1/respawn'],
      ['POST', '/api/sessions/s1/rm'],
      ['POST', '/api/sessions/s1/remove'],
      ['POST', '/api/sessions/s1/disconnect'],
      ['POST', '/api/sessions/s1/open-terminal'],
      ['POST', '/api/sessions/s1/plugin-update'],
      ['GET', '/api/sessions/s1/screen'],
      ['GET', '/api/sessions/s1/files/list'],
      ['GET', '/api/sessions/s1/file?path=a'],
      ['POST', '/api/sessions'],
      ['GET', '/api/templates'],
      ['GET', '/api/folders'],
      ['GET', '/api/folders/browse'],
      ['GET', '/api/schedules'],
      ['POST', '/api/schedules'],
      ['POST', '/api/background/abc/connect'],
      ['GET', '/api/background/stopped'],
      ['POST', '/api/plugin-update'],
      ['PUT', '/api/config'],
      ['PUT', '/api/window-size'],
      ['POST', '/api/window'],
      ['POST', '/api/pair-code'],
      ['GET', '/api/phone'],
      ['POST', '/api/phone/pair-code'],
      ['POST', '/api/phone/off'],
      ['POST', '/api/phone/reset'],
      ['DELETE', `/api/phone/devices/${'a'.repeat(32)}`],
    ];
    for (const [method, p] of blocked) {
      const r = await phone(s.phonePort, p, { method, headers: { cookie }, ...(method !== 'GET' && method !== 'DELETE' ? { body: {} } : {}) });
      expect([p, r.status]).toEqual([p, 403]);
    }
    // Slash commands: /model and /effort change Claude Code's settings; /compact goes on (then fails here: no session).
    const model = await phone(s.phonePort, '/api/sessions/s1/command', { method: 'POST', headers: { cookie }, body: { text: '/model opus' } });
    expect(model.status).toBe(403);
    expect(JSON.parse(model.body).code).toBe('phone-blocked');
    const compact = await phone(s.phonePort, '/api/sessions/s1/command', { method: 'POST', headers: { cookie }, body: { text: '/compact' } });
    expect(compact.status).not.toBe(403);
  });

  it('a revoked device is refused at once and its event stream closes', async () => {
    const s = await start();
    const cookie = await pair(s);
    const closed = new Promise<void>((resolve, reject) => {
      const r = https.request({ host: '127.0.0.1', port: s.phonePort, path: '/api/stream', rejectUnauthorized: false, headers: { host: `127.0.0.1:${s.phonePort}`, cookie } }, (res) => {
        expect(res.statusCode).toBe(200);
        res.on('data', () => {});
        res.on('close', () => resolve());
        res.on('error', () => resolve());
      });
      r.on('error', () => resolve());
      r.end();
      setTimeout(() => reject(new Error('stream stayed open')), 5000);
    });
    await new Promise((r) => setTimeout(r, 100));
    expect(hub!.clients()).toBe(1);
    const id = JSON.parse((await local(s.localPort, '/api/phone')).body).devices[0].id;
    expect((await local(s.localPort, `/api/phone/devices/${id}`, { method: 'DELETE' })).status).toBe(200);
    await closed;
    expect((await phone(s.phonePort, '/api/sessions', { headers: { cookie } })).status).toBe(401);
  });

  it('"Forget this computer" on the phone revokes itself', async () => {
    const s = await start();
    const cookie = await pair(s);
    const r = await phone(s.phonePort, '/api/phone/forget', { method: 'POST', headers: { cookie } });
    expect(r.status).toBe(200);
    expect(String(r.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await phone(s.phonePort, '/api/sessions', { headers: { cookie } })).status).toBe(401);
  });

  it('locks an address out after 10 wrong codes', async () => {
    const s = await start();
    for (let i = 0; i < MAX_FAILS; i++) expect((await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: 'ZZZZZZZZ' } })).status).toBe(400);
    const r = await phone(s.phonePort, '/api/phone/pair', { method: 'POST', body: { code: 'ZZZZZZZZ' } });
    expect(r.status).toBe(429);
    expect(JSON.parse((await local(s.localPort, '/api/phone')).body).lockouts).toEqual([expect.objectContaining({ address: '127.0.0.1' })]);
  });

  it('serves the CA certificate and the app (public), never a key', async () => {
    const s = await start();
    const ca = await phone(s.phonePort, '/ca.crt');
    expect(ca.headers['content-type']).toBe('application/x-x509-ca-cert');
    const x = new crypto.X509Certificate(ca.raw);
    expect(x.ca).toBe(true);
    expect(x.fingerprint256).toBe(hub!.phone!.status().fingerprint);
    const dl = await phone(s.phonePort, '/ca-download.crt');
    expect(dl.headers['content-disposition']).toBe('attachment; filename="ai-chat-center-ca.crt"');
    expect(dl.raw.equals(ca.raw)).toBe(true);
    for (const p of ['/ca.key', '/server.key', '/tls/ca.key', '/../tls/ca.key']) {
      const r = await phone(s.phonePort, p);
      expect(r.body).not.toContain('PRIVATE KEY');
    }
    const page = await phone(s.phonePort, '/', { headers: { accept: 'text/html' } });
    expect(page.status).toBe(200);
    expect(page.headers['content-security-policy']).toContain(`connect-src 'self' https://testhost.local:${s.phonePort}`);
  });

  it('off from the computer closes it; reset also forgets every device and the CA', async () => {
    const s = await start();
    const cookie = await pair(s);
    const fp = hub!.phone!.status().fingerprint;
    expect(JSON.parse((await local(s.localPort, '/api/phone/reset', { method: 'POST' })).body).state).toBe('off');
    expect(s.cfg.phoneAccess).toBe(false);
    expect(fs.existsSync(s.tlsDir)).toBe(false);
    expect(JSON.parse((await local(s.localPort, '/api/phone')).body).devices).toEqual([]);
    s.cfg.phoneAccess = true;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().fingerprint).not.toBe(fp);
    expect((await phone(hub!.phone!.status().port, '/api/sessions', { headers: { cookie } })).status).toBe(401);
    await local(s.localPort, '/api/phone/off', { method: 'POST' });
    expect(hub!.phone!.status().state).toBe('off');
  });

  it('a pairing code needs phone access on', async () => {
    const s = await start({ cfg: { phoneAccess: false } });
    expect((await local(s.localPort, '/api/phone/pair-code', { method: 'POST' })).status).toBe(409);
    expect((await local(s.localPort, '/api/phone', { headers: { authorization: '' } })).status).toBe(401);
  });
});

describe('phone access network pause (the router and the interface, not only the range)', () => {
  it('opens on the router saved by /cc phone on; another router on the same range pauses and closes the port', async () => {
    const s = await start({ cfg: { phoneAccess: true, phoneNetwork: { ...HOME } }, gateway: { ...HOME_ROUTER } });
    expect(hub!.phone!.status()).toMatchObject({ state: 'on' });
    expect(s.router.reads).toEqual(['eth0']);
    expect((await phone(s.phonePort, '/api/phone/hello')).status).toBe(200);
    // A café on the same range: same router address, another hardware address. Seen at the next re-read.
    s.router.now = { ip: '127.0.0.254', mac: 'de:ad:be:ef:00:01' };
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('on');
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status()).toMatchObject({ state: 'paused', paused: 'network' });
    await expect(phone(s.phonePort, '/api/phone/hello')).rejects.toThrow();
    // Another router address too.
    s.router.now = { ip: '127.0.0.1', mac: 'a4:2b:b0:11:22:33' };
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('paused');
    // Back home: on again by itself.
    s.router.now = { ...HOME_ROUTER };
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('on');
  });

  it('new addresses are checked against the router at once, and a router it cannot read never opens them', async () => {
    const s = await start({ cfg: { phoneAccess: true, phoneNetwork: { ...HOME } }, gateway: null });
    expect(hub!.phone!.status()).toMatchObject({ state: 'paused', paused: 'network' });
    s.router.now = { ...HOME_ROUTER };
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('on');
    // Once confirmed for these addresses, an ARP entry that comes and goes does not close it.
    s.router.now = { ip: '127.0.0.254' };
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('on');
    s.router.now = null;
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('on');
    // The Wi-Fi goes down and comes back with the same address on another network: read again at once, unreadable
    // is not enough to open.
    const saved = s.lan.splice(0);
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('paused');
    s.lan.push(...saved);
    const reads = s.router.reads.length;
    await hub!.phone!.tick();
    expect(s.router.reads.length).toBe(reads + 1);
    expect(hub!.phone!.status().state).toBe('paused');
    s.router.now = { ip: '127.0.0.254', mac: 'de:ad:be:ef:00:01' };
    clock += GATEWAY_RECHECK_MS;
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('paused');
  });

  it('the range on another interface than the saved one pauses', async () => {
    const s = await start({ cfg: { phoneAccess: true, phoneNetwork: { ...HOME } }, gateway: { ...HOME_ROUTER } });
    expect(hub!.phone!.status().state).toBe('on');
    s.lan[0] = { ...s.lan[0], iface: 'eth1' };
    await hub!.phone!.tick();
    expect(hub!.phone!.status()).toMatchObject({ state: 'paused', paused: 'network' });
  });

  it('without a known router, leaving the network pauses until a new /cc phone on', async () => {
    const network: PhoneNetwork = { cidr: '127.0.0.0/8', iface: 'eth0' };
    const s = await start({ cfg: { phoneAccess: true, phoneNetwork: { ...network } } });
    expect(hub!.phone!.status().state).toBe('on');
    const saved = s.lan.splice(0);
    await hub!.phone!.tick();
    expect(hub!.phone!.status()).toMatchObject({ state: 'paused', paused: 'left' });
    expect(s.cfg.phoneNetwork).toEqual({ ...network, left: true });
    // Back on a network with the same range: it cannot tell it is home, so it stays paused.
    s.lan.push(...saved);
    await hub!.phone!.tick();
    expect(hub!.phone!.status()).toMatchObject({ state: 'paused', paused: 'left' });
    await expect(phone(s.phonePort, '/api/phone/hello')).rejects.toThrow();
    // /cc phone on here saves the network again.
    s.cfg.phoneNetwork = { ...network };
    await hub!.phone!.tick();
    expect(hub!.phone!.status().state).toBe('on');
  });

  it('a network saved without one (an older /cc) is saved with its interface and router', async () => {
    const s = await start({ cfg: { phoneAccess: true }, gateway: { ...HOME_ROUTER } });
    expect(s.cfg.phoneNetwork).toEqual({ cidr: '127.0.0.0/8', iface: 'eth0', gateway: '127.0.0.254', gatewayMac: 'a4:2b:b0:11:22:33' });
    expect(hub!.phone!.status().state).toBe('on');
  });
});

describe('phone connections of devices that lose their access', () => {
  it('one close listener per keep-alive socket, however many requests it carries', async () => {
    const s = await start();
    const cookie = await pair(s);
    const agent = new https.Agent({ keepAlive: true, maxSockets: 1, rejectUnauthorized: false });
    const get = () =>
      new Promise<number>((resolve, reject) => {
        const r = https.request({ host: '127.0.0.1', port: s.phonePort, path: '/api/phone/me', agent, headers: { host: `127.0.0.1:${s.phonePort}`, cookie } }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode!));
        });
        r.on('error', reject);
        r.end();
      });
    const sockets = () => [...(hub!.phone!['deviceSockets'] as Map<import('node:net').Socket, Set<string>>).keys()];
    expect(await get()).toBe(200);
    expect(sockets()).toHaveLength(1);
    const after1 = sockets()[0].listenerCount('close');
    for (let i = 0; i < 15; i++) expect(await get()).toBe(200);
    expect(sockets()).toHaveLength(1);
    expect(sockets()[0].listenerCount('close')).toBe(after1);
    agent.destroy();
  });

  it('an expired device loses its open event stream at the next check', async () => {
    const s = await start();
    const cookie = await pair(s);
    const stream = await openStream(s.phonePort, cookie);
    await hub!.phone!.tick();
    expect(stream.isClosed()).toBe(false);
    clock += IDLE_LIMIT_MS + 1000;
    await hub!.phone!.tick();
    await stream.closed;
  });

  it('the oldest device, dropped when a 21st pairs, loses its open event stream', async () => {
    const s = await start();
    const cookie = await pair(s);
    const stream = await openStream(s.phonePort, cookie);
    const store = hub!.phone!['o'].devices;
    for (let i = 1; i < MAX_DEVICES; i++) await store.create({ name: `p${i}`, address: '127.0.0.1' });
    expect(stream.isClosed()).toBe(false);
    await pair(s);
    await stream.closed;
    expect((await phone(s.phonePort, '/api/sessions', { headers: { cookie } })).status).toBe(401);
  });

  it('"Forget this computer" closes the phone\'s other connections, and still answers', async () => {
    const s = await start();
    const cookie = await pair(s);
    const stream = await openStream(s.phonePort, cookie);
    const r = await phone(s.phonePort, '/api/phone/forget', { method: 'POST', headers: { cookie } });
    expect(r.status).toBe(200);
    expect(String(r.headers['set-cookie'])).toContain('Max-Age=0');
    await stream.closed;
  });
});

describe('phone allow-list', () => {
  it('lets through reading, sending, the queue, answers, rename, pin and Stop; nothing else', () => {
    for (const [m, p] of [
      ['GET', '/api/sessions/s1/events'],
      ['POST', '/api/sessions/s1/messages'],
      ['POST', '/api/sessions/s1/messages/m1/cancel'],
      ['PUT', '/api/sessions/s1/messages/m1'],
      ['POST', '/api/sessions/s1/questions/toolu_1'],
      ['PUT', '/api/sessions/s1/name'],
      ['PUT', '/api/sessions/s1/pin'],
      ['POST', '/api/sessions/s1/stop'],
      ['GET', '/api/sessions/s1/subagents/a1/events'],
      ['GET', '/api/search'],
    ]) expect(phoneAllowed(m, p)).toBe(true);
    expect(phoneAllowed('GET', '/api/sessions/s1/messages')).toBe(false);
    expect(phoneAllowed('DELETE', '/api/sessions/s1/name')).toBe(false);
    expect(phoneAllowed('GET', '/api/sessions/s1/events/x')).toBe(false);
  });
});
