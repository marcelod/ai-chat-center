import { describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { encryptPayload, loadVapidKey, pushRequest, validSubscription, VAPID_SUBJECT, vapidJwt, vapidPublic } from '../../src/hub/phone/webpush.js';
import { createPushWatch, pushTitle } from '../../src/hub/phone/pushWatch.js';
import type { Device } from '../../src/hub/phone/devices.js';
import type { SessionView } from '../../src/shared/types.js';
import { tmpDir } from '../helpers/tmp.js';

// RFC 8291 Appendix A (also section 5).
const V = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
const b = (s: string) => Buffer.from(s, 'base64url');

/** What a browser does with a push (RFC 8291 from the user agent's side), to check our messages end to end. */
function decrypt(body: Buffer, uaPrivate: Buffer, auth: Buffer): Buffer {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const ct = body.subarray(21 + idlen);
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(uaPrivate);
  const uaPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(asPublic);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  expect(plain[plain.length - 1]).toBe(2);
  return plain.subarray(0, plain.length - 1);
}

describe('Web Push encryption (RFC 8291)', () => {
  it('reproduces the RFC test vector byte for byte', () => {
    const out = encryptPayload(Buffer.from(V.plaintext), { p256dh: V.uaPublic, auth: V.auth }, { asPrivate: b(V.asPrivate), salt: b(V.salt) });
    expect(out.toString('base64url')).toBe(V.body);
    expect(out.length).toBe(86 + V.plaintext.length + 1 + 16); // header, text, delimiter, tag (the RFC's Content-Length says 145)
  });

  it('a fresh message decrypts on the browser side, with a new key and salt each time', () => {
    const ua = crypto.createECDH('prime256v1');
    ua.generateKeys();
    const auth = crypto.randomBytes(16);
    const sub = { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
    const a = encryptPayload(Buffer.from('{"title":"x"}'), sub);
    const c = encryptPayload(Buffer.from('{"title":"x"}'), sub);
    expect(a.equals(c)).toBe(false);
    expect(decrypt(a, ua.getPrivateKey(), auth).toString()).toBe('{"title":"x"}');
    expect(decrypt(b(V.body), b(V.uaPrivate), b(V.auth)).toString()).toBe(V.plaintext);
  });
});

describe('VAPID (RFC 8292)', () => {
  it('signs an ES256 JWT for the push service origin, valid 12 hours, verifiable with the public key it sends', async () => {
    const key = await loadVapidKey(tmpDir());
    const jwt = vapidJwt('https://fcm.googleapis.com', key, Date.parse('2026-12-13T12:00:00Z'));
    const [h, p, s] = jwt.split('.');
    expect(JSON.parse(b(h).toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(b(p).toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: Date.parse('2026-12-14T00:00:00Z') / 1000, sub: VAPID_SUBJECT });
    const pub = vapidPublic(key);
    expect(b(pub)).toHaveLength(65);
    const jwk = { kty: 'EC', crv: 'P-256', x: b(pub).subarray(1, 33).toString('base64url'), y: b(pub).subarray(33).toString('base64url') };
    expect(crypto.verify('sha256', Buffer.from(`${h}.${p}`), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b(s))).toBe(true);
  });

  it('makes the key once, owner-only, and keeps it', async () => {
    const dir = tmpDir();
    const a = await loadVapidKey(dir);
    const c = await loadVapidKey(dir);
    expect(vapidPublic(a)).toBe(vapidPublic(c));
    if (process.platform !== 'win32') expect(fs.statSync(path.join(dir, 'vapid.key')).mode & 0o777).toBe(0o600);
  });

  it('builds the request with the vapid header, aes128gcm and a TTL', async () => {
    const key = await loadVapidKey(tmpDir());
    const ua = crypto.createECDH('prime256v1');
    ua.generateKeys();
    const auth = crypto.randomBytes(16);
    const r = pushRequest({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') }, { title: 't' }, key, Date.now());
    expect(r.headers.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
    expect(r.headers['Content-Encoding']).toBe('aes128gcm');
    expect(r.headers.TTL).toBe('3600');
    expect(JSON.parse(decrypt(r.body, ua.getPrivateKey(), auth).toString())).toEqual({ title: 't' });
  });
});

describe('push subscriptions', () => {
  const keys = { p256dh: V.uaPublic, auth: V.auth };
  it('accepts only the browsers push services over https', () => {
    for (const endpoint of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/QGx', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) {
      expect(validSubscription({ endpoint, keys })).toBe(true);
    }
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://192.168.1.1/x', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://user:pw@fcm.googleapis.com/x']) {
      expect(validSubscription({ endpoint, keys })).toBe(false);
    }
    expect(validSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'AAAA', auth: V.auth } })).toBe(false);
    // 65 bytes starting with 4, but not a point of P-256: refused (encrypting for it would always fail).
    const offCurve = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url');
    expect(validSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: offCurve, auth: V.auth } })).toBe(false);
    expect(validSubscription({ endpoint: 'https://fcm.googleapis.com/x' })).toBe(false);
  });
});

describe('push watch', () => {
  const view = (state: SessionView['state'], extra: Partial<SessionView> = {}) => ({ sessionId: 's1', name: 'A very long session name that goes past forty characters', cwd: '/x', state, pendingAppMessageIds: [], ...extra }) as SessionView;

  async function setup(o: { localPages?: number; streaming?: boolean } = {}) {
    const ua = crypto.createECDH('prime256v1');
    ua.generateKeys();
    const auth = crypto.randomBytes(16);
    const device: Device = { id: 'a'.repeat(32), name: 'p', createdAt: 0, lastSeenAt: 0, lastAddress: '', expiresAt: 1e15, hash: '0'.repeat(64), push: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } };
    const key = await loadVapidKey(tmpDir());
    let sessions = [view('busy')];
    const sent: Buffer[] = [];
    const setPush = vi.fn(async () => true);
    const status = { code: 201 };
    const w = createPushWatch({
      active: () => true,
      devices: { withPush: async () => [device], setPush },
      listSessions: async () => ({ connected: sessions }),
      localPages: () => o.localPages ?? 0,
      deviceStreaming: () => o.streaming ?? false,
      vapidKey: async () => key,
      send: async (r) => (sent.push(r.body), status.code),
      language: async () => 'pt-BR',
      log: () => {},
    });
    return { w, set: (s: SessionView[]) => (sessions = s), sent, open: (body: Buffer) => JSON.parse(decrypt(body, ua.getPrivateKey(), auth).toString()), setPush, status };
  }

  it('pushes the session name (cut to 40) and a fixed phrase when a turn ends; never conversation text', async () => {
    const { w, set, sent, open } = await setup();
    expect(await w.tick()).toBe(0); // baseline
    set([view('idle', { lastMessagePreview: 'secret text' } as Partial<SessionView>)]);
    expect(await w.tick()).toBe(1);
    const p = open(sent[0]);
    expect(p).toEqual({ title: pushTitle('A very long session name that goes past forty characters'), body: 'Terminou o turno', sid: 's1', tag: 'acc-session-s1' });
    expect([...p.title]).toHaveLength(40);
    expect(JSON.stringify(p)).not.toContain('secret');
  });

  it('stays quiet while a computer page is open or the phone app is open, and forgets a gone subscription', async () => {
    const quiet = await setup({ localPages: 1 });
    await quiet.w.tick();
    quiet.set([view('waiting', { waitingKind: 'question' })]);
    expect(await quiet.w.tick()).toBe(0);
    const open = await setup({ streaming: true });
    await open.w.tick();
    open.set([view('idle')]);
    expect(await open.w.tick()).toBe(0);
    const gone = await setup();
    await gone.w.tick();
    gone.status.code = 410;
    gone.set([view('idle')]);
    await gone.w.tick();
    expect(gone.setPush).toHaveBeenCalledWith('a'.repeat(32), null);
  });

  it('a device with a broken subscription is dropped; the others still get their push', async () => {
    const ua = crypto.createECDH('prime256v1');
    ua.generateKeys();
    const auth = crypto.randomBytes(16);
    const endpoint = 'https://fcm.googleapis.com/fcm/send/x';
    const good: Device = { id: 'b'.repeat(32), name: 'p', createdAt: 0, lastSeenAt: 0, lastAddress: '', expiresAt: 1e15, hash: '0'.repeat(64), push: { endpoint, p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } };
    // Saved before the curve check (0.11.0): a point off the curve, so encrypting for it throws.
    const bad: Device = { ...good, id: 'a'.repeat(32), push: { endpoint, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url'), auth: auth.toString('base64url') } };
    const third: Device = { ...good, id: 'c'.repeat(32) };
    const key = await loadVapidKey(tmpDir());
    let sessions = [view('busy')];
    const sent: string[] = [];
    const logs: string[] = [];
    const setPush = vi.fn(async () => true);
    const w = createPushWatch({
      active: () => true,
      devices: { withPush: async () => [bad, good, third], setPush },
      listSessions: async () => ({ connected: sessions }),
      localPages: () => 0,
      deviceStreaming: () => false,
      vapidKey: async () => key,
      // The third device's push service fails hard: the loop goes on.
      send: async (r) => {
        if (sent.length === 1) throw new Error(`boom ${r.url}`);
        sent.push(r.url);
        return 201;
      },
      language: async () => 'en',
      log: (m) => logs.push(m),
    });
    await w.tick();
    sessions = [view('idle')];
    expect(await w.tick()).toBe(1);
    expect(sent).toHaveLength(1);
    expect(setPush).toHaveBeenCalledWith('a'.repeat(32), null);
    expect(setPush).toHaveBeenCalledTimes(1);
    expect(logs.join('\n')).toContain('unusable');
    // No endpoint in the logs.
    expect(logs.join('\n')).not.toContain('fcm.googleapis.com');
  });
});
