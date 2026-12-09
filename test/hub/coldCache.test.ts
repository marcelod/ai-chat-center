import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ClaudeCodeProvider } from '../../src/hub/provider.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import type { LiveSession } from '../../src/shared/types.js';
import { register, markDisconnected } from '../../src/core/registry.js';
import { setBusy } from '../../src/core/busy.js';
import { setPromptCache } from '../../src/core/meta.js';
import { tmpDir } from '../helpers/tmp.js';

// Cold prompt cache warning (backlog idea 26): SessionView.coldCache for an idle or ended session.

let transcript: string;
beforeEach(() => {
  const dir = tmpDir('acc-');
  process.env.AI_CHAT_CENTER_HOME = dir;
  transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, '');
});

const live = (o: Partial<LiveSession> = {}): LiveSession => ({
  pid: 1, cwd: '/home/u/proj', kind: 'interactive', sessionId: 's1', name: 'nm', status: 'idle', ...o,
});
const reg = () => register({ sessionId: 's1', transcriptPath: transcript, cwd: '/home/u/proj', pid: 1, version: VERSION, protocol: PROTOCOL });

const T = Date.parse('2026-12-09T10:00:00Z');
const min = 60_000;
const reply = (uuid: string, at: number, tokens: number, ttl: '5m' | '1h' = '1h') =>
  JSON.stringify({
    type: 'assistant', uuid, timestamp: new Date(at).toISOString(),
    message: {
      role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'x' }],
      usage: {
        input_tokens: 2, cache_read_input_tokens: tokens - 502, cache_creation_input_tokens: 500,
        cache_creation: { ephemeral_5m_input_tokens: ttl === '5m' ? 500 : 0, ephemeral_1h_input_tokens: ttl === '1h' ? 500 : 0 },
      },
    },
  }) + '\n';
const provider = (now: () => number, list: LiveSession[] = [live()]) => new ClaudeCodeProvider(async () => list, { now, isAlive: () => true });

describe('provider: cold prompt cache', () => {
  it('an idle session past its cache lifetime (1h), above 100k: the tokens; within it, nothing', async () => {
    await reg();
    fs.appendFileSync(transcript, reply('a1', T, 250_000));
    let now = T + 30 * min;
    const p = provider(() => now);
    expect((await p.listSessions()).connected[0].coldCache).toBeUndefined();
    now = T + 61 * min;
    expect((await p.listSessions()).connected[0].coldCache).toEqual({ tokens: 250_000 });
  });

  it('5-minute cache: cold after 5 minutes; a context under 100k never warns', async () => {
    await reg();
    fs.appendFileSync(transcript, reply('a1', T, 90_000, '5m'));
    const p = provider(() => T + 10 * min);
    expect((await p.listSessions()).connected[0].coldCache).toBeUndefined();
    fs.appendFileSync(transcript, reply('a2', T, 120_000, '5m'));
    await p.poll(); // reads the new reply
    expect((await p.listSessions()).connected[0].coldCache).toEqual({ tokens: 120_000 });
  });

  it('going cold changes the list signature: poll reports it', async () => {
    await reg();
    fs.appendFileSync(transcript, reply('a1', T, 250_000));
    let now = T + 59 * min;
    const p = provider(() => now);
    await p.poll();
    expect((await p.poll()).map((c) => c.type)).toEqual([]);
    now = T + 61 * min;
    expect((await p.poll()).map((c) => c.type)).toContain('sessions');
  });

  it('not while the session works', async () => {
    await reg();
    await setBusy('s1');
    fs.appendFileSync(transcript, reply('a1', T, 250_000));
    const v = (await provider(() => T + 2 * 60 * min, [live({ status: 'busy' })]).listSessions()).connected[0];
    expect(v.state).toBe('busy');
    expect(v.coldCache).toBeUndefined();
  });

  it('an ended conversation: from the end of its transcript, and right after it ended under a running hub', async () => {
    await reg();
    fs.appendFileSync(transcript, reply('a1', T, 300_000));
    let now = T + 10 * min;
    const p = provider(() => now);
    await p.poll();
    await markDisconnected('s1', 'off');
    await p.poll(); // evicts the reader
    now = T + 2 * 60 * min;
    expect((await p.listSessions()).connected[0].coldCache).toEqual({ tokens: 300_000 });
    const v = (await new ClaudeCodeProvider(async () => [], { now: () => now, isAlive: () => false }).listSessions()).connected[0];
    expect(v.state).toBe('disconnected');
    expect(v.coldCache).toEqual({ tokens: 300_000 });
  });

  it('the status line record wins while it knows the latest reply; its recache tokens are shown', async () => {
    await reg();
    fs.appendFileSync(transcript, reply('a1', T, 250_000, '5m'));
    await setPromptCache('s1', { warm: true, observed: true, ttl: '1h', expiresAt: T + 60 * min, recacheTokens: 240_000, at: T });
    let now = T + 30 * min; // the transcript alone (5m) would say cold
    const p = provider(() => now);
    expect((await p.listSessions()).connected[0].coldCache).toBeUndefined();
    now = T + 61 * min; // a warm record whose expiry passed is cold
    expect((await p.listSessions()).connected[0].coldCache).toEqual({ tokens: 240_000 });
  });

  it('after a compaction: the size it left, not the size before it', async () => {
    const boundary = (uuid: string, at: number, post: number) =>
      JSON.stringify({ type: 'system', subtype: 'compact_boundary', uuid, timestamp: new Date(at).toISOString(), compactMetadata: { trigger: 'auto', preTokens: 250_000, postTokens: post } }) + '\n';
    await reg();
    fs.appendFileSync(transcript, reply('a1', T, 250_000));
    fs.appendFileSync(transcript, boundary('b1', T + min, 30_000));
    expect((await provider(() => T + 3 * 60 * min).listSessions()).connected[0].coldCache).toBeUndefined();
    fs.appendFileSync(transcript, boundary('b2', T + 2 * min, 140_000));
    expect((await provider(() => T + 3 * 60 * min).listSessions()).connected[0].coldCache).toEqual({ tokens: 140_000 });
  });

  it('a record left from before the latest reply (usage turned off since) is ignored', async () => {
    await reg();
    await setPromptCache('s1', { warm: false, observed: true, ttl: '1h', expiresAt: null, recacheTokens: 400_000, at: T });
    fs.appendFileSync(transcript, reply('a1', T + 30 * min, 250_000));
    expect((await provider(() => T + 40 * min).listSessions()).connected[0].coldCache).toBeUndefined();
  });
});
