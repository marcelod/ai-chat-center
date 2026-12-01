# Faster search across conversations (performance round, item 1)

Date: 2026-12-01. Backlog: "Rodada de desempenho (levantamento de 2026-12-01)", item 1.

## Problem

`GET /api/search` took 0.46 to 0.68 s per query on the author's machine. `searchAll` (`src/hub/search.ts`)
calls `provider.events()` for every conversation in the list, and for an ended conversation that opens a new
`TranscriptReader`, reads and parses the whole transcript (up to 70 MB) on every query. It also folded
(lowercase, no accents) every message text again on every query. In the app the list search was already
debounced (300 ms) and ignored late answers, but the older request was never cancelled.

## Design

### Hub: cache of ended conversations (`src/hub/search.ts`)

- `SearchCache` keeps, per ended conversation, only what a hit needs: `{ id, ts, kind, text }` of the
  `user`, `assistant`, `agent` and `toAgent` events (the only kinds a hit can be), plus the folded text,
  filled in lazily the first time a search reaches that message (a search stops after `MAX_PER_SESSION`
  hits per conversation, so older messages often never need it).
- The key is a signature of the transcript: path, size, mtime and the trusted keys of the registration (they
  decide which messages are app messages). `searchAll` reads the registration and stats the file before
  using the cache; a different signature is a miss and drops the entry. After reading a transcript the
  signature is checked again and the entry is kept only if nothing changed during the read (resume, moved
  transcript).
- Active conversations are not cached here: they come from the provider's live reader, already in memory.
  Their message objects are remembered per event object (`WeakMap`), reused only while the text is the
  same, because the parser appends to an assistant event's text in place.
- Memory cap: `SEARCH_CACHE_BYTES` = 64 MB, counted as UTF-16 of the original text plus the folded text
  (`text.length * 4`) plus 120 bytes per message, counted up front. Least recently used conversations are
  dropped first; a conversation larger than the cap alone is never kept (it is still searched from the file).
  Conversations that leave the list are dropped on the next search. On this machine 30 ended conversations
  (418 MB of transcripts) count 26 MB.
- Results are unchanged: same filter (`fold(text).includes(fold(q.trim()))`), same newest-first walk with
  `MAX_PER_SESSION`, same sort and `MAX_HITS`, same `snippet` from the original text.
- `provider.ts` and `server.ts` are not touched (the cache only uses `getRegistration`, `isActive`,
  `trustedKeys` and `provider.events`).

### App: cancel the older request (`ui/src/components/SessionList.tsx`, `ui/src/api.ts`)

The 300 ms debounce stays. Each query now gets an `AbortController`; when the query changes (or the box is
cleared) the pending request is aborted, and its answer, if it still arrives, is ignored as before.
`api.searchAll(q, signal)` passes the signal to `fetch`. The hub does not stop a search whose client went
away (left as is: `server.ts` is being changed elsewhere, and a cached search is now cheap).

## Measurements

`scripts/bench-search.mjs` bundles the hub's real `ClaudeCodeProvider` and `searchAll` with esbuild, registers
the newest transcripts of `~/.claude/projects` (read-only) in a temporary `AI_CHAT_CENTER_HOME` (5 active,
the rest ended) and times five runs of each query. Machine: the author's (12 cores), with other agents
running tests at the same time (load average 3 to 17), so absolute times are noisy; before and after were
run back to back.

15 conversations, 355 MB of transcripts (largest 71.5 MB):

| Query | Before: first / repeats | After: first / repeats |
|---|---|---|
| commit | 925 ms / 1110 to 1302 ms | 1305 ms (cold: reads everything) / 12 to 30 ms |
| plugin/dist | 1292 ms / 1170 to 1569 ms | 65 ms / 18 to 31 ms |
| ação | 1090 ms / 1133 to 1401 ms | 13 ms / 11 to 19 ms |
| busca | 1122 ms / 1057 to 1300 ms | 16 ms / 11 to 26 ms |
| (no match) | 1401 ms / 1116 to 1296 ms | 26 ms / 17 to 22 ms |

A quieter run before the change gave 0.73 to 0.94 s per query; after, 11 to 50 ms. What is left is mostly
`provider.listSessions()` (6 to 25 ms here) plus the registration reads and stats. The first search after the
hub starts still reads every ended transcript once.

The hits of the old and the new search were dumped (`BENCH_DUMP`) for 30 ended conversations and five
queries and are byte-identical.

## Tests

- `test/hub/search.test.ts`: cached vs uncached vs the pre-cache algorithm on the same data (cold, warm and a
  zero-size cache), the per-conversation limit, an ended transcript read once while the active one is asked
  every time, invalidation by size and by mtime, a resumed conversation no longer served from the cache,
  conversations leaving the list, and the LRU cap (eviction order, oversized entry, signature miss).
- `ui/src/components/Search.test.tsx`: a new query aborts the older request and its late answer never shows.
