// Search across every conversation in the app (spec 2026-11-25-app-batch): the transcripts of the sessions
// the list shows, connected or ended. Newest hits first, a few per conversation.
//
// Speed (spec 2026-12-01-perf-search): an ended conversation's transcript no longer changes, so its
// searchable text is kept in memory (SearchCache, keyed by transcript path, size and mtime) instead of
// rereading and reparsing the whole file on every query. Active conversations come from the provider's live
// reader, already in memory; their folded text is remembered per event object. Text is folded lazily.
import fs from 'node:fs/promises';
import type { Provider } from './provider.js';
import type { ChatEvent } from '../shared/types.js';
import { getRegistration, isActive, trustedKeys } from '../core/registry.js';
import { fold, snippet, type SearchHit } from '../shared/search.js';

export const MAX_HITS = 50;
export const MAX_PER_SESSION = 5;
/** Memory cap of the cached text of ended conversations (UTF-16 estimate, original plus folded). */
export const SEARCH_CACHE_BYTES = 64 * 1024 * 1024;

/**
 * One searchable message: what a hit is made of, plus its folded text, computed the first time a search
 * reaches it (a search stops after MAX_PER_SESSION hits per conversation, so older messages may never need it).
 */
type Doc = { id: string; ts: string; kind: SearchHit['kind']; text: string; folded?: string };
type CacheEntry = { sig: string; docs: Doc[]; bytes: number };

const HIT_KINDS = new Set<string>(['user', 'assistant', 'agent', 'toAgent']);
/** Rough per-message overhead besides the strings (object, array slot, id, ts). */
const DOC_OVERHEAD = 120;

/**
 * Searchable text of ended conversations, least recently used dropped first when over `maxBytes`. A
 * conversation larger than the cap alone is not kept (it is still searched, from the file).
 */
export class SearchCache {
  private entries = new Map<string, CacheEntry>(); // insertion order = least recently used first
  private total = 0;

  constructor(readonly maxBytes = SEARCH_CACHE_BYTES) {}

  get(sid: string, sig: string): Doc[] | undefined {
    const e = this.entries.get(sid);
    if (!e) return undefined;
    if (e.sig !== sig) {
      this.delete(sid); // the transcript changed (resumed, rewritten): read it again
      return undefined;
    }
    this.entries.delete(sid);
    this.entries.set(sid, e);
    return e.docs;
  }

  set(sid: string, sig: string, docs: Doc[]): void {
    this.delete(sid);
    // UTF-16, original plus folded text (counted up front, though the folded one is filled in lazily).
    const bytes = docs.reduce((n, d) => n + d.text.length * 4 + DOC_OVERHEAD, 0);
    if (bytes > this.maxBytes) return;
    this.entries.set(sid, { sig, docs, bytes });
    this.total += bytes;
    for (const [old, e] of this.entries) {
      if (this.total <= this.maxBytes) break;
      this.entries.delete(old);
      this.total -= e.bytes;
    }
  }

  delete(sid: string): void {
    const e = this.entries.get(sid);
    if (!e) return;
    this.entries.delete(sid);
    this.total -= e.bytes;
  }

  /** Drop the conversations no longer in the list. */
  retain(sids: Set<string>): void {
    for (const sid of [...this.entries.keys()]) if (!sids.has(sid)) this.delete(sid);
  }

  stats(): { sessions: number; bytes: number } {
    return { sessions: this.entries.size, bytes: this.total };
  }
}

/**
 * The message of each event object of a live reader, so its folded text is computed once. The parser appends
 * to an assistant event's text in place, so the message is reused only while the text is the same.
 */
const docOf = new WeakMap<ChatEvent, Doc>();

function toDocs(events: ChatEvent[], remember: boolean): Doc[] {
  const docs: Doc[] = [];
  for (const e of events) {
    if (!HIT_KINDS.has(e.kind)) continue;
    const text = (e as { text?: string }).text;
    if (typeof text !== 'string') continue;
    const known = remember ? docOf.get(e) : undefined;
    if (known && known.text === text && known.ts === e.ts) {
      docs.push(known);
      continue;
    }
    const d: Doc = { id: e.id, ts: e.ts, kind: e.kind as Doc['kind'], text };
    if (remember) docOf.set(e, d);
    docs.push(d);
  }
  return docs;
}

/** Path, size, mtime and keys of an ended conversation's transcript; null when it is active or unreadable. */
async function endedSignature(sid: string): Promise<string | null> {
  const reg = await getRegistration(sid).catch(() => null);
  if (!reg || isActive(reg)) return null;
  try {
    const st = await fs.stat(reg.transcriptPath);
    // The keys decide which messages count as app messages; a changed key list reparses.
    return [reg.transcriptPath, st.size, st.mtimeMs, trustedKeys(reg).join(',')].join('\0');
  } catch {
    return null;
  }
}

async function docsOf(provider: Provider, sid: string, cache: SearchCache): Promise<Doc[]> {
  const sig = await endedSignature(sid);
  if (sig !== null) {
    const hit = cache.get(sid, sig);
    if (hit) return hit;
  }
  const events = await provider.events(sid, { diffs: false });
  if (sig === null) return toDocs(events, true);
  const docs = toDocs(events, false);
  // Keep it only when nothing changed during the read (a resume, a moved transcript).
  if ((await endedSignature(sid)) === sig) cache.set(sid, sig, docs);
  return docs;
}

const defaultCache = new SearchCache();

/** Size of the hub's cache (for the benchmark, scripts/bench-search.mjs). */
export const searchCacheStats = () => defaultCache.stats();

export async function searchAll(provider: Provider, q: string, cache: SearchCache = defaultCache): Promise<SearchHit[]> {
  const { connected } = await provider.listSessions();
  cache.retain(new Set(connected.map((s) => s.sessionId)));
  const needle = fold(q.trim());
  const hits: SearchHit[] = [];
  for (const s of connected) {
    let docs;
    try {
      docs = await docsOf(provider, s.sessionId, cache);
    } catch {
      continue; // an unreadable transcript only drops that conversation
    }
    let n = 0;
    for (let i = docs.length - 1; i >= 0 && n < MAX_PER_SESSION; i--) {
      const d = docs[i];
      if (!(d.folded ??= fold(d.text)).includes(needle)) continue;
      hits.push({ sessionId: s.sessionId, name: s.name, eventId: d.id, ts: d.ts, kind: d.kind, snippet: snippet(d.text, q) });
      n++;
    }
  }
  hits.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  return hits.slice(0, MAX_HITS);
}
