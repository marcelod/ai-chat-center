import { describe, expect, it } from 'vitest';
import { compactLimit, contextWindowSize } from '../../src/shared/context.js';

describe('contextWindowSize', () => {
  it('uses the size Claude Code reported to the status line', () => {
    expect(contextWindowSize('claude-opus-5-5', 50_000, 1_000_000)).toEqual({ size: 1_000_000, exact: true });
    expect(contextWindowSize(undefined, 50_000, 200_000)).toEqual({ size: 200_000, exact: true });
  });
  it('without it: 1M for a model id that says so, 200k otherwise', () => {
    expect(contextWindowSize('claude-opus-5-5[1m]', 50_000)).toEqual({ size: 1_000_000, exact: false });
    expect(contextWindowSize('claude-sonnet-5-5-1m', 50_000)).toEqual({ size: 1_000_000, exact: false });
    expect(contextWindowSize('claude-opus-4-6[1m]', 50_000)).toEqual({ size: 1_000_000, exact: false });
    expect(contextWindowSize('claude-opus-4-6', 50_000)).toEqual({ size: 200_000, exact: false });
    expect(contextWindowSize(undefined, 50_000)).toEqual({ size: 200_000, exact: false });
  });
  it('without it: 1M for the models that have it by default, whatever form the id takes', () => {
    for (const id of [
      'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2',
      'claude-fable-5-1', 'claude-fable-5', 'claude-opus-5', 'claude-sonnet-5', 'claude-opus-4-8', 'claude-opus-4-7',
      'claude-opus-5-6-20261221', 'claude-opus-5-6@20261221', 'claude-sonnet-5-20260601', 'global.anthropic.claude-opus-5-6',
      'us.anthropic.claude-sonnet-5-6-20261221-v1:0', 'anthropic/claude-opus-4-8',
      'Opus 5.6', 'Sonnet 5.6', 'Fable 5', // the name `/model` prints, until the next reply
    ]) {
      expect([id, contextWindowSize(id, 100_000)]).toEqual([id, { size: 1_000_000, exact: false }]);
    }
  });
  it('without it: 200k for older models and for any model not in the list', () => {
    for (const id of [
      'claude-opus-4-6', 'claude-opus-4-5', 'claude-sonnet-4-6', 'claude-sonnet-4-5-20250929', 'claude-haiku-4-5-20251001', 'anthropic.claude-opus-4-6-v1',
      'claude-opus-5-9', 'claude-opus-5-60', 'claude-opus-6', 'claude-haiku-5', 'claude-new-5-6', 'my-opus-5-6', 'gpt-5-6', 'Opus 4.6', 'Haiku 4.5', 'opus', '<synthetic>', '',
    ]) {
      expect([id, contextWindowSize(id, 100_000)]).toEqual([id, { size: 200_000, exact: false }]);
    }
  });
  it('the reported size wins over the list (1M turned off with CLAUDE_CODE_DISABLE_1M_CONTEXT, say)', () => {
    expect(contextWindowSize('claude-opus-5-6', 100_000, 200_000)).toEqual({ size: 200_000, exact: true });
    expect(contextWindowSize('claude-opus-5-6', 100_000, 1_000_000)).toEqual({ size: 1_000_000, exact: true });
  });
  it('a context already larger than 200k means the 1M window', () => {
    expect(contextWindowSize('claude-opus-4-6', 247_217)).toEqual({ size: 1_000_000, exact: false });
  });
  it('ignores a reported size that is unusable or smaller than what is in use (stale after a model switch)', () => {
    for (const bad of [0, -1, NaN, 1.5, 999, 200_000_000, null]) {
      expect(contextWindowSize('claude-opus-4-6', 1000, bad as number)).toEqual({ size: 200_000, exact: false });
    }
    expect(contextWindowSize('claude-opus-4-6', 300_000, 200_000)).toEqual({ size: 1_000_000, exact: false });
  });
});

describe('compactLimit', () => {
  it('uses the auto-compact window from the status line when it fits', () => {
    expect(compactLimit(1_000_000, 254_000, 400_000)).toEqual({ limit: 400_000, exact: true });
    expect(compactLimit(1_000_000, 254_000, 1_000_000)).toEqual({ limit: 1_000_000, exact: true });
  });
  it('without it: 400k on a 1M window still under it, else the window', () => {
    expect(compactLimit(1_000_000, 254_000)).toEqual({ limit: 400_000, exact: false });
    expect(compactLimit(1_000_000, 450_000)).toEqual({ limit: 1_000_000, exact: false });
    expect(compactLimit(200_000, 120_000)).toEqual({ limit: 200_000, exact: false });
  });
  it('ignores a recorded window that is unusable, over the window or under what is in use', () => {
    expect(compactLimit(1_000_000, 254_000, 2_000_000)).toEqual({ limit: 400_000, exact: false });
    expect(compactLimit(1_000_000, 254_000, 200_000)).toEqual({ limit: 400_000, exact: false });
    expect(compactLimit(200_000, 120_000, null)).toEqual({ limit: 200_000, exact: false });
  });
});
