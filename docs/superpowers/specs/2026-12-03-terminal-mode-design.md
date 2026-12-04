# Terminal mode (design proposal)

**Status: approved by the author on 2026-12-04, with the decisions below. Plan:
`docs/superpowers/plans/2026-12-04-terminal-mode.md`. Mock-up: https://claude.ai/artifact/EsJ5EsuaQEgswTBBCUfo8R**

## Decisions (2026-12-04)

These answer the open questions at the end and override the proposal where they differ.

1. Approvals from the app (idea 20): **accepted in terminal mode**, under restrictions 1-6 of Security.
2. `/cc terminal on` is **per machine**: saved in the config until `/cc terminal off`.
3. Agent view: **blocked**. The hub kills the attach, opens a new one and the app shows a notice.
4. The app's command buttons (`/model`, `/effort`, `/status`, `/context`…) are **hidden** in terminal mode. Whoever
   uses the terminal changes things there. (This replaces "typed through the open terminal".) Every slash command
   works normally when typed in the terminal.
5. Resize: last one wins; the app re-sends its size on focus.
6. No attach kept open in chat mode for suggestions.
7. Paired devices (idea 21): terminal mode stays off.
8. Windows: out of v1 (the toggle is hidden there).
9. The Chat/Terminal toggle shows **icons only** (speech bubble, prompt), with the names as tooltip and
   accessible label.
10. A session open in a terminal window (not in the background) shows the terminal icon disabled, with a tooltip
    saying terminal mode needs a background session. `--resume` of a session still running in a window would start
    a second process on the same conversation, so no "open in the background" button there.

Backlog item "Modo terminal: o Claude Code de verdade no meio do app" (2026-12-03), with ideas 20 (answer
permissions from the app) and 21 (phone on the home network). The author wants to choose, per conversation,
between today's chat mode (bubbles, app messages delivered by the hooks and the waiter) and a terminal mode where
the middle of the app (conversation and composer) becomes the real Claude Code TUI of that session. The goal is to
avoid the hook path's limits: the queue, delivery only at turn end, approvals only in the terminal, suggestions and
slash-command output only on screen.

Planned path: background sessions only. The hub keeps one `claude attach <id>` open in a pseudo-terminal, streams it
to the app over a continuous connection and draws it with xterm.js; the app's keys go straight to the terminal. A
button goes back to chat mode; switching conversation closes the attach.

## Investigation (2026-12-03, Claude Code 2.1.335 CLI / 2.1.336 daemon, Linux x64, 12 cores, Haiku)

One throwaway background session (`claude --bg -n tm-probe --model haiku …` in an empty folder under `/tmp`),
never connected with `/cc`, so its screen held no real app link. The user's hub, `~/.ai-chat-center` and other
sessions were not touched. At the end it was stopped and removed (`claude stop`, `claude rm`; gone from
`claude agents --json --all`), and its transcript folder deleted.

Prototype (outside the repo, in a scratch folder): a small Node relay that spawns the attach either exactly as
`bgSessions.ts` does (`script -qfec "claude attach <id>" /dev/null`, `TERM=xterm-256color`, `COLUMNS`/`LINES`)
or with `node-pty`, and serves it on a random `127.0.0.1` port as SSE (`GET /stream`, base64 chunks) plus POST
(`/input`, `/resize`). A Node test client reads the stream into an `@xterm/headless` copy of the screen and
timestamps both ends. A second relay mode ("filtered") plays the bytes into a headless terminal on the hub side
and sends the client only re-serialized changed rows, with secrets masked (see Security). CPU and RSS from
`pidstat` and `/proc/<pid>/status|smaps_rollup`.

### Numbers

| Measure | Raw relay (bytes passed through) | Filtered relay (hub mirror, 33 ms coalescing) |
| --- | --- | --- |
| Attach start to first bytes / first full paint | 70-95 ms / 80-170 ms | same |
| One keystroke, POST to echo seen by client (n=30) | p50 5.9 ms, p90 10.3, max 10.7 | p50 42.8 ms, p90 45.9 (the 33 ms timer) |
| Same, hub side (input written to first output byte) | p50 4.0 ms, p90 7.4 | — |
| Scroll one step, mouse wheel (n=20) | p50 6.0 ms, p90 8.4; ~1.9 KB per redraw | p50 42.6 ms; ~4.5 KB per redraw |
| Scroll, PgUp / PgDn | p50 6.1 / 8.4 ms | — |
| Streaming a 100-120 line answer | ~206 KB in 22 s, a frame every ~110 ms (≈9 KB/s) | 134 KB raw in, 150 KB of frames out |
| Relay process CPU while streaming (one core) | avg 0.4 %, max 2 % | avg 1.8 %, max 9 % |
| `claude attach` CPU while streaming | avg 0.4 %, max 1 % | avg 0.65 %, max 4 % |
| `script` process | 3.3 MB RSS, ~0 % CPU | (node-pty instead) |
| `claude attach` memory | RSS 128 MB: 49 MB private (anon), 79 MB file-backed shared with every other `claude` process; PSS 59 MB | same |
| Prototype relay (whole Node process) | 60 MB RSS | 71 MB RSS (headless terminal + filter) |

So the cost per open terminal is about **50-60 MB of real memory** (not the 160 MB guessed in the backlog) and
well under 1 % of one core; latency through the hub is a few milliseconds and is set by the coalescing timer, not
by the transport. With a leading-edge throttle (send the first change at once, then at most every 16-33 ms) the
filtered relay should echo in ~5-10 ms; not measured.

### Two attaches on one session

Tested with the prototype (script, 120x40) plus a second attach in node-pty (80x24), and a third short `script`
attach as the hub's `typeCommand` does.

- **Neither kicks the other.** Both stay attached and mirror the same screen.
- **One shared input buffer.** Text typed in one appears in the other's prompt; Ctrl+U from one clears it for
  both. Consequence: the hub's own command attach (`typeCommand`, `/model` and the other slash commands from the
  app) would type into whatever the user has half-typed in terminal mode. In terminal mode those buttons must type
  through the open terminal (or be hidden), never through a second attach.
- **Size: last resize wins for every attach.** The session redraws at the size of the attach that last reported
  one (80 → 100 → 150 → 110 columns, seen by both). A 120-column terminal then shows a 150-column drawing (broken
  lines). A short attach whose pty is 0x0 (stdin not a terminal) did not change the size.

### Size and resize

- Under `script` with a pipe as stdin the inner pty is **0x0**; `claude attach` then draws at `COLUMNS`/`LINES`.
  `script` propagates SIGWINCH only from its own terminal, so it cannot be resized from outside directly.
- Works with `script`: `stty -F /dev/pts/N cols C rows R` on the attach's pty (found from `/proc/<pid>/fd/0`), then
  `kill -WINCH <attach pid>`. The session redrew at the new size for all attaches. macOS: `stty -f`, pty from
  `ps -o tty=`; not tested.
- Works with node-pty: `pty.resize(c, r)`.
- The background session itself runs in a daemon pty host at 200x50 (`claude bg-pty-host … 200 50`); the attach
  is a thin client of the daemon (16 threads, starts in under 0.1 s).

### Escape sequences the TUI uses (from 210 KB of captured stream)

Alternate screen (`?1049h`), mouse tracking (`?1000/1002/1003h`) with SGR encoding (`?1006h`), bracketed paste
(`?2004h`), focus reporting (`?1004h`), **truecolor** (`38;2;…`, no 256-colour codes), window title (OSC 0/2),
cursor hide/show, absolute cursor moves, one device-attributes query. No OSC 8 hyperlinks, no OSC 52 clipboard,
no synchronized output (`?2026`), no kitty keyboard protocol.

Consequences: scrolling a long answer happens **inside the TUI** (alt screen, mouse wheel or PgUp/PgDn sent to
the session), not in xterm.js scrollback; it was fast (6 ms). xterm.js must enable the same modes so it sends
mouse and focus events (with the mirror design, the hub forwards mode changes from its headless terminal).

Unicode: accents and box drawing are fine. Emoji widths differ: the headless terminal (Unicode 6 widths by
default) left gaps after `😀👍`; load `@xterm/addon-unicode11` in both the hub mirror and the browser.

### Keys

| Key | What happened |
| --- | --- |
| Ctrl+C with text | clears the prompt |
| Ctrl+C twice at an empty prompt | **leaves the session for the agent view** (see below) |
| ← at an empty prompt | **agent view** (the status line says "← N agents") |
| Esc during a turn | interrupts; the prompt goes back into the input box |
| Ctrl+Z | the attach exits (code 0); the session keeps running |
| Tab / → | takes the dim suggestion (as in the terminal) |

**The agent view is a security problem.** After ← or Ctrl+C twice, the attach process execs into
`claude agents` (its `/proc/<pid>/cmdline` changes) and shows every background session of the user, with "space to
reply", "ctrl+x to remove" and a field to dispatch a new session in any folder. Enter returns to a session, but the
process stays `claude agents` and can move to any other session. `claude attach --help` documents ← and Ctrl+Z;
there is no option to turn the agent view off. Terminal mode must contain this (see Security).

### When the attach dies

`kill -9` of the attach in the middle of a streamed answer: the session finished the turn (state `active` → `done`,
answer complete in the transcript). Killing `script` ends the attach. Killing the relay's Node process **without**
killing the child left `script` and `claude attach` running as orphans (`script` does not exit on stdin EOF);
with node-pty the child ended with the parent. The hub must kill the child on close, on hub exit, and reap
orphans from a pid file on start.

### Prompt suggestions with a connected screen

With the attach open, a dim suggestion appeared in the prompt box after 2 of the 3 later turns (one after the
client sent focus-in, one after it sent focus-out, so focus did not gate it in 2.1.336). The turn that ended in a
question had none, and `jobs/<bgId>/state.json` had no `suggestedReply` either. This matches the suggestion spec
(2026-12-02): background sessions get suggestions only while attached. In terminal mode the user sees and takes
them in the TUI (Tab). It does not fix "Sugestão aparecer mais vezes" for chat mode, unless the hub kept an
attach open for that purpose (an option to evaluate: ~55 MB per session, and the suggestion would still have to be
read from the screen or the hooks module).

## Recommendation

Worth doing, as an **opt-in mode for background sessions on Linux and macOS, local only**, with the hub as a
**filtering terminal, not a byte pipe**:

- Latency and CPU are not a concern (a few ms, under 2 % of one core while streaming).
- Memory is ~55 MB per open terminal; closing it when leaving the conversation keeps that to one or two.
- The two real problems are security (approvals, the agent view, the app link in the stream) and the shared
  size/input with other attaches. Both have workable answers below.
- The raw relay is simpler and faster but cannot filter the link reliably, cannot stop the agent view from being
  shown, and gives a late joiner nothing to start from. The filtered design solves all three at ~1.5 % more CPU.

Without the author's decision on approvals from the app (idea 20), it should not be built: the main gain over
chat mode is answering prompts and dialogs, which is exactly what idea 20 forbids today.

## Architecture

### Hub (`src/hub/terminal.ts`, new)

- `TerminalSession`: one per open terminal, keyed by session id. Spawns the attach like `typeCommand`
  (`script` args from `scriptArgs`, `cleanEnv`, `TERM=xterm-256color`, `COLORTERM=truecolor`, `COLUMNS`/`LINES`
  from the app's size). No new native dependency in v1.
- **Mirror**: an `@xterm/headless` terminal (already a dependency) with the Unicode 11 addon, at the session's size,
  no scrollback (the TUI uses the alternate screen). Every pty chunk is written to it; nothing from the pty is
  sent on as is.
- **Frames**: on change, a leading-edge throttle (first change at once, then every 16-33 ms) builds the changed
  rows from the mirror (text + SGR: bold, dim, italic, underline, inverse, strikethrough, truecolor and palette
  colours), cursor position and visibility, and the terminal modes (mouse, SGR mouse, bracketed paste, focus,
  cursor keys) when they change. A new or reconnecting client gets a full repaint from the mirror.
- **Filter** (below) runs on the mirror before each frame.
- **Agent-view guard**: before each frame, if the mirror shows the agent view (its footer "enter to return · space
  to reply · ctrl+x to remove", checked per Claude Code version) or the attach's cmdline is no longer
  `claude attach <id>` (Linux `/proc`, macOS `ps`), the frame is dropped, input is dropped, the attach is killed and
  a fresh one is opened (~0.1 s), and the app shows "A visão de agentes não está disponível no app". Optionally
  the app also swallows ← at an empty prompt and a second Ctrl+C, but the hub check is the guarantee.
- **Resize**: `stty -F <pty> cols C rows R` + SIGWINCH on Linux, `stty -f` on macOS (to verify), debounced 100 ms;
  the mirror is resized at the same time. The app re-sends its size when it gets focus, since a terminal window
  attached elsewhere wins until then.
- **Lifetime**: closed when the app closes the stream (conversation switch, back to chat mode, window closed), after
  a short grace period (5 s) for reconnects; killed on hub stop; pids in `~/.ai-chat-center/terminals.json` reaped
  on hub start. At most 2 open terminals.
- While a terminal is open, the hub does not run `typeCommand` for that session; slash commands from the app go
  through the open terminal's input (or are hidden in terminal mode).

### Routes (all behind the existing Host/Origin check and token)

- `POST /api/sessions/:sid/terminal` `{cols, rows}` → opens (or reuses) the attach; returns a random 32-byte
  terminal ticket bound to this sid and this hub run. Refused (403) unless terminal mode is enabled and the request
  is local (see Security). 409 for a session that is not a running background session.
- `GET /api/sessions/:sid/terminal/stream?ticket=…` → SSE of frames (`event: frame`, `event: modes`,
  `event: closed` with a reason: detached, session stopped, agent view, error). EventSource cannot send headers,
  so the ticket goes in the query like the token does for `/api/stream`; it is useless without the session and
  dies with the terminal.
- `POST /api/sessions/:sid/terminal/input` (Bearer token + ticket header) body = keys as UTF-8, at most 64 KB
  (a paste), rate-limited.
- `POST …/terminal/resize` `{cols, rows}` (bounded, e.g. 20-400 x 5-200), `DELETE …/terminal`.

SSE + POST instead of a WebSocket: no new dependency (the hub has no `ws`), the same auth path as every other
route, and the measured echo through POST was ~6 ms on loopback.

### App (`ui/src/components/TerminalView.tsx`, new)

- `@xterm/xterm` with `@xterm/addon-fit` and `@xterm/addon-unicode11`, in a lazy-loaded chunk (only fetched when a
  conversation enters terminal mode). No web-links addon (no clickable links to the hub).
- A toggle in the conversation header: "Chat" / "Terminal", per conversation, remembered in local storage.
  Offered only for running background sessions when terminal mode is enabled.
- Keys: `onData` → POST, coalesced within ~5 ms. Mouse and focus events come from xterm.js once the hub has sent
  the modes. Theme from the app's tokens (light and dark), font monospace.
- On `closed`: a bar with the reason and "Reconectar" / "Voltar ao chat". On a terminal session that is not in the
  background: "Abrir em segundo plano" (the existing Resume) as the backlog says.

## Security

Today the app token lets the app send messages and slash commands; it deliberately cannot approve permissions
(idea 20). In terminal mode anyone with the token **is at the keyboard**: approvals, `!` shell commands, any slash
command, plan approvals. That is the same as the local terminal, so the proposal is to allow it only where the
token holder is the person at this machine.

Restrictions:

1. **Off by default, turned on only outside the app.** `terminalMode` in the config, changed with `/cc terminal
   on|off` typed in Claude Code (like `/cc usage on`), never by `PUT /api/config`: the hub ignores or refuses that
   key from the app, so a stolen token cannot turn it on.
2. **Local only.** The terminal routes answer only when the hub listens on `127.0.0.1` and the request's Host is the
   loopback one (already enforced for every route). When remote access exists (idea 21, pairing from another
   device), terminal routes return 403 for every paired device, and the app hides the toggle. Never enabled by
   pairing.
3. **Background sessions only**, id checked with `isBgId`, and only sessions the hub lists.
4. **Agent-view guard** as above: the app can never reach other sessions, remove them or dispatch new ones.
5. **No weaker checks.** Token, per-connection keys and signatures are unchanged; the ticket is an extra check, not
   a replacement. The stream is never logged or written to disk.
6. A visible marker while a terminal is open (header badge) and a log line "terminal opened/closed for <sid>"
   (no content).

### Filtering the /cc link out of a live stream

Why the session-screen filter cannot be reused as is: it cleans one final screen. A live byte stream splits the
link across chunks, draws it with cursor moves, colours and line breaks the TUI inserts at the width, may repeat it
when the TUI redraws, and the user can scroll back to it at any time. A regex over chunks misses pieces; holding
back bytes until "safe" breaks escape sequences and adds latency.

Design: **filter the screen, not the bytes.** The hub mirror holds the exact visible screen; before each frame the
filter scans its rows and masks cells, then serializes the masked rows. The app receives only what the filter
let through, and copy/paste in xterm.js copies the masked text.

- Secrets: the token, every trusted key of every registration, the install secret (the same list the screen route
  builds, extended to all keys since the model could echo another session's).
- Per row: exact secret matches; the app address pattern and `#token=`/`#pair=` fragments (`redactAppSecrets`'s
  patterns); a secret prefix of 8+ characters at the end of a row and its suffix at the start (after indent) of the
  next row (the `redactSecretPieces` rule, on cells); a row that ends inside an app URL masks the head of the next
  row up to its first space.
- Generic long hex runs are **not** masked in terminal mode (git hashes, ids would vanish); the known secrets and
  their pieces are.
- The window title (OSC 0/2) and any OSC are never forwarded (frames carry only cells, SGR, cursor, modes).
- Prototype check: a reply containing `http://127.0.0.1:<port>/#token=<64 hex>` and the bare 64-hex value (a fake
  secret given to the filter), plus the echo of the typed prompt wrapping over two rows: every visible frame was
  masked (`•`), redaction in 102 of 136 frames while on screen, and after scrolling back up the client's screen held
  no piece of 8+ characters of the secret and no app URL.

Limit to state plainly: terminal mode is a shell. A user (or a token thief, if restriction 2 fails) can make Claude
print a secret transformed (base64, reversed). The filter stops accidental exposure on screen; restrictions 1-2
are what stop misuse.

## What changes for a conversation in terminal mode

Stops working (in that mode; chat mode is one click away):

- The bubbles view: search inside the conversation, export, quick replies (⚡), the next-message suggestion in the
  composer (the TUI shows its own), links from messages to the side panel, image paste through the app's composer.
- Slash-command buttons (`/model`, `/effort`, `/status`…) through a second attach: they type into the open terminal
  or are hidden.
- The session screen in the side panel (it is now the main view).

Keeps working:

- The session list, the overview panel, states and "waiting for you" (from `claude agents` and the transcript).
- Transcript-based notifications and the busy/idle state; the chat view rebuilds from the transcript when the user
  switches back.
- Cross-conversation search (transcripts).
- App messages already queued are still delivered by the waiter at turn end; the toggle should warn when the
  session has a queue.

## Windows

- No `script`. A pseudo-terminal needs ConPTY through `node-pty`. node-pty 1.1.0 ships prebuilds of **30 MB
  (win32-x64) and 28 MB (win32-arm64)** (`conpty.dll` and `OpenConsole.exe` included); macOS prebuilds are 68-140 KB;
  Linux has none (built from source here). It is a devDependency today.
- `plugin/dist` is committed, so shipping node-pty means 30 MB of binaries in git per platform and release, or a
  download on first use into `~/.ai-chat-center` (pinned version and hash).
- Unknown and not testable here: whether `claude attach` and the background daemon work the same on Windows.
- `typeCommand` and the session screen already refuse Windows. **Leave Windows out of v1**; the toggle is hidden
  there. Revisit with the "Instalação mais fácil no Windows" item.

## Open questions for the author

1. Approvals from the app (idea 20): accept them in terminal mode under the restrictions above (local, off by
   default, turned on with `/cc terminal on`)?
2. Should `/cc terminal on` be per machine (config) or need a confirmation each time the hub starts?
3. Agent view: block it (kill and reattach, as proposed), or allow it with a confirmation since it is the same user?
4. Keep the app's `/model` / `/effort` buttons in terminal mode (typed through the open terminal) or hide them?
5. Resize fights with a real terminal attached at the same time: accept "last one wins, the app re-asserts on focus"?
6. Keep an attach open in chat mode to get suggestions (~55 MB per session)? Probably not; listed for completeness.
7. Mobile (idea 21): terminal mode stays off for paired devices. Agreed?

## Live test plan (after approval and implementation)

Use one throwaway background session, an isolated hub (`AI_CHAT_CENTER_HOME`, `AI_CHAT_CENTER_PORT`), and remove
the session at the end (`claude stop`, `claude rm`).

1. Enable with `/cc terminal on`; check that `PUT /api/config` with `terminalMode` from the app is refused.
2. Open a background conversation, switch to Terminal: first paint under 0.5 s; type, echo feels instant;
   Esc interrupts a turn; Tab takes a suggestion; a permission prompt (default mode, ask for a Bash command) can be
   answered.
3. Scroll a long answer with the wheel and PgUp/PgDn; check colours (truecolor), emoji and accents in light and
   dark themes.
4. Resize the window: the TUI redraws at the new size. Attach the same session from a real terminal: both mirror;
   the app re-asserts its size on focus.
5. Press ← at an empty prompt and Ctrl+C twice: the app never shows the agent list; the attach reopens with a
   notice.
6. Run `/cc` again in that session (prints the link) and scroll back to it: no address, token or key piece visible;
   copy the screen and paste it somewhere: masked.
7. Switch conversation and back: the attach closes and reopens (`ps`: no leftover `claude attach`). Stop the hub
   with a terminal open: no orphan `script`/`claude attach`. Kill the attach: the app shows "Reconectar", the
   session keeps running.
8. Memory and CPU with one terminal open while streaming: `ps -o rss,pcpu` on the hub and the attach (expect
   ~55 MB private for the attach, a few % of one core).
9. With remote access/pairing on (when idea 21 exists): terminal routes 403, toggle hidden.
10. Windows: toggle hidden, chat mode unchanged.
