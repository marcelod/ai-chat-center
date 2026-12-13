import https from 'node:https';
import type http from 'node:http';
import type net from 'node:net';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import { loadConfig, saveConfig, type Config } from '../../core/config.js';
export { PHONE_PORT, phonePort } from '../../core/lan.js';
import { identified, inCidr, lanAddresses, networkOf, plainIPv4, type LanAddress, type PhoneNetwork } from '../../core/lan.js';
import { readGateway, type Gateway } from '../../core/gateway.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import { phoneAllowed, tagPhoneRequest } from './allowList.js';
import { cleanName, DeviceStore, MAX_DEVICES, TOTAL_LIMIT_MS, type PushSubscription } from './devices.js';
import { createPhonePairing, type IssuedCode, type PairRequest, type PhonePairing } from './phonePairing.js';
import { ensureTls, removeTls, type TlsMaterial } from './tlsStore.js';
import { dnsLabel } from './x509.js';
import { validSubscription } from './webpush.js';

// Phone access on the local network (spec 2026-12-13-phone-access, 3.3–3.6): a second, separate HTTPS server on a
// fixed port, open only while `/cc phone on` is set and the computer is on the network it was turned on in. It
// accepts only private addresses of that network, checks Host and Origin against the computer's own names, and lets
// a paired device (HttpOnly cookie) reach the allow-listed routes. The hub token is never accepted here.

export const COOKIE = '__Host-acc_device';
export const WATCH_MS = 3000;
/** Failed credentials or codes per address before a 10-minute lockout. */
export const MAX_FAILS = 10;
export const FAIL_WINDOW_MS = 10 * 60_000;
/** The certificates are looked at again this often (renewal 30 days before the end). */
const TLS_RECHECK_MS = 12 * 3600_000;
/**
 * The router is read again this often while the computer's addresses stay the same (at once when they change). It
 * costs two small commands on macOS and one PowerShell on Windows, so not on every 3-second tick.
 */
export const GATEWAY_RECHECK_MS = 15_000;

export type PhoneState = 'off' | 'on' | 'paused' | 'error';

export interface PhoneStatus {
  state: PhoneState;
  /** `port-busy`: another program holds the port; `no-network`: no private network at all; `failed`: anything else. */
  error?: 'port-busy' | 'no-network' | 'failed';
  port: number;
  /** The network phone access was turned on in (CIDR). */
  network?: string;
  /** Why it is paused: `network`, another network (or its router differs); `left`, it left a network whose router could not be identified (a new `/cc phone on` is needed). */
  paused?: 'network' | 'left';
  /** The computer's addresses in that network, now. */
  addresses: string[];
  /** The `.local` name the phones may use (null: addresses only). */
  host: string | null;
  fingerprint?: string;
  caNotAfter?: number;
  /** Addresses locked out after too many failed codes or credentials. */
  lockouts: { address: string; until: number }[];
}

export interface PhoneAccessOptions {
  port: number;
  tlsDir: string;
  devices: DeviceStore;
  log: (msg: string) => void;
  now?: () => number;
  /** Where the listener binds (default 0.0.0.0: survives address changes without rebinding). Tests: 127.0.0.1. */
  bindHost?: string;
  /** The computer's private addresses (default: the real interfaces). */
  lan?: () => LanAddress[];
  /** The router of an interface (default: readGateway, from /proc, `route`/`arp` or PowerShell). */
  gateway?: (iface: string) => Promise<Gateway | null>;
  /** The computer's name (default os.hostname()). */
  hostname?: () => string;
  /** The phone access settings (default: config.json). */
  readConfig?: () => Promise<Pick<Config, 'phoneAccess' | 'phoneNetwork'>>;
  /** Turning phone access off from the computer app (default: config.json). */
  saveConfig?: (patch: Partial<Pick<Config, 'phoneAccess' | 'phoneNetwork'>>) => Promise<unknown>;
  watchMs?: number;
  /** The allow-listed API routes, after the device check. */
  dispatch: (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => Promise<void>;
  /** The built app (public: it holds no secret). */
  serveStatic: (req: http.IncomingMessage, res: http.ServerResponse, pathname: string, csp?: string) => Promise<unknown>;
  /** The answer to a request that threw. */
  answerError: (res: http.ServerResponse, e: unknown) => void;
  /** A request that may change something: the next session list is built anew. */
  invalidate?: () => void;
  /** Something the computer app shows changed (a pairing request, a device, the state). */
  onChange?: () => void;
  /** After "Reset phone access" (the push key was deleted with the certificates). */
  onReset?: () => void;
  /** The Web Push public key (round 3); absent: no push. */
  vapidPublicKey?: () => Promise<string | null>;
}

const STATIC_CSP = (extra: string) =>
  `default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'${extra}; frame-src blob:; object-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;

const COOKIE_RE = new RegExp(`(?:^|;\\s*)${COOKIE.replace(/[-]/g, '\\-')}=([^;]*)`);

export function readCookie(req: http.IncomingMessage): string | undefined {
  return COOKIE_RE.exec(String(req.headers.cookie ?? ''))?.[1];
}

const setCookie = (credential: string) => `${COOKIE}=${credential}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(TOTAL_LIMIT_MS / 1000)}`;
const clearCookie = `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;

export class PhoneAccess {
  readonly pairing: PhonePairing;
  private server: https.Server | null = null;
  private material: TlsMaterial | null = null;
  private tlsCheckedAt = 0;
  private state: PhoneState = 'off';
  private error: PhoneStatus['error'];
  private pausedWhy: PhoneStatus['paused'];
  /** The last router check: for which network and addresses, when, and its verdict. */
  private gatewayCheck: { key: string; at: number; ok: boolean } | null = null;
  private network: PhoneNetwork | undefined;
  private addresses: LanAddress[] = [];
  private boundPort: number;
  private rawSockets = new Set<net.Socket>();
  /** The devices each socket carried a request for (a keep-alive socket carries many requests). */
  private deviceSockets = new Map<net.Socket, Set<string>>();
  private fails = new Map<string, { at: number[]; until: number }>();
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private closed = false;
  private lastLogged = 'off:';
  /** Open event streams per device (its app is open: no push to it). */
  private streams = new Map<string, number>();

  constructor(private o: PhoneAccessOptions) {
    this.pairing = createPhonePairing(() => this.now());
    this.boundPort = o.port;
  }

  private now() {
    return (this.o.now ?? Date.now)();
  }

  private host(): string | null {
    return this.material?.host ?? dnsLabel((this.o.hostname ?? os.hostname)());
  }

  start(): void {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.o.watchMs ?? WATCH_MS);
    this.timer.unref?.();
  }

  /** Reads the setting and the network, and opens, updates or closes the listener. Never overlapping. */
  async tick(): Promise<void> {
    if (this.ticking || this.closed) return;
    this.ticking = true;
    try {
      const c = await (this.o.readConfig ?? loadConfig)();
      if (!c.phoneAccess) return this.settle('off');
      const lan = (this.o.lan ?? (() => lanAddresses()))();
      let network = c.phoneNetwork;
      if (!network) {
        // Turned on by an older /cc or by hand: the network it is in now.
        if (!lan[0]) return this.settle('error', 'no-network');
        network = networkOf(lan[0], await this.readGateway(lan[0].iface));
        await (this.o.saveConfig ?? saveConfig)({ phoneNetwork: network });
      }
      this.network = network;
      if (network.left) return this.settle('paused', undefined, 'left');
      const here = lan.filter((a) => inCidr(a.address, network!.cidr) && (!network!.iface || a.iface === network!.iface));
      if (here.length === 0) {
        this.gatewayCheck = null;
        if (!identified(network)) await this.markLeft(network);
        return this.settle('paused', undefined, this.network?.left ? 'left' : 'network');
      }
      if (!(await this.sameRouter(network, here))) return this.settle('paused', undefined, 'network');
      const ips = [...new Set(here.map((a) => a.address))].sort();
      const changed = ips.join(',') !== this.addresses.map((a) => a.address).sort().join(',');
      this.addresses = here;
      if (changed || !this.material || this.now() - this.tlsCheckedAt > TLS_RECHECK_MS) {
        const r = await ensureTls({ dir: this.o.tlsDir, host: dnsLabel((this.o.hostname ?? os.hostname)()), ips, now: this.now() });
        this.tlsCheckedAt = this.now();
        if (r.caCreated) this.o.log('phone access: a new local CA was made (phones install it once)');
        if (r.reissued) this.o.log(`phone access: server certificate issued for ${ips.length} address(es)`);
        const fresh = this.material?.cert !== r.material.cert;
        this.material = r.material;
        if (this.server && fresh) this.server.setSecureContext({ cert: r.material.cert, key: r.material.key, minVersion: 'TLSv1.2' });
      }
      if (!this.server) await this.listen();
      else this.settle('on');
      if (this.server) await this.closeInvalidDevices();
    } catch (e) {
      this.o.log(`phone access: ${(e as Error).message}`);
      this.settle('error', 'failed');
    } finally {
      this.ticking = false;
    }
  }

  private async readGateway(iface: string): Promise<Gateway | null> {
    return (this.o.gateway ?? ((i: string) => readGateway(i)))(iface).catch(() => null);
  }

  /**
   * True when the router is the one saved with the network (spec 3.3: the range plus the router stand in for the
   * Wi-Fi name). A different address or hardware address pauses. One that cannot be read never confirms new
   * addresses; it only keeps a verdict already confirmed for the same ones (an ARP entry can come and go).
   */
  private async sameRouter(network: PhoneNetwork, here: LanAddress[]): Promise<boolean> {
    // Nothing saved to compare with: leaving the network (no address in it) pauses for good instead.
    if (!network.gateway) return true;
    const key = JSON.stringify([network, here.map((a) => `${a.iface}/${a.address}`).sort()]);
    const prev = this.gatewayCheck?.key === key ? this.gatewayCheck : null;
    const t = this.now();
    if (prev && t - prev.at < GATEWAY_RECHECK_MS) return prev.ok;
    const g = await this.readGateway(network.iface ?? here[0].iface);
    const confirmed = prev?.ok === true;
    let ok: boolean;
    if (!g) ok = confirmed;
    else if (g.ip !== network.gateway) ok = false;
    else if (!network.gatewayMac) ok = true;
    else ok = g.mac ? g.mac === network.gatewayMac : confirmed;
    if (!ok && (prev?.ok ?? true)) this.o.log(g ? 'phone access: the router is not the one of the network phone access was turned on in' : 'phone access: the router could not be read');
    this.gatewayCheck = { key, at: t, ok };
    return ok;
  }

  /**
   * The computer left a network whose router is unknown: nothing would tell it from another network with the same
   * range, so phone access stays paused until a new `/cc phone on` (which saves the network again).
   */
  private async markLeft(network: PhoneNetwork): Promise<void> {
    const fresh = (await (this.o.readConfig ?? loadConfig)()).phoneNetwork;
    // A /cc phone on in between saved another network: leave that one alone.
    if (JSON.stringify(fresh) !== JSON.stringify(network)) return;
    const left: PhoneNetwork = { ...network, left: true };
    await (this.o.saveConfig ?? saveConfig)({ phoneNetwork: left });
    this.network = left;
    this.o.log('phone access: left a network whose router is unknown; /cc phone on is needed to turn it on again');
  }

  /** Closes the connections of devices that are no longer valid (expired, revoked or dropped for a newer one). */
  private async closeInvalidDevices(): Promise<void> {
    const ids = new Set<string>();
    for (const set of this.deviceSockets.values()) for (const id of set) ids.add(id);
    for (const id of ids) {
      if (await this.o.devices.get(id)) continue;
      if (this.dropSockets(id)) this.o.log(`phone access: device ${id.slice(0, 8)} is no longer valid; its connections were closed`);
    }
  }

  /** Destroys every socket that carried a request of the device, except `keep`. True when one was closed. */
  private dropSockets(id: string, keep?: net.Socket): boolean {
    let any = false;
    for (const [sock, set] of this.deviceSockets) {
      if (!set.has(id) || sock === keep) continue;
      sock.destroy();
      this.deviceSockets.delete(sock);
      any = true;
    }
    return any;
  }

  private settle(state: PhoneState, error?: PhoneStatus['error'], paused?: PhoneStatus['paused']): void {
    if (state !== 'on') this.closeListener();
    const key = `${state}:${error ?? paused ?? ''}`;
    const changed = this.state !== state || this.error !== error || this.pausedWhy !== paused;
    this.state = state;
    this.error = error;
    this.pausedWhy = paused;
    if (state === 'off') this.addresses = [];
    if (key !== this.lastLogged) {
      this.lastLogged = key;
      this.o.log(`phone access: ${state}${error || paused ? ` (${error ?? paused})` : ''}`);
    }
    if (changed) this.o.onChange?.();
  }

  private async listen(): Promise<void> {
    const m = this.material!;
    const server = https.createServer({ cert: m.cert, key: m.key, minVersion: 'TLSv1.2' }, (req, res) => void this.onRequest(req, res));
    server.headersTimeout = 20_000;
    server.requestTimeout = 120_000;
    server.on('connection', (s: net.Socket) => {
      if (!this.connectionAllowed(s)) return void s.destroy();
      this.rawSockets.add(s);
      s.once('close', () => this.rawSockets.delete(s));
    });
    // A phone that does not trust the CA yet ends the handshake: nothing to log.
    server.on('tlsClientError', () => {});
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(this.o.port, this.o.bindHost ?? '0.0.0.0', () => {
          server.off('error', reject);
          resolve();
        });
      });
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      return this.settle('error', code === 'EADDRINUSE' || code === 'EACCES' ? 'port-busy' : 'failed');
    }
    server.on('error', (e: NodeJS.ErrnoException) => this.o.log(`phone access: server error ${e.code ?? ''}`));
    this.server = server;
    this.boundPort = (server.address() as AddressInfo).port;
    this.settle('on');
  }

  private closeListener(): void {
    if (!this.server) return;
    const s = this.server;
    this.server = null;
    s.close();
    for (const sock of this.rawSockets) sock.destroy();
    for (const sock of this.deviceSockets.keys()) sock.destroy();
    this.rawSockets.clear();
    this.deviceSockets.clear();
    this.pairing.clear();
  }

  /** Only from one of the computer's addresses in the network phone access was turned on in, to another in it. */
  connectionAllowed(s: { localAddress?: string; remoteAddress?: string }): boolean {
    const local = plainIPv4(s.localAddress);
    const remote = plainIPv4(s.remoteAddress);
    if (!this.network || !this.addresses.some((a) => a.address === local)) return false;
    return inCidr(remote, this.network.cidr);
  }

  private allowedHosts(): string[] {
    const port = this.boundPort;
    const host = this.host();
    return [...this.addresses.map((a) => `${a.address}:${port}`), ...(host ? [`${host}.local:${port}`] : [])];
  }

  private locked(address: string): boolean {
    const f = this.fails.get(address);
    return !!f && f.until > this.now();
  }

  private fail(address: string): void {
    const t = this.now();
    const f = this.fails.get(address) ?? { at: [], until: 0 };
    f.at = f.at.filter((x) => t - x < FAIL_WINDOW_MS);
    f.at.push(t);
    if (f.at.length >= MAX_FAILS) {
      f.until = t + FAIL_WINDOW_MS;
      f.at = [];
      this.o.log(`phone access: ${address} locked out for 10 minutes after ${MAX_FAILS} failed attempts`);
      this.o.onChange?.();
    }
    this.fails.set(address, f);
  }

  private async onRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const rawUrl = req.url ?? '';
      let url: URL;
      try {
        if (!rawUrl.startsWith('/')) throw new Error('bad url');
        url = new URL(rawUrl, 'https://phone.invalid');
      } catch {
        return void sendJson(res, 400, { error: 'bad request' });
      }
      const hosts = this.allowedHosts();
      const origin = req.headers.origin;
      if (!hosts.includes(String(req.headers.host ?? '')) || (origin !== undefined && !hosts.map((h) => `https://${h}`).includes(origin))) {
        req.resume();
        return void sendJson(res, 403, { error: 'forbidden' });
      }
      const address = plainIPv4(req.socket.remoteAddress);
      const p = url.pathname;
      const method = req.method ?? 'GET';
      const isApi = p === '/api' || p.startsWith('/api/');
      if (isApi) res.setHeader('Cache-Control', 'no-store');
      if (isApi && this.locked(address)) {
        req.resume();
        return void sendJson(res, 429, { error: 'too many attempts', code: 'phone-locked' });
      }
      // Every change also carries a header a cross-site form or image can never send.
      if (isApi && method !== 'GET' && method !== 'HEAD' && req.headers['x-acc-device'] !== '1') {
        req.resume();
        return void sendJson(res, 403, { error: 'forbidden' });
      }
      if (!isApi) return void (await this.publicFile(req, res, p));
      if (p === '/api/phone/hello' && method === 'GET') {
        // Public: the `.local` name the onboarding page moves to when the phone resolves it (mDNS publishes it anyway).
        const host = this.host();
        return void sendJson(res, 200, { ok: true, host: host ? `${host}.local` : null, port: this.boundPort });
      }
      if (p === '/api/phone/pair' && method === 'POST') return await this.pair(req, res, address);
      if (p === '/api/phone/pair/status' && method === 'POST') return await this.pairStatus(req, res);

      const cookie = readCookie(req);
      const device = cookie ? await this.o.devices.verify(cookie, address) : null;
      if (!device) {
        req.resume();
        if (cookie) this.fail(address);
        res.setHeader('Set-Cookie', clearCookie);
        return void sendJson(res, 401, { error: 'unauthorized', code: 'phone-unpaired' });
      }
      this.trackSocket(req.socket, device.id);
      tagPhoneRequest(req, device.id);

      if (p === '/api/phone/me' && method === 'GET') {
        const vapid = (await this.o.vapidPublicKey?.()) ?? null;
        return void sendJson(res, 200, { id: device.id, name: device.name, expiresAt: device.expiresAt, push: !!device.push, ...(vapid ? { vapidKey: vapid } : {}) });
      }
      if (p === '/api/phone/forget' && method === 'POST') {
        req.resume();
        this.o.log(`phone access: device ${device.id.slice(0, 8)} forgot this computer`);
        // Like Revoke on the computer: its other connections (its event stream) close now; this one after the answer.
        await this.revoke(device.id, req.socket);
        this.deviceSockets.delete(req.socket);
        res.setHeader('Set-Cookie', clearCookie);
        res.setHeader('Connection', 'close');
        return void sendJson(res, 200, { ok: true });
      }
      if (p === '/api/phone/push' && method === 'PUT') {
        if (!this.o.vapidPublicKey) throw new HttpError(404, 'not found');
        const body = await readJsonBody(req);
        if (!validSubscription(body)) throw new HttpError(400, 'invalid subscription');
        const sub: PushSubscription = { endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth };
        await this.o.devices.setPush(device.id, sub);
        this.o.onChange?.();
        return void sendJson(res, 200, { push: true });
      }
      if (p === '/api/phone/push' && method === 'DELETE') {
        req.resume();
        await this.o.devices.setPush(device.id, null);
        this.o.onChange?.();
        return void sendJson(res, 200, { push: false });
      }
      if (!phoneAllowed(method, p)) {
        req.resume();
        return void sendJson(res, 403, { error: 'this runs only on the computer', code: 'phone-blocked' });
      }
      if (p === '/api/stream') {
        this.streams.set(device.id, (this.streams.get(device.id) ?? 0) + 1);
        res.once('close', () => {
          const n = (this.streams.get(device.id) ?? 1) - 1;
          if (n > 0) this.streams.set(device.id, n);
          else this.streams.delete(device.id);
        });
      }
      const changes = method !== 'GET' && method !== 'HEAD';
      if (changes) this.o.invalidate?.();
      try {
        await this.o.dispatch(req, res, url);
      } finally {
        if (changes) this.o.invalidate?.();
      }
    } catch (e) {
      this.o.answerError(res, e);
    }
  }

  /** Remembers that `sock` carried a request of the device (one close listener per socket, however many requests). */
  private trackSocket(sock: net.Socket, id: string): void {
    const set = this.deviceSockets.get(sock);
    if (set) return void set.add(id);
    this.deviceSockets.set(sock, new Set([id]));
    sock.once('close', () => this.deviceSockets.delete(sock));
  }

  /** The app, and the CA certificate a phone installs (public: both hold no secret). */
  private async publicFile(req: http.IncomingMessage, res: http.ServerResponse, p: string): Promise<void> {
    if ((p === '/ca.crt' || p === '/ca-download.crt') && (req.method === 'GET' || req.method === 'HEAD') && this.material) {
      // `/ca.crt` with the certificate type (iPhone: Safari offers to install the profile); `/ca-download.crt` as a
      // plain download (Android since 11 installs a CA only from Settings, from the saved file).
      const headers: Record<string, string | number> = {
        'Content-Type': p === '/ca.crt' ? 'application/x-x509-ca-cert' : 'application/octet-stream',
        'Content-Length': this.material.caDer.length,
        'Cache-Control': 'no-store',
      };
      if (p === '/ca-download.crt') headers['Content-Disposition'] = 'attachment; filename="ai-chat-center-ca.crt"';
      res.writeHead(200, headers);
      return void res.end(req.method === 'HEAD' ? undefined : this.material.caDer);
    }
    const host = this.host();
    const extra = host ? ` https://${host}.local:${this.boundPort}` : '';
    await this.o.serveStatic(req, res, p, STATIC_CSP(extra));
  }

  /**
   * A phone trades a code for a pairing request the computer answers. A device that is still valid (its cookie)
   * pairs again at once, without asking the computer (author decision 4, 2026-12-13).
   */
  private async pair(req: http.IncomingMessage, res: http.ServerResponse, address: string): Promise<void> {
    const body = (await readJsonBody(req)) as { code?: unknown; name?: unknown } | null;
    const code = body && typeof body === 'object' ? body.code : undefined;
    if (!this.pairing.redeem(code)) {
      this.fail(address);
      throw new HttpError(400, 'invalid code', 'phone-bad-code');
    }
    const cookie = readCookie(req);
    const known = cookie ? await this.o.devices.verify(cookie, address) : null;
    if (known) {
      const credential = await this.o.devices.renew(known.id, address);
      if (credential) {
        this.o.log(`phone access: device ${known.id.slice(0, 8)} paired again from ${address}`);
        this.o.onChange?.();
        res.setHeader('Set-Cookie', setCookie(credential));
        return void sendJson(res, 200, { state: 'allowed' });
      }
    }
    const r = this.pairing.request({ name: cleanName(body?.name), address });
    this.o.log(`phone access: pairing request from ${address}`);
    this.o.onChange?.();
    sendJson(res, 202, { state: 'pending', id: r.id, poll: r.poll });
  }

  private async pairStatus(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const body = (await readJsonBody(req)) as { id?: unknown; poll?: unknown } | null;
    const s = this.pairing.status(body?.id, body?.poll);
    if (s.state === 'allowed') {
      res.setHeader('Set-Cookie', setCookie(s.credential));
      return void sendJson(res, 200, { state: 'allowed' });
    }
    sendJson(res, 200, { state: s.state });
  }

  // ---- What the computer app does (loopback routes) ----

  status(): PhoneStatus {
    const t = this.now();
    return {
      state: this.state,
      ...(this.error ? { error: this.error } : {}),
      port: this.server ? this.boundPort : this.o.port,
      ...(this.network ? { network: this.network.cidr } : {}),
      ...(this.state === 'paused' && this.pausedWhy ? { paused: this.pausedWhy } : {}),
      addresses: this.addresses.map((a) => a.address),
      host: this.host(),
      ...(this.material ? { fingerprint: this.material.fingerprint, caNotAfter: this.material.caNotAfter } : {}),
      lockouts: [...this.fails].filter(([, f]) => f.until > t).map(([address, f]) => ({ address, until: f.until })),
    };
  }

  /** A pairing code and the address the QR carries (null: phone access is not on). */
  issueCode(): (IssuedCode & { url: string; fingerprint: string }) | null {
    if (this.state !== 'on' || !this.material || !this.addresses[0]) return null;
    const c = this.pairing.issue();
    return { ...c, url: `https://${this.addresses[0].address}:${this.boundPort}/#phone-pair=${c.code}`, fingerprint: this.material.fingerprint };
  }

  pendingRequests(): PairRequest[] {
    return this.pairing.pending();
  }

  async decide(id: string, allow: boolean): Promise<boolean> {
    const ok = await this.pairing.decide(id, allow, async (r) => {
      const { device, credential, removed } = await this.o.devices.create({ name: r.name, address: r.address });
      this.o.log(`phone access: device ${device.id.slice(0, 8)} paired from ${r.address}`);
      // Devices it pushed out (expired, or the oldest past 20) lose their open connections too.
      for (const gone of removed) {
        this.dropSockets(gone);
        this.o.log(`phone access: device ${gone.slice(0, 8)} removed (expired or over the ${MAX_DEVICES}-device limit)`);
      }
      return credential;
    });
    if (ok) this.o.onChange?.();
    return ok;
  }

  /** Revokes a device and closes its connections (its event stream included) at once, but `keep` (the one answering). */
  async revoke(id: string, keep?: net.Socket): Promise<boolean> {
    const ok = await this.o.devices.revoke(id);
    this.dropSockets(id, keep);
    if (ok) {
      this.o.log(`phone access: device ${id.slice(0, 8)} revoked`);
      this.o.onChange?.();
    }
    return ok;
  }

  async revokeAll(): Promise<number> {
    const n = await this.o.devices.revokeAll();
    for (const sock of this.deviceSockets.keys()) sock.destroy();
    this.deviceSockets.clear();
    this.o.log(`phone access: every device revoked (${n})`);
    this.o.onChange?.();
    return n;
  }

  /** Off from the computer app: the listener closes now; on again only through /cc. */
  async turnOff(): Promise<void> {
    await (this.o.saveConfig ?? saveConfig)({ phoneAccess: false });
    this.settle('off');
  }

  /** "Reset phone access": off, every device revoked, the CA and its keys deleted (a new CA next time). */
  async reset(): Promise<void> {
    await this.turnOff();
    await this.revokeAll();
    await removeTls(this.o.tlsDir);
    this.material = null;
    this.tlsCheckedAt = 0;
    this.o.onReset?.();
    this.o.log('phone access: reset (certificates and devices removed)');
    this.o.onChange?.();
  }

  /** True while the device holds the event stream (its app is open and visible: no push to it). */
  deviceStreaming(id: string): boolean {
    return (this.streams.get(id) ?? 0) > 0;
  }

  currentState(): PhoneState {
    return this.state;
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.closeListener();
  }
}
