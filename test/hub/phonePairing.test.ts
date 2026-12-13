import { describe, expect, it } from 'vitest';
import { createPhonePairing, MAX_PENDING_CODES, normalizeShort, PHONE_PAIR_TTL_MS, SHORT_ALPHABET } from '../../src/hub/phone/phonePairing.js';

describe('phone pairing codes', () => {
  it('issues a long and a short code, each good once, for 3 minutes', () => {
    const clock = { t: 1000 };
    const p = createPhonePairing(() => clock.t);
    const a = p.issue();
    expect(a.code).toMatch(/^[0-9a-f]{64}$/);
    expect(a.short).toHaveLength(8);
    for (const ch of a.short) expect(SHORT_ALPHABET).toContain(ch);
    expect(p.redeem(a.code)).toBe(true);
    expect(p.redeem(a.code)).toBe(false);
    expect(p.redeem(a.short)).toBe(false); // both forms are spent together
    const b = p.issue();
    expect(p.redeem(`${b.short.slice(0, 4).toLowerCase()}-${b.short.slice(4)}`)).toBe(true);
    const c = p.issue();
    clock.t += PHONE_PAIR_TTL_MS;
    expect(p.redeem(c.code)).toBe(false);
    expect(p.redeem('')).toBe(false);
    expect(p.redeem(42)).toBe(false);
    expect(normalizeShort('ab cd-ef gh')).toBe('ABCDEFGH');
  });

  it('keeps at most 3 codes pending (the oldest goes)', () => {
    const p = createPhonePairing();
    const first = p.issue();
    for (let i = 0; i < MAX_PENDING_CODES; i++) p.issue();
    expect(p.redeem(first.code)).toBe(false);
  });

  it('a request waits for the computer; allowed, the credential is handed out once; denied or late, never', async () => {
    const clock = { t: 0 };
    const p = createPhonePairing(() => clock.t);
    const r = p.request({ name: 'Pixel', address: '192.168.1.40' });
    expect(p.pending()).toEqual([expect.objectContaining({ id: r.id, name: 'Pixel', address: '192.168.1.40' })]);
    expect(p.status(r.id, r.poll)).toEqual({ state: 'pending' });
    expect(p.status(r.id, 'f'.repeat(64))).toEqual({ state: 'expired' });
    expect(await p.decide(r.id, true, async () => 'cred')).toBe(true);
    expect(await p.decide(r.id, true, async () => 'again')).toBe(false);
    expect(p.status(r.id, r.poll)).toEqual({ state: 'allowed', credential: 'cred' });
    expect(p.status(r.id, r.poll)).toEqual({ state: 'expired' });

    const d = p.request({ name: 'x', address: '192.168.1.41' });
    expect(await p.decide(d.id, false, async () => 'no')).toBe(true);
    expect(p.status(d.id, d.poll)).toEqual({ state: 'denied' });

    const late = p.request({ name: 'y', address: '192.168.1.42' });
    clock.t += PHONE_PAIR_TTL_MS;
    expect(await p.decide(late.id, true, async () => 'z')).toBe(false);
    expect(p.status(late.id, late.poll)).toEqual({ state: 'expired' });
  });
});
