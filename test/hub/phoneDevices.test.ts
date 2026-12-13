import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cleanName, DeviceStore, IDLE_LIMIT_MS, MAX_DEVICES, parseCredential, TOTAL_LIMIT_MS, TOUCH_EVERY_MS } from '../../src/hub/phone/devices.js';
import { tmpDir } from '../helpers/tmp.js';

const DAY = 86_400_000;

function store() {
  const clock = { t: Date.parse('2026-12-13T12:00:00Z') };
  const file = path.join(tmpDir(), 'devices.json');
  return { s: new DeviceStore({ file, now: () => clock.t }), clock, file };
}

describe('paired devices', () => {
  it('keeps only a hash of the secret, in a 0600 file; the credential works once given', async () => {
    const { s, file } = store();
    const { device, credential } = await s.create({ name: 'Pixel 8 (Chrome)', address: '192.168.1.40' });
    const parsed = parseCredential(credential)!;
    expect(parsed.id).toBe(device.id);
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain(parsed.secret);
    expect(raw).toContain(crypto.createHash('sha256').update(parsed.secret).digest('hex'));
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect((await s.verify(credential, '192.168.1.40'))?.id).toBe(device.id);
    expect(await s.verify(`${parsed.id}.${'A'.repeat(43)}`, '192.168.1.40')).toBeNull();
    expect(await s.verify('nonsense', '192.168.1.40')).toBeNull();
    expect(await s.verify(undefined, '192.168.1.40')).toBeNull();
    expect((await s.list())[0]).not.toHaveProperty('hash');
  });

  it('expires after 30 days without use and after 180 days in all; use moves the last use', async () => {
    const { s, clock } = store();
    const a = await s.create({ name: 'a', address: '192.168.1.2' });
    clock.t += IDLE_LIMIT_MS - DAY;
    expect(await s.verify(a.credential, '192.168.1.2')).not.toBeNull();
    clock.t += IDLE_LIMIT_MS - DAY;
    expect(await s.verify(a.credential, '192.168.1.2')).not.toBeNull(); // used a day ago: still valid
    clock.t += IDLE_LIMIT_MS + 1;
    expect(await s.verify(a.credential, '192.168.1.2')).toBeNull();
    const b = await s.create({ name: 'b', address: '192.168.1.3' });
    for (let used = 0; used < TOTAL_LIMIT_MS; used += 20 * DAY) {
      clock.t += 20 * DAY;
      if (used + 20 * DAY < TOTAL_LIMIT_MS) expect(await s.verify(b.credential, '192.168.1.3')).not.toBeNull();
    }
    expect(await s.verify(b.credential, '192.168.1.3')).toBeNull();
    expect(await s.list()).toEqual([]);
  });

  it('writes the last use at most once a minute', async () => {
    const { s, clock, file } = store();
    const a = await s.create({ name: 'a', address: '192.168.1.2' });
    const before = fs.statSync(file).mtimeMs;
    const m1 = fs.readFileSync(file, 'utf8');
    clock.t += 1000;
    await s.verify(a.credential, '192.168.1.2');
    expect(fs.readFileSync(file, 'utf8')).toBe(m1);
    clock.t += TOUCH_EVERY_MS;
    await s.verify(a.credential, '192.168.1.2');
    expect(fs.readFileSync(file, 'utf8')).not.toBe(m1);
    expect(fs.statSync(file).mtimeMs).toBeGreaterThanOrEqual(before);
  });

  it('revokes one or all at once; renewing gives a new secret and a new 180 days', async () => {
    const { s, clock } = store();
    const a = await s.create({ name: 'a', address: '192.168.1.2' });
    const b = await s.create({ name: 'b', address: '192.168.1.3' });
    expect(await s.revoke(a.device.id)).toBe(true);
    expect(await s.verify(a.credential, '192.168.1.2')).toBeNull();
    expect(await s.revoke(a.device.id)).toBe(false);
    clock.t += 20 * DAY;
    const renewed = await s.renew(b.device.id, '192.168.1.3');
    expect(renewed).not.toBeNull();
    expect(await s.verify(b.credential, '192.168.1.3')).toBeNull();
    // The new 180 days run from the renewal: 190 days after the first pairing it still works, used every 19 days.
    for (let i = 0; i < 9; i++) {
      clock.t += 19 * DAY;
      expect(await s.verify(renewed!, '192.168.1.3')).not.toBeNull();
    }
    const c = await s.create({ name: 'c', address: '192.168.1.4' });
    expect(await s.revokeAll()).toBe(2);
    expect(await s.verify(c.credential, '192.168.1.4')).toBeNull();
    expect(await s.renew(c.device.id, 'x')).toBeNull();
  });

  it('keeps at most 20 devices (the oldest goes) and cleans names', async () => {
    const { s } = store();
    const first = await s.create({ name: 'first', address: '192.168.1.2' });
    expect(first.removed).toEqual([]);
    const removed: string[] = [];
    for (let i = 0; i < MAX_DEVICES; i++) removed.push(...(await s.create({ name: `d${i}`, address: '192.168.1.2' })).removed);
    // The caller gets the ids it dropped, to close their open connections.
    expect(removed).toEqual([first.device.id]);
    const list = await s.list();
    expect(list).toHaveLength(MAX_DEVICES);
    expect(list.some((d) => d.id === first.device.id)).toBe(false);
    expect(cleanName('  Pixel\n\u0007 8  ')).toBe('Pixel 8');
    expect(cleanName('x'.repeat(100))).toHaveLength(40);
    expect(cleanName(42)).toBe('Phone');
  });

  it('keeps and drops a push subscription', async () => {
    const { s } = store();
    const a = await s.create({ name: 'a', address: '192.168.1.2' });
    await s.setPush(a.device.id, { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'p', auth: 'a' });
    expect((await s.list())[0].push).toBe(true);
    expect(await s.withPush()).toHaveLength(1);
    await s.setPush(a.device.id, null);
    expect(await s.withPush()).toHaveLength(0);
  });
});
