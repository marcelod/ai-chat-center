import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { compactWindowFrom, contextWindowFromStatusInput, getCompactWindow, getContextWindow, getEffort, getMode, getPromptCache, getSessionMeta, promptCacheFromStatusInput, recordSessionStatus, setContextWindow, setEffort, setMode, setPromptCache, shortModel } from '../../src/core/meta.js';
import { paths } from '../../src/core/paths.js';
import { tmpDir } from '../helpers/tmp.js';

beforeEach(() => {
  process.env.AI_CHAT_CENTER_HOME = tmpDir('acc-');
});

describe('meta', () => {
  it('sets and gets effort', async () => {
    expect(await getEffort('s1')).toBeNull();
    await setEffort('s1', 'high');
    expect(await getEffort('s1')).toBe('high');
    await setEffort('s1', 'low');
    expect(await getEffort('s1')).toBe('low');
  });
  it('ignores values that are not a short lowercase word', async () => {
    for (const bad of ['', 'High', 'a'.repeat(17), 'x y', '../x', 5, null, undefined, {}]) {
      await setEffort('s1', bad as never);
    }
    expect(await getEffort('s1')).toBeNull();
    expect(fs.existsSync(paths().metaFile('s1'))).toBe(false);
  });
  it('rejects an invalid session id', async () => {
    await expect(setEffort('../x', 'high')).rejects.toThrow();
  });
  it('does not trust a tampered file', async () => {
    fs.mkdirSync(paths().home, { recursive: true });
    fs.mkdirSync(paths().metaFile('s1').replace(/s1\.json$/, ''), { recursive: true });
    fs.writeFileSync(paths().metaFile('s1'), JSON.stringify({ effort: '<b>' }));
    expect(await getEffort('s1')).toBeNull();
  });
});

describe('meta: permission mode', () => {
  it('sets and gets the mode, keeping the effort', async () => {
    await setEffort('s1', 'high');
    expect(await getMode('s1')).toBeNull();
    await setMode('s1', 'auto');
    await setMode('s1', 'acceptEdits');
    expect(await getMode('s1')).toBe('acceptEdits');
    expect(await getEffort('s1')).toBe('high');
    await setEffort('s1', 'low');
    expect(await getMode('s1')).toBe('acceptEdits');
  });
  it('ignores values that are not a short word of letters', async () => {
    for (const bad of ['', 'a'.repeat(25), 'x y', '../x', '<b>', 5, null, undefined, {}]) {
      await setMode('s1', bad as never);
    }
    expect(await getMode('s1')).toBeNull();
    expect(fs.existsSync(paths().metaFile('s1'))).toBe(false);
  });
  it('does not trust a tampered file', async () => {
    fs.mkdirSync(paths().metaFile('s1').replace(/s1\.json$/, ''), { recursive: true });
    fs.writeFileSync(paths().metaFile('s1'), JSON.stringify({ mode: 'plan<b>' }));
    expect(await getMode('s1')).toBeNull();
    fs.writeFileSync(paths().metaFile('s1'), JSON.stringify('plan'));
    expect(await getMode('s1')).toBeNull();
    await setMode('s1', 'plan');
    expect(await getMode('s1')).toBe('plan');
  });
});

describe('meta: context window size', () => {
  it('sets and gets the size, keeping the other fields', async () => {
    await setEffort('s1', 'high');
    expect(await getContextWindow('s1')).toBeNull();
    await setContextWindow('s1', 1_000_000);
    expect(await getContextWindow('s1')).toBe(1_000_000);
    expect(await getEffort('s1')).toBe('high');
  });
  it('ignores sizes that are not a plausible whole number of tokens', async () => {
    for (const bad of [0, -5, 1.5, 999, 200_000_000, NaN, '200000', null]) {
      await setContextWindow('s1', bad as never);
    }
    expect(await getContextWindow('s1')).toBeNull();
    expect(fs.existsSync(paths().metaFile('s1'))).toBe(false);
  });
  it('records the auto-compact window with the size, only when it fits in the window', async () => {
    await setContextWindow('s1', 1_000_000, 400_000);
    expect(await getCompactWindow('s1')).toBe(400_000);
    await setContextWindow('s1', 1_000_000);
    expect(await getCompactWindow('s1')).toBe(400_000); // kept when this input did not carry one
    await setContextWindow('s1', 200_000, 400_000);
    expect(await getContextWindow('s1')).toBe(200_000);
    expect(await getCompactWindow('s1')).toBe(400_000);
  });
  it('does not trust a tampered file', async () => {
    fs.mkdirSync(paths().metaFile('s1').replace(/s1\.json$/, ''), { recursive: true });
    fs.writeFileSync(paths().metaFile('s1'), JSON.stringify({ contextWindow: '1000000' }));
    expect(await getContextWindow('s1')).toBeNull();
  });
});

describe('contextWindowFromStatusInput', () => {
  it('reads the session id and context_window.context_window_size', () => {
    expect(contextWindowFromStatusInput({ session_id: 'abc-1', context_window: { context_window_size: 1_000_000, used_percentage: 8 } }))
      .toEqual({ sessionId: 'abc-1', size: 1_000_000 });
  });
  it('derives the auto-compact window from used_percentage and the tokens in use', () => {
    const cw = (used_percentage: number, tokens: number) => ({
      context_window_size: 1_000_000,
      used_percentage,
      current_usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: tokens - 2, output_tokens: 300 },
    });
    expect(contextWindowFromStatusInput({ session_id: 'abc', context_window: cw(63.5, 254_000) })).toEqual({ sessionId: 'abc', size: 1_000_000, compact: 400_000 });
    expect(compactWindowFrom(cw(25.4, 254_000), 1_000_000)).toBe(1_000_000); // within 3% of the window: auto-compact off
    expect(compactWindowFrom(cw(3, 30_000), 1_000_000)).toBeUndefined(); // too rough below 5%
    expect(compactWindowFrom({ used_percentage: 50, total_input_tokens: 100_000 }, 1_000_000)).toBe(200_000);
    expect(compactWindowFrom({ used_percentage: 'x', total_input_tokens: 100_000 }, 1_000_000)).toBeUndefined();
    expect(compactWindowFrom({ used_percentage: 10, total_input_tokens: 500_000 }, 1_000_000)).toBeUndefined(); // over the window
  });
  it('is null without a valid session id or size', () => {
    for (const input of [null, 'x', {}, { session_id: 'abc' }, { session_id: '../x', context_window: { context_window_size: 200_000 } },
      { session_id: 'abc', context_window: { context_window_size: '200000' } }, { session_id: 'abc', context_window: { context_window_size: 5 } },
      { context_window: { context_window_size: 200_000 } }]) {
      expect(contextWindowFromStatusInput(input)).toBeNull();
    }
  });
});

// Cold prompt cache warning (backlog idea 26): the status line's `prompt_cache` (Claude Code 2.1.251 and later).
describe('promptCacheFromStatusInput', () => {
  const input = (pc: unknown) => ({ session_id: 'abc-1', prompt_cache: pc });
  it('keeps warm, ttl, expires_at (seconds -> ms), recache tokens and caching_observed, with the time of the record', () => {
    const pc = { warm: true, caching_observed: true, ttl: '1h', expires_at: 1738429200, requests: 14, misses: 2, hit_ratio: 0.91, recache_tokens_if_cold: 245_000 };
    expect(promptCacheFromStatusInput(input(pc), 1_000)).toEqual({
      sessionId: 'abc-1',
      record: { warm: true, observed: true, ttl: '1h', expiresAt: 1738429200_000, recacheTokens: 245_000, at: 1_000 },
    });
  });
  it('null fields (right after a compaction, no cache tokens) stay null; a missing caching_observed counts as on', () => {
    expect(promptCacheFromStatusInput(input({ warm: false, ttl: '5m', expires_at: null, recache_tokens_if_cold: null }), 5)).toEqual({
      sessionId: 'abc-1',
      record: { warm: false, observed: true, ttl: '5m', expiresAt: null, recacheTokens: null, at: 5 },
    });
    expect(promptCacheFromStatusInput(input({ warm: false, caching_observed: false }), 5)?.record.observed).toBe(false);
  });
  it('is null without prompt_cache (older Claude Code, before the first reply), a valid warm flag or a valid session id', () => {
    for (const bad of [null, 'x', {}, { session_id: 'abc' }, input(null), input('warm'), input({ ttl: '1h' }), input({ warm: 'yes' }),
      { session_id: '../x', prompt_cache: { warm: true } }]) {
      expect(promptCacheFromStatusInput(bad)).toBeNull();
    }
  });
  it('drops implausible values instead of the record', () => {
    const r = promptCacheFromStatusInput(input({ warm: true, ttl: '2h', expires_at: 'soon', recache_tokens_if_cold: -4 }), 9);
    expect(r?.record).toEqual({ warm: true, observed: true, ttl: null, expiresAt: null, recacheTokens: null, at: 9 });
  });
});

describe('meta: prompt cache', () => {
  const rec = { warm: true, observed: true, ttl: '1h' as const, expiresAt: 2_000_000, recacheTokens: 150_000, at: 1_000 };
  it('sets and gets it, keeping the other fields; an unchanged state is not rewritten (its time stays)', async () => {
    await setContextWindow('s1', 1_000_000);
    await setPromptCache('s1', rec);
    expect(await getPromptCache('s1')).toEqual(rec);
    expect(await getContextWindow('s1')).toBe(1_000_000);
    await setPromptCache('s1', { ...rec, at: 5_000 });
    expect((await getPromptCache('s1'))?.at).toBe(1_000);
    await setPromptCache('s1', { ...rec, expiresAt: 3_000_000, at: 5_000 });
    expect(await getPromptCache('s1')).toEqual({ ...rec, expiresAt: 3_000_000, at: 5_000 });
    expect((await getSessionMeta('s1')).promptCache).toEqual({ ...rec, expiresAt: 3_000_000, at: 5_000 });
  });
  it('does not trust a tampered file', async () => {
    fs.mkdirSync(paths().metaFile('s1').replace(/s1\.json$/, ''), { recursive: true });
    for (const bad of [{ ...rec, warm: 'true' }, { ...rec, at: 0 }, { ...rec, ttl: '1d' }, { ...rec, recacheTokens: 1.5 }, { ...rec, expiresAt: 'x' }, { ...rec, observed: undefined }, 'x']) {
      fs.writeFileSync(paths().metaFile('s1'), JSON.stringify({ promptCache: bad }));
      expect(await getPromptCache('s1')).toBeNull();
    }
  });
});

describe('recordSessionStatus (the status line wrapper)', () => {
  const input = {
    session_id: 's1',
    context_window: { context_window_size: 1_000_000 },
    prompt_cache: { warm: true, ttl: '1h', expires_at: 2_000, recache_tokens_if_cold: 300_000 },
  };
  it('records the window and the prompt cache of a session the app knows', async () => {
    await recordSessionStatus(input, async () => true, 7);
    expect(await getContextWindow('s1')).toBe(1_000_000);
    expect(await getPromptCache('s1')).toEqual({ warm: true, observed: true, ttl: '1h', expiresAt: 2_000_000, recacheTokens: 300_000, at: 7 });
  });
  it('the prompt cache alone (no window in the input) is recorded too', async () => {
    await recordSessionStatus({ session_id: 's1', prompt_cache: input.prompt_cache }, async () => true, 7);
    expect((await getPromptCache('s1'))?.recacheTokens).toBe(300_000);
    expect(await getContextWindow('s1')).toBeNull();
  });
  it('writes nothing for a session never connected to the app', async () => {
    await recordSessionStatus(input, async () => null, 7);
    expect(fs.existsSync(paths().metaFile('s1'))).toBe(false);
  });
});

describe('shortModel', () => {
  it('shortens known families', () => {
    expect(shortModel('claude-opus-5-5')).toBe('Opus 5.5');
    expect(shortModel('claude-sonnet-5-5')).toBe('Sonnet 5.5');
    expect(shortModel('claude-haiku-5-5')).toBe('Haiku 5.5');
    expect(shortModel('claude-fable-5-2')).toBe('Fable 5.2');
    expect(shortModel('claude-opus-4-1-20250805')).toBe('Opus 4.1');
    expect(shortModel('claude-opus-4-20250514')).toBe('Opus 4');
    expect(shortModel('claude-opus-5')).toBe('Opus 5');
  });
  it('leaves unknown ids as they came', () => {
    expect(shortModel('gpt-x')).toBe('gpt-x');
    expect(shortModel('claude-weird-1')).toBe('claude-weird-1');
  });
});
