# Send now, without waiting for the end of the turn (design)

Backlog item "Enviar agora, sem esperar o fim do turno". The author presses Enter too early, or remembers
something right after, and the addition changes what Claude is about to do. Waiting for the end of the turn
makes Claude work on the incomplete instruction. Asked: a **Send now** button on the queued bubble and a
shortcut (Ctrl+Enter) that put the message into the running turn. The security rule stays: the message is
signed and carries the key.

## Investigation (2026-12-01, Claude Code 2.1.333, Linux, Haiku)

Throwaway project with its own `.claude/settings.json` hooks (shell scripts writing timestamps), sessions started
with `--setting-sources project,local`; the real plugin and hub were never involved. Latency = from "the app
sends" to Claude's first action on the message. Turns used `sleep 6` tool calls, so the expected latency is "rest
of the current tool call + one model call (~1-2 s)".

| Path | Works mid-turn? | Measured latency | No tool calls (pure text / long thinking) | Signature + key | Platforms | Main risks |
|---|---|---|---|---|---|---|
| **A. PostToolUse hook** delivers the inbox | Yes, both forms | 6.4 / 5.4 / 2.4 s (plus 5.2 s in a first run) | Never fires: waits for the end of the turn (the waiter delivers then) | Preserved, but arrives under a new label ("PostToolUse:Bash hook blocking error" or "PostToolUse:Bash hook additional context"): the trust rule in `cc.md` must list it | All (plain hook) | A new synchronous hook on every tool call of every connected session (node start ~50-100 ms per call); two delivery paths racing for the inbox |
| **B. Type via `claude attach`** | Yes, background sessions only | 6.5 / 7.3 / 5.4 s (includes ~1.5 s attach + settle) | Queued by Claude Code until the turn ends | **Lost**: arrives as "The user sent a new message while you were working" (genuine user input). Can be rebuilt with a typed reference + UserPromptSubmit `additionalContext` (tested, works) | Linux/macOS bg sessions only. No attach for terminal sessions ("No session matching"). Windows: no `script`, already unsupported | Weakens the trust model (typed text = the user, could count as approval); multi-line needs bracketed paste (arrives wrapped in `<pasted_content>`); fragile screen scraping |
| **C. Esc via attach, then type** | Delivers immediately | ~2.7 s from Esc to Claude acting (Esc + 1.1 s typing) | Works (interrupts generation) | Lost (as B) | As B | Kills the running tool call ("Request interrupted by user for tool use"); Claude then stopped and asked whether to resume instead of continuing the task |
| **D. The running asyncRewake waiter exits 2 now** | **Yes** | bg: 6.9 / 7.0 / 3.0 s; terminal: 2.5 / 7.1 / 4.0 s; previous turn's Stop waiter: 7.0 s | Injected right after the turn ends, as the next turn (~5 s in the test = rest of the generation) | **Preserved, identical text** to today's end-of-turn delivery (same "Stop hook feedback" task-notification, same keyed blocks) | All the platforms the waiter already supports (terminal and background sessions) | Needs the waiter to bypass the busy marker for "now" messages; the UserPromptSubmit hook fires again for the injected notification |

**Chosen: D.** It keeps the exact signed + keyed hook-feedback path, needs no new hook and no attach, works for
terminal and background sessions, and on every OS the waiter runs on.

Findings for D:

- Mid-turn, Claude Code does not wait for the end of the turn. The hook output becomes a queued
  `task-notification` (transcript: `queue-operation` + `attachment: queued_command`, `commandMode:
  "task-notification"`) and is injected **with the next tool result**, inside the same turn. Claude acts on it in
  the next model call and goes on with the task (the running tool is not interrupted).
- The text sent to the model is the same as today's end-of-turn wake-up: `… <task-notification><summary>Stop hook
  feedback</summary></task-notification> <system-reminder>Stop hook blocking error from command
  "UserPromptSubmit": [AI Chat Center message id=… key=…] … [/AI Chat Center message]`.
- The previous turn's **Stop** waiter (the one that may still hold the lock during the next turn) behaves the
  same.
- Several deliveries per turn work: after each injection Claude Code fires `UserPromptSubmit` for the notification,
  which starts a fresh `prompt` waiter.
- No tool calls: the notification is queued at once but injected only when the turn ends, as a new turn. No worse
  than today; the app says "at Claude's next step (or when the turn ends, if Claude isn't using tools)".
- Not tested: a delivery while a permission dialog or AskUserQuestion is open, or while a subagent runs; a very
  long single tool call (the message then waits for that tool to finish). macOS and Windows were not run.

## The "now" mark: a marker file next to the message

A queued message `<name>.msg` is marked "send now" by an empty file `<name>.msg.now`, written by the hub.

Why a marker and not a flag in the signed message: the signature is `v2|sid|id|createdAt|text`. A flag inside the
message would have to be covered by the signature (else anyone could flip it) and that changes the signed payload
and `PROTOCOL`, or needs a second signature format. The marker needs neither, and it is safe because it carries
nothing: it only changes **when** the waiter takes an already queued message. A forged marker can at most make a
valid signed message arrive earlier. Every check stays exactly as it was: the drain's claim marker and rename,
the signature, the replay check (`delivered`), the future date, the connection date, the parent pid and the lock,
the 30-minute resume cut. A forged message with a marker is kept aside as `.unsigned` like any other (tested).

Also: marking a queued message later (the bubble button) needs no re-signing, and the hub never rewrites a
message just to mark it.

### Inbox (src/core/inbox.ts)

- `enqueue(sid, text, { now })` writes the marker first, then renames the message in: a waiter never sees the
  message without its marker (it only reads markers whose `.msg` exists).
- `markNow(sid, id)`: under the drain's own claim marker (`<name>.msg.claim`, `wx`), checks that the `.msg` is
  still there and writes the marker. A drain holding the claim, or one that renamed the file first → `gone`. A
  message in edit → `editing`.
- `lastNowMessage(sid)`: the last queued message (name order = queue order) that has a marker. A marker whose
  message is in edit or gone does not count.
- `drain(…, { upTo })`: only the files whose name sorts at or before `upTo`. The drain removes the marker of every
  message it judged.
- Markers are never listed (they do not end in `.msg`). `cancelQueued` removes the marker (queued or in edit),
  `clearInbox` removes markers, `sweepClaimed` removes an orphan marker (no `.msg` and no `.msg.editing`) once it is
  a minute old (a younger one may belong to an `enqueue` in progress).
- Edit (0.6.18): `beginEdit` renames only the `.msg`, so the marker stays and `restoreEdited` gives back the message
  exactly as it was, still "now". `resendEdited(…, { now })` decides anew: the marker is set with `now`, removed
  without it.
- `inboxState` flags queued messages that have a marker (`now: true`).

### What goes now: the queue up to and including the marked message

While a turn runs, the waiter delivers every queued message up to and including the **last** one marked now, in
queue order. Messages queued after it wait for the end of the turn. Messages in edit are never delivered.

Why not just the marked one: the queue is first in, first out, and the author sees it so. A message sent before
the urgent one was sent to be read before it; delivering only the urgent one would reorder the conversation, and
the earlier one would then arrive at the end of the turn after Claude acted on the later one. Delivering both keeps
the order the author typed them in.

## Waiter (src/hooks/waiter.ts)

The loop used to skip draining while settling (a prompt waiter's first 3 s) or while the busy marker existed.
Now, in those two cases, it asks `lastNowMessage`; when there is one, it drains with `upTo` (same judge, same
`recordDelivered`) and exits 2 with the same `wrapMessages` output. Claude Code injects it after the current tool
call.

- The settle delay does not apply to a "now" drain: it only exists so that a normal message is not delivered into
  the turn that just started, which is exactly what "now" wants.
- After a mid-turn delivery the turn is still running: the waiter does **not** clear the waiting state (it did after
  an end-of-turn delivery), and it never touches the busy marker. The prompt hook that runs for the injected
  notification refreshes both (`setBusy`, `clearWaiting`).
- The next waiter: the injected notification fires `UserPromptSubmit`, which starts a new prompt waiter; it holds
  the lock for the rest of the turn and can deliver another "now" message. At the real end of the turn, Stop starts
  a waiter that clears the busy marker (it is older than that waiter) and delivers the rest. If no prompt waiter
  starts, the Stop waiter still delivers the rest.
- A line in `waiter.log` records each "send now" delivery (never stderr).

### Turn origin

The prompt hook runs `setTurnOrigin(promptOrigin(prompt, key))` for the injected notification. Its prompt holds the
keyed block, so the running turn becomes `app` from then on. The turn origin is used only by the AskUserQuestion
hook (answer from the app when the turn came from the app and the app is open): after the author spoke to this turn
from the app, a question later in the same turn goes to the app too. That is the sensible behaviour; nothing in
the app shows the origin, so nothing else changes.

## Transcript (src/hub/transcript/parse.ts, suggestions.ts)

A mid-turn delivery is recorded only as `attachment: queued_command` with `commandMode: "task-notification"` (there
is no user entry), so the parser now reads the keyed blocks of such an attachment the same way as a user entry: only
blocks with a trusted key, never in a sidechain. A delivery can be recorded twice (a queued notification and the
user entry of the turn it starts, seen in the investigation): the parser shows each app message id once. The quick
reply suggestions read it too.

## Hub

| Route | Answer |
| --- | --- |
| `POST /api/sessions/<sid>/messages/<id>/now` | 200; 409 `already-delivered` (taken or being taken by the waiter); 409 `editing` (in edit) |
| `POST /api/sessions/<sid>/messages` `{text, now: true}` | 202 `{id}`: queued already marked |
| `PUT /api/sessions/<sid>/messages/<id>` `{text, now: true}` | 202: resend of an edit, marked |

Behind the token like every `/api` route; a bad session id or a non-uuid message id is a 404; only a literal
`now: true` counts. Provider: `send(sid, text, { now })`, `resendQueued(…, { now })`, `sendQueuedNow(sid, id)`
(serialised per session with the 0.6.18 queue operations). `pendingAppMessages[].now` tells the app (and other tabs)
which queued messages are marked; the marked ids are part of the list's change signature.

## App

- `QueuedBubble`: **Send now** next to **Edit** and **Cancel** (44 px touch height, `title` explains it). A marked
  message shows "sending now — arrives at Claude's next step (or when the turn ends, if Claude isn't using tools)"
  instead of "queued — delivered when Claude finishes", and has no Send now button; it can still be edited or
  cancelled. No Send now on a message in edit.
- Ctrl+Enter, or ⌘+Enter on macOS, in the message field sends as now. When the session is idle the message is
  delivered at once anyway (the marker is harmless: the drain takes and removes it). While editing a queued
  message, Ctrl+Enter resends it as now; plain Enter resends it as a normal message.
- 409 `already-delivered` shows the 0.6.18 warning "This message was already delivered."; 409 `editing` says "This
  message is being edited: send it again to deliver it."
- ↑/↓ history and edit mode work as before (the history ignores keys with Ctrl/⌘).
- The keyboard hint mentions Ctrl+Enter. Strings in `en.json` and `pt-BR.json`.

## cc.md

The trust rule said a block is trusted when it "arrives as hook feedback from the AI Chat Center waiter (the Stop,
SessionStart or UserPromptSubmit hook feedback that wakes this session)". It now adds that with "send now" it can
also arrive in the middle of a turn, after a tool call, and is then taken into account in the work in progress. The
two conditions (waiter hook feedback, exact key) are unchanged. Sessions connected before this change still have the
old wording; the mid-turn text is the same hook feedback, and the live check below was run with the new wording.

## Live check (2026-12-02, Claude Code 2.1.334, Linux, Haiku, terminal session)

Isolated `AI_CHAT_CENTER_HOME` and `AI_CHAT_CENTER_PORT`, the plugin built from this branch in a temporary copy,
`--plugin-dir` + `--setting-sources project,local`, driven with `scripts/e2e/drive-session.mjs`. The app asked for
ten sequential `sleep 6` calls and to `echo SEEN <word>` on any CODE- word.

- `CODE-NOW1` sent now during the first sleep: taken by the waiter 40 ms after the POST, injected after that sleep;
  Claude ran `echo SEEN CODE-NOW1` and went on with the sleeps. The hub showed it as an app message at once.
- `CODE-LATER` sent normally, then `CODE-NOW2` sent now: both delivered together, in that order, mid-turn (the new
  prompt waiter of the first injection did it), and both echoed. The turn finished all ten sleeps.
- After the turn, a now message to the idle session was delivered and answered like a normal one; no marker was
  left in the inbox.

## Not covered

- A "now" message while a permission dialog or AskUserQuestion is open, or a subagent runs, or during a single very
  long tool call: it waits for that step to end. macOS and Windows were not run live.
- Background sessions were not run live with this code (the investigation measured D there too).
