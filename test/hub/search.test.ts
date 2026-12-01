// Search across conversations with the cache of ended transcripts (spec 2026-12-01-perf-search).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ClaudeCodeProvider } from '../../src/hub/provider.js';
import { MAX_HITS, MAX_PER_SESSION, SearchCache, searchAll } from '../../src/hub/search.js';
import { register, markDisconnected } from '../../src/core/registry.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import { eventText, matches, snippet, type SearchHit } from '../../src/shared/search.js';
import type { LiveSession } from '../../src/shared/types.js';
import type { Provider } from '../../src/hub/provider.js';
import { tmpDir } from '../helpers/tmp.js';

let dir: string;
beforeEach(() => {
  dir = tmpDir('acc-search-');
  process.env.AI_CHAT_CENTER_HOME = dir;
});

const ts = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const assistant = (uuid: string, n: number, text: string) =>
  JSON.stringify({ type: 'assistant', uuid, timestamp: ts(n), message: { role: 'assistant', content: [{ type: 'text', text }] } }) + '\n';
const user = (uuid: string, n: number, text: string) =>
  JSON.stringify({ type: 'user', uuid, timestamp: ts(n), message: { role: 'user', content: text } }) + '\n';

const live = (sid: string): LiveSession => ({ pid: 1, cwd: '/p', kind: 'interactive', sessionId: sid, name: sid, status: 'idle' });

async function session(sid: string, lines: string[], ended: boolean): Promise<string> {
  const file = path.join(dir, `${sid}.jsonl`);
  fs.writeFileSync(file, lines.join(''));
  await register({ sessionId: sid, transcriptPath: file, cwd: '/p', pid: 1, version: VERSION, protocol: PROTOCOL });
  if (ended) await markDisconnected(sid, 'exited');
  return file;
}

/** The search before the cache (0.6.18), kept as the reference the cached one must equal. */
async function reference(provider: Provider, q: string): Promise<SearchHit[]> {
  const { connected } = await provider.listSessions();
  const hits: SearchHit[] = [];
  for (const s of connected) {
    const events = await provider.events(s.sessionId, { diffs: false });
    let n = 0;
    for (let i = events.length - 1; i >= 0 && n < MAX_PER_SESSION; i--) {
      const e = events[i];
      if (!matches(e, q)) continue;
      if (e.kind !== 'user' && e.kind !== 'assistant' && e.kind !== 'agent' && e.kind !== 'toAgent') continue;
      hits.push({ sessionId: s.sessionId, name: s.name, eventId: e.id, ts: e.ts, kind: e.kind, snippet: snippet(eventText(e) ?? '', q) });
      n++;
    }
  }
  hits.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  return hits.slice(0, MAX_HITS);
}

describe('search across conversations: cache of ended transcripts', () => {
  async function fixture() {
    const words = ['Ação na cobrança', 'acao repetida', 'nada aqui', 'COBRANCA do site', 'outra ação'];
    const lines = (p: string, base: number) =>
      Array.from({ length: 30 }, (_, i) =>
        i % 2 ? assistant(`${p}a${i}`, base + i, `${words[i % words.length]} ${'texto '.repeat(i * 5)} fim ${i}`) : user(`${p}u${i}`, base + i, `${words[(i + 1) % words.length]} pergunta ${i}`),
      );
    await session('e1', lines('e1', 0), true);
    await session('e2', lines('e2', 100), true);
    await session('a1', lines('a1', 200), false);
    return new ClaudeCodeProvider(async () => [live('a1')], { isAlive: () => true });
  }

  it('gives the same hits, order and snippets as the search without a cache, cold and warm', async () => {
    const provider = await fixture();
    const cache = new SearchCache();
    for (const q of ['cobranca', 'AÇÃO', 'texto texto', 'fim 2', 'nada', 'ausente']) {
      const want = await reference(provider, q);
      if (q !== 'ausente') expect(want.length).toBeGreaterThan(0);
      if (q === 'AÇÃO') expect(want.length).toBe(3 * MAX_PER_SESSION); // the per-conversation limit applies
      expect(await searchAll(provider, q, cache)).toEqual(want);
      expect(await searchAll(provider, q, cache)).toEqual(want);
      expect(await searchAll(provider, q, new SearchCache(0))).toEqual(want); // nothing kept
    }
    expect(cache.stats().sessions).toBe(2); // the ended ones only
  });

  it('reads an ended transcript once; the active one comes from the provider every time', async () => {
    const provider = await fixture();
    const spy = vi.spyOn(provider, 'events');
    const cache = new SearchCache();
    await searchAll(provider, 'cobranca', cache);
    await searchAll(provider, 'acao', cache);
    const calls = spy.mock.calls.map((c) => c[0]);
    expect(calls.filter((s) => s === 'e1')).toHaveLength(1);
    expect(calls.filter((s) => s === 'a1')).toHaveLength(2);
  });

  it('reads the transcript again when it changes (size or mtime)', async () => {
    const file = await session('e1', [assistant('x1', 1, 'primeira mensagem')], true);
    const provider = new ClaudeCodeProvider(async () => [], { isAlive: () => false });
    const cache = new SearchCache();
    expect((await searchAll(provider, 'segunda', cache)).length).toBe(0);
    fs.appendFileSync(file, assistant('x2', 2, 'segunda mensagem'));
    expect((await searchAll(provider, 'segunda', cache)).map((h) => h.eventId)).toEqual(['x2']);
    // Same size, new content and mtime: still read again.
    fs.writeFileSync(file, assistant('x1', 1, 'primeira mensagem') + assistant('x2', 2, 'terceira mensagem'));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    expect((await searchAll(provider, 'terceira', cache)).map((h) => h.eventId)).toEqual(['x2']);
  });

  it('a resumed (active again) conversation is no longer served from the cache', async () => {
    const file = await session('e1', [assistant('x1', 1, 'antes')], true);
    const provider = new ClaudeCodeProvider(async () => [live('e1')], { isAlive: () => true });
    const cache = new SearchCache();
    await searchAll(provider, 'antes', cache);
    expect(cache.stats().sessions).toBe(1);
    await register({ sessionId: 'e1', transcriptPath: file, cwd: '/p', pid: 1, version: VERSION, protocol: PROTOCOL });
    fs.appendFileSync(file, assistant('x2', 2, 'depois'));
    expect((await searchAll(provider, 'depois', cache)).map((h) => h.eventId)).toEqual(['x2']);
  });

  it('forgets conversations that left the list', async () => {
    await session('e1', [assistant('x1', 1, 'algo')], true);
    const cache = new SearchCache();
    await searchAll(new ClaudeCodeProvider(async () => [], { isAlive: () => false }), 'algo', cache);
    expect(cache.stats().sessions).toBe(1);
    const empty: Provider = { listSessions: async () => ({ connected: [], others: [] }), events: async () => [], poll: async () => [], send: async () => ({ id: '' }) };
    await searchAll(empty, 'algo', cache);
    expect(cache.stats()).toEqual({ sessions: 0, bytes: 0 });
  });
});

describe('SearchCache: memory cap', () => {
  const docs = (chars: number) => [{ id: 'd', ts: ts(0), kind: 'assistant' as const, text: 'x'.repeat(chars) }];

  it('drops the least recently used conversation when over the cap, and never keeps one larger than the cap', () => {
    const one = 1000 * 4 + 120; // bytes counted for a 1000-char message
    const cache = new SearchCache(one * 2);
    cache.set('a', 'sa', docs(1000));
    cache.set('b', 'sb', docs(1000));
    expect(cache.get('a', 'sa')).toBeDefined(); // a is now the most recent
    cache.set('c', 'sc', docs(1000));
    expect(cache.get('b', 'sb')).toBeUndefined();
    expect(cache.get('a', 'sa')).toBeDefined();
    expect(cache.get('c', 'sc')).toBeDefined();
    expect(cache.stats()).toEqual({ sessions: 2, bytes: one * 2 });
    cache.set('big', 'sbig', docs(3000));
    expect(cache.get('big', 'sbig')).toBeUndefined();
    expect(cache.stats().bytes).toBeLessThanOrEqual(cache.maxBytes);
  });

  it('a different signature is a miss and drops the stale entry', () => {
    const cache = new SearchCache();
    cache.set('a', 'v1', docs(10));
    expect(cache.get('a', 'v2')).toBeUndefined();
    expect(cache.stats()).toEqual({ sessions: 0, bytes: 0 });
  });
});
