import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { readJson, writeJsonAtomic } from '../../core/fsAtomic.js';

// Paired phones (spec 2026-12-13-phone-access, 3.2). Each device gets its own credential `<id>.<secret>`, handed to
// the phone once (an HttpOnly cookie); the hub keeps only SHA-256 of the secret. Valid 30 days without use and 180
// days in all; revoking deletes the record at once.

export const IDLE_LIMIT_MS = 30 * 86_400_000;
export const TOTAL_LIMIT_MS = 180 * 86_400_000;
/** `lastSeenAt` is written at most this often. */
export const TOUCH_EVERY_MS = 60_000;
export const MAX_DEVICES = 20;
export const MAX_NAME = 40;

const ID_RE = /^[0-9a-f]{32}$/;
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

/** A Web Push subscription of the device (round 3). */
export interface PushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface Device {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number;
  lastAddress: string;
  /** The end of the 180 days. */
  expiresAt: number;
  /** SHA-256 of the secret, hex. */
  hash: string;
  push?: PushSubscription;
}

/** What the computer app sees: never the hash nor the push endpoint. */
export interface DeviceView {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number;
  lastAddress: string;
  expiresAt: number;
  push: boolean;
}

const hashOf = (secret: string) => crypto.createHash('sha256').update(secret).digest('hex');

/** A device name from the phone, made safe to show: printable, one line, at most 40 characters. */
export function cleanName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.replace(/[\p{C}]/gu, ' ').replace(/\s+/g, ' ').trim() : '';
  return [...(s || 'Phone')].slice(0, MAX_NAME).join('');
}

/** Splits `<id>.<secret>`; null for anything else. */
export function parseCredential(raw: unknown): { id: string; secret: string } | null {
  if (typeof raw !== 'string') return null;
  const [id, secret, extra] = raw.split('.');
  if (extra !== undefined || !ID_RE.test(id ?? '') || !SECRET_RE.test(secret ?? '')) return null;
  return { id, secret };
}

export function isDeviceId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

export class DeviceStore {
  private cache: Device[] | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private o: { file: string; now?: () => number }) {}

  private now() {
    return (this.o.now ?? Date.now)();
  }

  /** Runs `fn` after every earlier change (one writer at a time). */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => {});
    return run;
  }

  private valid(d: Device, t: number): boolean {
    return t < d.expiresAt && t - d.lastSeenAt < IDLE_LIMIT_MS;
  }

  private async load(): Promise<Device[]> {
    if (this.cache) return this.cache;
    const raw = await readJson<{ devices?: unknown }>(this.o.file);
    const list = Array.isArray(raw?.devices) ? (raw!.devices as Device[]) : [];
    this.cache = list.filter((d) => d && isDeviceId(d.id) && typeof d.hash === 'string' && /^[0-9a-f]{64}$/.test(d.hash) && Number.isFinite(d.expiresAt) && Number.isFinite(d.lastSeenAt));
    return this.cache;
  }

  private async save(list: Device[]): Promise<void> {
    this.cache = list;
    if (list.length === 0) await fs.rm(this.o.file, { force: true });
    else await writeJsonAtomic(this.o.file, { devices: list });
  }

  /** The valid devices (expired ones are dropped). */
  async list(): Promise<DeviceView[]> {
    return this.serial(async () => {
      const t = this.now();
      const all = await this.load();
      const live = all.filter((d) => this.valid(d, t));
      if (live.length !== all.length) await this.save(live);
      return live.map((d) => ({ id: d.id, name: d.name, createdAt: d.createdAt, lastSeenAt: d.lastSeenAt, lastAddress: d.lastAddress, expiresAt: d.expiresAt, push: !!d.push }));
    });
  }

  async get(id: string): Promise<Device | null> {
    const t = this.now();
    const d = (await this.load()).find((x) => x.id === id);
    return d && this.valid(d, t) ? d : null;
  }

  /**
   * A new device and its credential (given once). The oldest device goes when there are already 20. `removed`: the
   * ids it dropped (expired ones and the oldest), whose open connections the caller closes.
   */
  async create(o: { name: unknown; address: string }): Promise<{ device: DeviceView; credential: string; removed: string[] }> {
    return this.serial(async () => {
      const t = this.now();
      const all = await this.load();
      const list = all.filter((d) => this.valid(d, t));
      while (list.length >= MAX_DEVICES) list.shift();
      const removed = all.filter((d) => !list.includes(d)).map((d) => d.id);
      const id = crypto.randomBytes(16).toString('hex');
      const secret = crypto.randomBytes(32).toString('base64url');
      const d: Device = { id, name: cleanName(o.name), createdAt: t, lastSeenAt: t, lastAddress: o.address, expiresAt: t + TOTAL_LIMIT_MS, hash: hashOf(secret) };
      await this.save([...list, d]);
      return { device: { id, name: d.name, createdAt: t, lastSeenAt: t, lastAddress: o.address, expiresAt: d.expiresAt, push: false }, credential: `${id}.${secret}`, removed };
    });
  }

  /**
   * A paired device that is still valid pairs again (spec decision 4: no new confirmation): a new secret and a new
   * 180 days, same id. Null when it is no longer valid.
   */
  async renew(id: string, address: string): Promise<string | null> {
    return this.serial(async () => {
      const t = this.now();
      const list = await this.load();
      const d = list.find((x) => x.id === id);
      if (!d || !this.valid(d, t)) return null;
      const secret = crypto.randomBytes(32).toString('base64url');
      const next = list.map((x) => (x.id === id ? { ...x, hash: hashOf(secret), createdAt: t, lastSeenAt: t, lastAddress: address, expiresAt: t + TOTAL_LIMIT_MS } : x));
      await this.save(next);
      return `${id}.${secret}`;
    });
  }

  /** The device a credential belongs to, if it is valid; moves its last use (at most once a minute). */
  async verify(credential: unknown, address: string): Promise<Device | null> {
    const c = parseCredential(credential);
    if (!c) return null;
    const t = this.now();
    const d = (await this.load()).find((x) => x.id === c.id);
    if (!d || !this.valid(d, t)) return null;
    if (!crypto.timingSafeEqual(Buffer.from(hashOf(c.secret), 'hex'), Buffer.from(d.hash, 'hex'))) return null;
    if (t - d.lastSeenAt >= TOUCH_EVERY_MS || d.lastAddress !== address) {
      await this.serial(async () => {
        const list = await this.load();
        await this.save(list.map((x) => (x.id === d.id ? { ...x, lastSeenAt: t, lastAddress: address } : x)));
      });
    }
    return d;
  }

  async revoke(id: string): Promise<boolean> {
    return this.serial(async () => {
      const list = await this.load();
      if (!list.some((d) => d.id === id)) return false;
      await this.save(list.filter((d) => d.id !== id));
      return true;
    });
  }

  async revokeAll(): Promise<number> {
    return this.serial(async () => {
      const n = (await this.load()).length;
      await this.save([]);
      return n;
    });
  }

  async setPush(id: string, push: PushSubscription | null): Promise<boolean> {
    return this.serial(async () => {
      const list = await this.load();
      if (!list.some((d) => d.id === id)) return false;
      await this.save(list.map((d) => (d.id !== id ? d : push ? { ...d, push } : (({ push: _p, ...rest }) => rest)(d))));
      return true;
    });
  }

  /** Every valid device with a push subscription. */
  async withPush(): Promise<Device[]> {
    const t = this.now();
    return (await this.load()).filter((d) => d.push && this.valid(d, t));
  }
}
