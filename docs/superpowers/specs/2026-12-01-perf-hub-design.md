# Hub cycle and hub start (design)

Items 3 and 4 of the backlog's "Rodada de desempenho (levantamento de 2026-12-01)". With the app open the hub
rebuilt its session list twice a second and read every small state file each time; at start it read every
transcript whole, also those of ended conversations that only need their last message and model.

## Item 3: the hub cycle

### What a build read

`poll()` runs every 0.5 s while a browser holds the event stream. Before this change one build of the list,
with the author's 15 registrations (10 shown, 5 connected), read about 106 files (registrations, busy and
waiting markers, questions, inbox, name, pin, meta three times, background, usage, git `.git` and `HEAD`),
plus about 22 folder listings and 41 stats. `poll()` read the registrations, then `listSessions()` read them
again; and when the list changed the app's `GET /api/sessions` built it once more.

### State file cache (`src/hub/fileCache.ts`)

The core getters (`getWaiting`, `getDisplayName`, `isPinned`, `readMeta`/`getSessionMeta`, `getBackground`,
`readUsage`, `getPending`, `listRegistrations`, `readGitBranch`/`gitHeadFile`/`branchOfHead`) take an optional
`StateReader` (`src/core/fsAtomic.ts`): `json`, `text`, `dir`. The hooks keep the plain reader; the hub's
provider passes a `FileCache`. `inboxState(sid, reader)` gives the queued messages, the ones in edit and the
unsigned count from one listing of the inbox folder (`peek`, `peekEditing` and `countUnsigned` stay for the
other callers).

Rules of the cache:

- A file's content is reused while its `stat` shows the same mtime, ctime, size and inode **and** it was read
  more than `SETTLE_MS` (2 s) after its mtime. The second condition is git's racy-index rule: on a file
  system with coarse times (FAT 2 s, HFS+ 1 s) a write in the same tick as the read keeps every field, so a
  recently written file is read again on every lookup until its time is old enough. The state files are
  written by atomic rename (`writeJsonAtomic`, the inbox's tmp + rename): each write is a new inode, a strong
  signal even where times are coarse.
- A folder listing follows the same rule (adding, removing or renaming an entry changes the folder's times).
  Whether a file under the state folder exists comes from its folder's listing, checked once per build
  (`LISTING_MS`, 200 ms; cleared after the `claude agents` lookup, which can take a while): a session with no
  custom name, pin, waiting file or busy marker costs no failed `open`/`stat` (a failed call builds an Error
  with a stack, the second biggest cost in the profile).
- Values are deep-frozen: they are shared between lookups.
- `sweep()` at the end of each build drops the entries no lookup used (removed sessions, delivered messages).
- **Safety net.** Every `VERIFY_MS` (10 s) one build reads everything again and compares. A difference the
  stat did not show (a network mount caching attributes, a folder whose time does not move) turns the cache
  off for the hub's life, with one line in `hub.log`. A write that lands between the check's stat and its
  read is told apart by a second stat. On such a file system the state is wrong for 10 s at most, once.

Why not `fs.watch`: a watcher per folder (the per-session inbox and question folders come and go), recursive
watching is missing on Linux before Node 20, events are dropped on network and some virtual file systems, and
a missed event leaves a wrong state until restart. A stat cannot miss a change and works the same on
Windows, macOS and Linux.

### One build per cycle

- `poll()` lists the registrations once and passes them, with the moved-transcript check it already made for
  each active session (`locate`: the registration and whether the transcript exists), to `buildList`. The
  "transcript missing" flag reuses that stat.
- The last built list is kept as a snapshot. `GET /api/sessions` calls `currentSessions()`: the snapshot
  while it is younger than `SNAPSHOT_MS` (1 s), else a new build. The server calls `invalidateSessions()`
  before and after every non-GET API request (rename, pin, send, resume…), and a build that started before an
  invalidation is not kept. Changes made outside the hub (hooks, the waiter) reach the app as before: the
  next poll sees them and sends `sessions`.

### Smaller savings

- The busy marker is stat'ed once per session per build (it served three checks with three calls), and
  again right before dropping a stale one, so a marker written meanwhile by a new turn is never removed.
- Meta is read once (`getSessionMeta`) instead of three times.
- The git HEAD file of a folder is searched (walk up, `.git` file of a worktree) every 10 s; the HEAD file
  itself is checked every build, so a checkout shows at once. A `git init` in a folder shows within 10 s.
- `TranscriptReader.readNew` stats the file first and returns when nothing was appended (one call instead of
  open, stat, close).
- `paths()` is memoized per state folder setting (it built 25 paths per call, thousands of times a minute).

### Not changed

- The 0.5 s poll interval. After the cache a build costs about 1.9% of a core on the author's state; a slower
  loop when nothing works would halve that but delay the first sign of a prompt typed in the terminal, a new
  `/cc` or a hook's marker. Left as an option.
- The `claude agents` intervals (5 s while something works or waits, 30 s when all is idle). Busy to idle
  already follows the turn marker at once; permission prompts and exits still need the lookup.

## Item 4: the hub start

For an ended conversation the list needs only the last event and the model. `readTranscriptTail`
(`src/hub/transcript/tail.ts`) reads the last 64 KB and parses it with a fresh `TranscriptParser`; when the
result is not certain it reads four times more, up to the whole file. A tail is kept only when it gives what
a full read gives:

- The cut first line and a last line with no newline yet are left out (as `TranscriptReader`).
- **Sync point.** Parser state crosses entries: the open group of actions (a tool call joins it, and an
  entry's event ids get `#n` suffixes depending on what it created), the queued prompts. From the first entry
  that creates an assistant text, a recap, a question, a message to an agent, an app message or a `!`
  command, every later entry parses as in a full read. The last event must have been created after that
  entry.
- A subagent's hand-back (`agent`) as the last event is named from an earlier Agent result: read more.
- An older Claude Code wrote a queued prompt twice; the second copy is dropped when the queued attachment was
  seen in the 30 min before it (`QUEUED_DEDUP_MS`). For each prompt typed in the terminal after the sync
  point, the tail must reach 30 min before it.
- The model must be in the tail (the last model setter of the file is in any suffix that holds one).

Opening the conversation (`events()`) and search still read the whole file. Active sessions are read whole as
before: their reader keeps every event for the open chat.

## Measures (2026-12-01, author's machine, 12 cores, other work running)

Isolated hub (`AI_CHAT_CENTER_HOME` with a copy of the registrations and the non-secret state files, its own
port; transcripts read from `~/.claude/projects`), bundled from `main` and from this branch, with a client
holding the event stream and fetching `/api/sessions` on each `sessions` event. File system calls counted by a
preload that wraps `fs.promises`; CPU from `/proc/<pid>/stat` (the hub process only, not `claude agents`).

| | before | after |
|---|---|---|
| hub CPU, 60 s with the app open | 3.9% | 1.9% |
| hub RSS, average over 60 s | 164 MB | 94 MB |
| file reads per build | 106 | 2.3 (the 10 s check) |
| stats / folder listings per build | 41 / 22 | 85 / 1.4 |
| fs calls per build (all kinds) | 171 | 89 |
| first list after start (bench, median of 5) | 1.10 s | 0.69 s |
| first `GET /api/sessions` after hub start | 1.5 s | 0.95 s |
| transcript bytes read at start (5 ended, 5 active) | 222 MB | 118 MB (ended: 105 MB → 0.5 MB) |

Tail check over all 54 transcripts in `~/.claude/projects`: same last event and model as a full read in all
54; 441 MB → 45 MB read, 1.8 s → 0.27 s.

## Tests

- `test/hub/fileCache.test.ts`: reuse while unchanged, atomic rewrite seen, recent file read again, missing
  file without a stat, listings, frozen values, sweep, the safety net (and no false alarm on a racing write).
- `test/hub/tail.test.ts`: same result as a full read for a long transcript (reading only the tail), growing
  when the tail has no usable entry, a group opened before the tail, a tool call that joins an earlier group,
  the model from `/model` and growing to find one, the 30 min queued-prompt rule, the partial last line, a
  missing file.
- `test/hub/provider.test.ts`: busy, waiting, queue, edit, name, pin, effort and mode changes show on the
  very next list; stalled delivery; the snapshot (poll then `currentSessions` builds nothing, invalidation,
  age, a build racing an invalidation); an ended conversation is listed without a whole-file read.
- `test/hub/server.test.ts`: `GET /api/sessions` uses `currentSessions`; a POST invalidates before and after.
