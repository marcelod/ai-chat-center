import { describe, expect, it } from 'vitest';
import { COLD_CACHE_MIN_TOKENS, coldCacheTokens, DEFAULT_CACHE_TTL, type PromptCacheRecord } from '../../src/shared/promptCache.js';

// Cold prompt cache warning (backlog idea 26).
const T0 = Date.parse('2026-12-09T10:00:00Z');
const min = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const rec = (o: Partial<PromptCacheRecord> = {}): PromptCacheRecord => ({
  warm: true, observed: true, ttl: '1h', expiresAt: T0 + 60 * min, recacheTokens: 250_000, at: T0, ...o,
});

describe('coldCacheTokens: from the transcript', () => {
  const transcript = (o: { tokens?: number; ttl?: '5m' | '1h'; at?: number } = {}) => ({
    tokens: o.tokens ?? 250_000,
    lastActivityAt: iso(o.at ?? T0),
    ...(o.ttl ? { ttl: o.ttl } : {}),
  });
  it('1h TTL: warm within the hour, cold after it', () => {
    expect(coldCacheTokens({ transcript: transcript({ ttl: '1h' }), now: T0 + 59 * min })).toBeNull();
    expect(coldCacheTokens({ transcript: transcript({ ttl: '1h' }), now: T0 + 61 * min })).toBe(250_000);
  });
  it('5m TTL: cold after five minutes', () => {
    expect(coldCacheTokens({ transcript: transcript({ ttl: '5m' }), now: T0 + 4 * min })).toBeNull();
    expect(coldCacheTokens({ transcript: transcript({ ttl: '5m' }), now: T0 + 6 * min })).toBe(250_000);
  });
  it('no cache write seen: the default TTL (1 hour)', () => {
    expect(DEFAULT_CACHE_TTL).toBe('1h');
    expect(coldCacheTokens({ transcript: transcript(), now: T0 + 30 * min })).toBeNull();
    expect(coldCacheTokens({ transcript: transcript(), now: T0 + 61 * min })).toBe(250_000);
  });
  it('only above 100k tokens', () => {
    expect(coldCacheTokens({ transcript: transcript({ tokens: COLD_CACHE_MIN_TOKENS }), now: T0 + 2 * 60 * min })).toBeNull();
    expect(coldCacheTokens({ transcript: transcript({ tokens: COLD_CACHE_MIN_TOKENS + 1 }), now: T0 + 2 * 60 * min })).toBe(COLD_CACHE_MIN_TOKENS + 1);
  });
  it('unknown size: nothing; a size with no time: cold', () => {
    expect(coldCacheTokens({ transcript: { lastActivityAt: iso(T0) }, now: T0 + 2 * 60 * min })).toBeNull();
    expect(coldCacheTokens({ transcript: {}, now: T0 })).toBeNull();
    expect(coldCacheTokens({ now: T0 })).toBeNull();
    expect(coldCacheTokens({ transcript: { tokens: 300_000 }, now: T0 })).toBe(300_000);
  });
});

describe('coldCacheTokens: from the status line record', () => {
  it('warm until expiresAt; a warm record past it is cold (the status line did not run again)', () => {
    expect(coldCacheTokens({ record: rec(), now: T0 + 59 * min })).toBeNull();
    expect(coldCacheTokens({ record: rec(), now: T0 + 61 * min })).toBe(250_000);
  });
  it('cold record: its recache tokens, only above the threshold', () => {
    expect(coldCacheTokens({ record: rec({ warm: false, expiresAt: null }), now: T0 })).toBe(250_000);
    expect(coldCacheTokens({ record: rec({ warm: false, recacheTokens: 90_000 }), now: T0 })).toBeNull();
  });
  it('recache tokens unknown (right after a compaction): the transcript size', () => {
    const transcript = { tokens: 180_000, lastActivityAt: iso(T0) };
    expect(coldCacheTokens({ record: rec({ warm: false, recacheTokens: null }), transcript, now: T0 })).toBe(180_000);
    expect(coldCacheTokens({ record: rec({ warm: false, recacheTokens: null }), now: T0 })).toBeNull();
  });
  it('wins over the transcript when it knows the latest reply', () => {
    const transcript = { tokens: 400_000, lastActivityAt: iso(T0 - 2 * min), ttl: '5m' as const };
    // The transcript alone says cold (5 min passed); the record (1h) says warm.
    expect(coldCacheTokens({ transcript, now: T0 + 10 * min })).toBe(400_000);
    expect(coldCacheTokens({ record: rec(), transcript, now: T0 + 10 * min })).toBeNull();
  });
  it('a record older than the latest reply (usage turned off since) is ignored: the transcript decides', () => {
    const old = rec({ warm: true, at: T0, expiresAt: T0 + 5 * min, recacheTokens: 120_000 });
    const transcript = { tokens: 300_000, lastActivityAt: iso(T0 + 30 * min), ttl: '1h' as const };
    expect(coldCacheTokens({ record: old, transcript, now: T0 + 40 * min })).toBeNull(); // warm per the transcript
    expect(coldCacheTokens({ record: old, transcript, now: T0 + 91 * min })).toBe(300_000);
  });
  it('caching off (never observed): no warning', () => {
    expect(coldCacheTokens({ record: rec({ observed: false, warm: false }), transcript: { tokens: 300_000 }, now: T0 })).toBeNull();
  });
});
