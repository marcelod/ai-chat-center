import crypto from 'node:crypto';

// Pairing a phone (spec 2026-12-13-phone-access, 3.6): the computer app shows a QR with a one-time code (32 random
// bytes) and a short code to type (8 characters), both valid 3 minutes and spent on first use. The phone trades a
// code for a pairing request; the computer allows or denies it (only the first pairing of a device: a device still
// valid pairs again without asking), and the phone collects its credential once. Memory only.

export const PHONE_PAIR_TTL_MS = 3 * 60_000;
export const MAX_PENDING_CODES = 3;
export const MAX_PENDING_REQUESTS = 5;
/** No ambiguous characters (0/O, 1/I/L). */
export const SHORT_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_RE = /^[0-9a-f]{64}$/;
const ID_RE = /^[0-9a-f]{32}$/;

export interface IssuedCode {
  code: string;
  short: string;
  expiresAt: number;
}

export interface PairRequest {
  id: string;
  name: string;
  address: string;
  createdAt: number;
  expiresAt: number;
}

type RequestState = PairRequest & { poll: string; state: 'pending' | 'allowed' | 'denied'; credential?: string };

export type PairStatus = { state: 'pending' } | { state: 'denied' } | { state: 'expired' } | { state: 'allowed'; credential: string };

/** `ABCD-EFGH` or `abcdefgh` as `ABCDEFGH`. */
export const normalizeShort = (s: string): string => s.toUpperCase().replace(/[\s-]/g, '');

function shortCode(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += SHORT_ALPHABET[crypto.randomInt(SHORT_ALPHABET.length)];
  return s;
}

const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createPhonePairing(now: () => number = Date.now) {
  const codes: IssuedCode[] = []; // oldest first
  const requests = new Map<string, RequestState>();

  const prune = () => {
    const t = now();
    for (let i = codes.length - 1; i >= 0; i--) if (codes[i].expiresAt <= t) codes.splice(i, 1);
    for (const [id, r] of requests) if (r.expiresAt <= t) requests.delete(id);
  };

  return {
    issue(): IssuedCode {
      prune();
      while (codes.length >= MAX_PENDING_CODES) codes.shift();
      const c = { code: crypto.randomBytes(32).toString('hex'), short: shortCode(), expiresAt: now() + PHONE_PAIR_TTL_MS };
      codes.push(c);
      return { ...c };
    },
    /** True (and the code is spent, both forms) when `given` is a pending long or short code. */
    redeem(given: unknown): boolean {
      prune();
      if (typeof given !== 'string') return false;
      const long = given.toLowerCase();
      const short = normalizeShort(given);
      const isLong = CODE_RE.test(long);
      if (!isLong && short.length !== 8) return false;
      let hit = -1;
      // Every pending code compared, in constant time each, without stopping at the first match.
      codes.forEach((c, i) => {
        if (isLong ? same(long, c.code) : same(short, c.short)) hit = i;
      });
      if (hit < 0) return false;
      codes.splice(hit, 1);
      return true;
    },
    /** A pairing request waiting for the computer; `poll` is what the phone shows to collect the answer. */
    request(o: { name: string; address: string }): { id: string; poll: string } {
      prune();
      const pendingNow = [...requests.values()].filter((r) => r.state === 'pending');
      if (pendingNow.length >= MAX_PENDING_REQUESTS) requests.delete(pendingNow[0].id);
      const t = now();
      const r: RequestState = { id: crypto.randomBytes(16).toString('hex'), poll: crypto.randomBytes(32).toString('hex'), name: o.name, address: o.address, createdAt: t, expiresAt: t + PHONE_PAIR_TTL_MS, state: 'pending' };
      requests.set(r.id, r);
      return { id: r.id, poll: r.poll };
    },
    /** The requests the computer still has to answer. */
    pending(): PairRequest[] {
      prune();
      return [...requests.values()].filter((r) => r.state === 'pending').map(({ id, name, address, createdAt, expiresAt }) => ({ id, name, address, createdAt, expiresAt }));
    },
    /** The computer's answer. `allow` makes the device and returns its credential. False: no such pending request. */
    async decide(id: string, allow: boolean, makeDevice: (r: PairRequest) => Promise<string>): Promise<boolean> {
      prune();
      const r = ID_RE.test(id) ? requests.get(id) : undefined;
      if (!r || r.state !== 'pending') return false;
      if (!allow) {
        r.state = 'denied';
        return true;
      }
      r.credential = await makeDevice(r);
      r.state = 'allowed';
      // The phone has another 3 minutes to collect it.
      r.expiresAt = now() + PHONE_PAIR_TTL_MS;
      return true;
    },
    /** What the phone learns about its request; an allowed credential is handed out once. */
    status(id: unknown, poll: unknown): PairStatus {
      prune();
      const r = typeof id === 'string' && ID_RE.test(id) ? requests.get(id) : undefined;
      if (!r || typeof poll !== 'string' || !same(poll, r.poll)) return { state: 'expired' };
      if (r.state === 'pending') return { state: 'pending' };
      requests.delete(r.id);
      if (r.state === 'denied') return { state: 'denied' };
      return { state: 'allowed', credential: r.credential! };
    },
    /** Phone access off or reset: nothing pending survives. */
    clear() {
      codes.length = 0;
      requests.clear();
    },
  };
}

export type PhonePairing = ReturnType<typeof createPhonePairing>;
