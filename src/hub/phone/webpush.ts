import crypto, { type KeyObject } from 'node:crypto';
import fs from 'node:fs/promises';
import https from 'node:https';
import path from 'node:path';
import { writeFileAtomic } from '../../core/fsAtomic.js';
import { publicPoint } from './x509.js';

// Web Push sent straight from the hub (spec 2026-12-13-phone-access, 3.8): the hub is its own "application server".
// RFC 8291 message encryption (aes128gcm, RFC 8188) and RFC 8292 VAPID, on node:crypto only. The push services
// (Google, Apple, Mozilla, Microsoft) see that a push went to the phone, when and its size, never its content.

/** Only the browsers' push services: a device cannot make the hub post anywhere else. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
/** A record size large enough for any payload the hub sends (one record). */
const RS = 4096;
const MAX_PAYLOAD = 3000;
/** Who to reach about these pushes (RFC 8292 `sub`): the project's page, nothing about the user. */
export const VAPID_SUBJECT = 'https://github.com/marcelod/ai-chat-center';

const b64 = (s: string) => Buffer.from(s, 'base64url');

export function validSubscription(v: unknown): v is { endpoint: string; keys: { p256dh: string; auth: string } } {
  if (!v || typeof v !== 'object') return false;
  const { endpoint, keys } = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== 'string' || endpoint.length > 1024 || !keys || typeof keys !== 'object') return false;
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.port !== '' || u.username || u.password || !PUSH_HOSTS.some((re) => re.test(u.hostname))) return false;
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' || !/^[A-Za-z0-9_-]+=*$/.test(keys.p256dh) || !/^[A-Za-z0-9_-]+=*$/.test(keys.auth)) return false;
  const p = b64(keys.p256dh);
  return p.length === 65 && p[0] === 4 && b64(keys.auth).length === 16 && onCurve(p);
}

/** True when `point` (uncompressed) is a point of P-256: one off the curve would make every encryption fail. */
export function onCurve(point: Buffer): boolean {
  try {
    crypto.ECDH.convertKey(point, 'prime256v1');
    return true;
  } catch {
    return false;
  }
}

const hmac = (key: Buffer, data: Buffer) => crypto.createHmac('sha256', key).update(data).digest();

/**
 * RFC 8291: the payload encrypted for one subscription, as the request body (one aes128gcm record). `asPrivate` and
 * `salt` are for the RFC's test vectors; by default both are new for every message.
 */
export function encryptPayload(payload: Buffer, sub: { p256dh: string; auth: string }, o: { asPrivate?: Buffer; salt?: Buffer } = {}): Buffer {
  const uaPublic = b64(sub.p256dh);
  const authSecret = b64(sub.auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (o.asPrivate) ecdh.setPrivateKey(o.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const salt = o.salt ?? crypto.randomBytes(16);
  // HKDF with one block each, as written in RFC 8291 section 3.4.
  const prkKey = hmac(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  // The last (only) record ends with the 0x02 delimiter and no padding.
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RS, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, body]);
}

/** RFC 8292: the ES256 JWT for the push service at `audience`, valid 12 hours. */
export function vapidJwt(audience: string, key: KeyObject, now: number): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: VAPID_SUBJECT })}`;
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  return `${unsigned}.${sig.toString('base64url')}`;
}

/** The VAPID public key as the browser takes it (`applicationServerKey`): the uncompressed point, base64url. */
export const vapidPublic = (key: KeyObject): string => publicPoint(key).toString('base64url');

/** The hub's VAPID key, made once (0600, next to the certificates; "Reset phone access" deletes it too). */
export async function loadVapidKey(tlsDir: string): Promise<KeyObject> {
  const file = path.join(tlsDir, 'vapid.key');
  try {
    return crypto.createPrivateKey(await fs.readFile(file, 'utf8'));
  } catch {
    const key = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;
    await writeFileAtomic(file, key.export({ type: 'pkcs8', format: 'pem' }) as string);
    return key;
  }
}

export interface PushRequest {
  url: string;
  headers: Record<string, string>;
  body: Buffer;
}

/** The whole request for one push (exported for tests). */
export function pushRequest(sub: { endpoint: string; p256dh: string; auth: string }, payload: unknown, key: KeyObject, now: number): PushRequest {
  const data = Buffer.from(JSON.stringify(payload));
  if (data.length > MAX_PAYLOAD) throw new Error('push payload too large');
  const body = encryptPayload(data, sub);
  const audience = new URL(sub.endpoint).origin;
  return {
    url: sub.endpoint,
    headers: {
      Authorization: `vapid t=${vapidJwt(audience, key, now)}, k=${vapidPublic(key)}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(body.length),
      TTL: '3600',
      Urgency: 'high',
    },
    body,
  };
}

export type PushSender = (r: PushRequest) => Promise<number>;

/** Posts one push; resolves to the HTTP status (0: no answer). Never follows redirects. */
export const httpsSender: PushSender = (r) =>
  new Promise((resolve) => {
    const req = https.request(r.url, { method: 'POST', headers: r.headers, timeout: 15_000 }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(0));
    req.end(r.body);
  });
