# Small fixes B (0.6.16)

Four items from the "Para depois" list of the 2026-11-27 review (0.6.11).

## 1. Logs with a size cap

- All writers under `~/.ai-chat-center/logs` (`hub.log`, `hook.log`, `waiter.log`, `ask.log`, `launcher.log`) go
  through `src/core/logFile.ts`: `createLogWriter(file, { maxBytes, checkEvery })` and `logLine(name, line)`.
- Rotation: when a log reaches 5 MB (`LOG_MAX_BYTES`) it is renamed to `<name>.1`, replacing the old one, and a
  fresh file starts. At most ~10 MB per log.
- Cost: the size is read with `stat` on the first write, then estimated from the bytes written; it is read
  again every 200 writes (other processes append to the same file) or when the estimate passes the limit.
- Several processes: appends are plain `appendFileSync`; a rename that fails (another process rotated first,
  a busy file on Windows) is ignored. Two rotations at once can lose part of `.1`; acceptable for a log.
- Never throws and never writes to stderr; the hub still redacts its token before writing.
- Repeats: `repeatFilter(log)` drops an immediate repeat of the same line and writes
  `(previous line repeated N more times)` when another line comes, or at most once a minute while the same
  line keeps coming. Used for the hub's poll errors (`poll failed`, `poll timed out`, late poll lines) and the
  waiter's loop error (a stack per pass).

## 2. Message size limits

- `src/shared/limits.ts`: `MAX_MESSAGE_TEXT = 32_000` (UTF-16 code units, as `text.length`) and
  `MAX_MESSAGE_BODY = 32_000 * 6 + 1024` bytes (~189 KiB). Worst case per code unit: 6 bytes when JSON escapes it
  as `\uXXXX` (control characters, lone surrogates); raw UTF-8 takes at most 3 (a surrogate pair is 4 bytes for
  2 units). The extra KiB covers `{"text":…}` and whitespace.
- Only `POST /api/sessions/:id/messages` reads up to `MAX_MESSAGE_BODY`; every other JSON route keeps 64 KiB.
- The app has no text limit of its own today (no `maxLength` on the composer); it can import the constant from
  `@shared/limits` later. The hub answers 400 over 32,000 code units.

## 3. Pruning old sessions

`pruneRegistrations`, for sessions it really pruned (same lock and re-check as before, ids validated), also
deletes `meta/<sid>.json`, `turns/<sid>.json`, `names/<sid>.json`, `questions/<sid>/` and the waiter lock when it is
stale (holder dead or heartbeat older than 90 s), through `removeStaleLock` in `lock.ts`, which uses the same guard
and re-check as a reclaim. A held lock is kept: its waiter exits by itself once it sees the session ended.

## 4. Isolated flow smoke

`scripts/smoke-flow.mjs` writes `{"openWindow": false}` to its temp state config before `/cc`, and gives the
child processes temp `HOME`, `USERPROFILE`, `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `APPDATA` and `LOCALAPPDATA`
(any casing of those, as for `PATH`, is dropped first). It checks that no launcher file appeared in the temp
profile. CI runs it unchanged.

## Tests

- `test/core/logFile.test.ts`: rotation with a small limit, a file already over the limit, two writers, a failing
  write, `logLine`, `repeatFilter`.
- `test/hub/server.test.ts`: a failing poll logs once; a 32,000-unit CJK, emoji, mixed and `\u0001` message is
  accepted; one more unit is 400; a 200,000-byte body is 413.
- `test/core/registry.test.ts`: prune deletes the new files and a stale lock, keeps a held lock and the files of a
  recent session.
