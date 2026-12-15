# Switching the permission mode from the app

Date: 2026-12-15. Backlog item "Trocar o modo de permissão pelo app" (asked 2026-12-11). Reference: the author's
screenshot of the Claude Desktop "Permission mode" menu (2026-12-15). Status: approved by the author on 2026-12-15 (see "Author's decisions"), implemented in 0.12.0.

## Goal

Today the app only shows the session's permission mode (a chip with the shield icon, read from the `permission_mode`
the hooks send and stored in `meta/<sid>.json`). The chip becomes a button that opens a "Permission mode" menu, as in
Claude Desktop: one row per mode, each with a one-line explanation, a ✓ on the current one, disabled rows saying why.
Choosing a row switches the mode of the live session. The "+" (new session) dialog gets an "Initial mode" field.

## Findings (Claude Code 2.1.347, checked 2026-12-15)

### How the mode changes in a live session

- **Shift+Tab cycles** the mode at the prompt. Verified live on a background session started for the test
  (`claude --bg --permission-mode manual`, no prompt, removed afterwards), through `claude attach` in a
  pseudo-terminal sending `ESC [ Z`, reading the screen with `@xterm/headless`:
  `manual → acceptEdits → plan → auto → manual → …`. The documented full cycle is
  `default → acceptEdits → plan → [bypassPermissions] → [auto] → default`; the bracketed modes appear only when
  available in that session. `dontAsk` is never in the cycle (only `--permission-mode dontAsk`).
- **`/plan`** ("Turn on plan mode or view the plan") switches to plan at once. Verified live: typed at the idle
  prompt it turned plan mode on with no model call, but it **writes three lines into the transcript** (the
  local-command caveat, `<command-name>/plan`, "Turned on plan mode"), which the chat would show. There is no slash
  command for the other modes. Decision: Shift+Tab only, so every mode uses the same path and nothing shows in the
  chat.
- **The mode survives the attach closing**: after detaching and attaching again, the footer still showed the new mode.
- **No mode is written to defaults.** Unlike `/model` and `/effort`, cycling changed nothing in
  `~/.claude/settings.json` (`permissions.defaultMode` stayed `auto`).
- **Availability:**
  - `auto` is in the cycle "when auto mode is available": not when `disableAutoMode` is set in managed settings, or
    the account or provider does not have it ("Cannot transition to auto mode: gate is not enabled").
  - `bypassPermissions` is in the cycle only when the session was started with it enabled: `--permission-mode
    bypassPermissions`, `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions` (adds it to the cycle
    without turning it on) or `permissions.defaultMode: "bypassPermissions"`. Claude Code refuses it otherwise ("the
    session was not launched with --dangerously-skip-permissions") and when it is disabled by settings
    (`permissions.disableBypassPermissionsMode: "disable"`).
  - **Sessions the app starts (`+`, Resume, schedules) never pass any of those flags, so bypass is never available in
    them today.** It is only reachable in a background session the person started by hand with one of those flags.
- **Mode names.** The CLI takes `manual` (alias of `default`); the hooks always send `default` for Manual. The app
  maps both explicitly: it shows and stores `default`, and passes `manual` to `--permission-mode`.

### How to confirm the change

- **No hook fires on a mode change.** The hook list (35 events) has none for it; `ConfigChange` is about settings
  files. The hooks that carry `permission_mode` (UserPromptSubmit, Notification, Stop in the waiter, tool hooks) run
  only when a turn happens. An idle session switched with Shift+Tab reports nothing until the next message.
  Not verified live with `/cc` connected (the probe session was not connected), but nothing in the docs or the
  transcript (Shift+Tab added no transcript line) suggests otherwise.
- **The status line re-runs when the permission mode changes**, but its documented input carries no permission mode
  (its `mode` is the vim mode). Not usable.
- **The screen is the confirmation.** The footer under the prompt shows the mode at once:
  `⏸ manual mode on`, `⏵⏵ accept edits on (shift+tab to cycle)`, `⏸ plan mode on (…)`, `⏵⏵ auto mode on (…)`, and,
  from the docs, `⏵⏵ bypass permissions on` and `⏵⏵ don't ask on`. Verified for the first four.

So the hub confirms by reading the footer in the same attach that sends the keys, stores the new mode in
`meta/<sid>.json` itself (`setMode`, display-only, the same field the hooks write), and fans out `sessions`. The next
hook overwrites it with what Claude Code reports, which reconciles any difference.

## Decisions

From the author (2026-12-15), not to be asked again:

1. Switching is allowed in **chat mode and terminal mode** for Manual (`default`), Accept edits (`acceptEdits`),
   Plan (`plan`) and Automatic (`auto`).
2. **Bypass permissions (`bypassPermissions`) only in terminal mode.** In chat mode the row is disabled with "Only in
   terminal mode". It is also disabled where Claude Code does not offer it (see "Availability" below).

From this design:

3. **Shift+Tab, one press at a time, each checked on screen** (see "Hub"). Never free text: the route takes a mode
   from a fixed list and the hub sends only the fixed key `ESC [ Z`.
4. **Idle sessions only** (open question B). While the session works, the rows are disabled with "Available when
   the session finishes the turn" (in terminal mode: "…or press Shift+Tab in the terminal"). No pending choice
   applied later: queued app messages are delivered at the end of the turn too, so a pending switch could land
   after the next turn has already started in the old mode.
5. **Window sessions** (Claude Code in a terminal window) cannot be switched: the app has no way to type into them.
   The chip still opens the menu (so the explanations are readable) with every row disabled and one line:
   "Change it in the terminal (Shift+Tab)". A hub on Windows: disabled, "Not available on Windows yet: change it in
   the terminal", as the model chip does.
6. **`dontAsk`** is shown as the current row only when the session is in it (started with `--permission-mode
   dontAsk`). It is never offered as a target (not in the cycle), and the other rows are disabled with "Started in
   Don't ask: change it in the terminal": leaving it is one-way (the app could never bring it back).
7. **New session (`+`)**: an "Initial mode" field with Default (Claude Code's setting: no flag), Manual, Accept
   edits, Plan, Automatic. No bypass (open question D). Schedules keep their own two-mode list.

## Author's decisions (2026-12-15)

The open questions below were answered by the author on 2026-12-15:

- **A. No confirmation for Accept edits and Automatic.** Bypass permissions (terminal mode only) gets an inline
  confirmation in its menu row: "Runs everything without asking. Switch?" with Switch / Cancel. (First answered
  "no confirmation at all", then corrected by the author to the recommendation.)
- **B. Busy session: refused.** The rows are disabled until the turn ends, and the routes answer 409 `busy`.
- **C. Passing through other modes is accepted.** The app sends no message while the chip shows "Switching…".
- **D. The "+" does not offer "allow Bypass permissions"** for now.
- **E. Claude Desktop's names** (Manual, Accept edits, Plan, Automatic, Bypass permissions; pt-BR Manual, Aceitar
  edições, Planejamento, Automático, Ignorar permissões) everywhere, the chip included. Schedules keep their own.
- **F. Chat mode never stops on Bypass:** landing on it when it is not the target presses again at once. If the
  attach ends right there, the chip shows the real mode and an error.

## Open questions (as asked, kept for the record)

A. **Confirm before a mode that acts alone?** When leaving Plan or Manual for Accept edits, Automatic or Bypass
   permissions. Found: Claude Code switches to every mode with no confirmation, Shift+Tab included ("switches
   permission modes without a confirmation prompt"); Claude Desktop's menu does not confirm either. Bypass already
   asks once, when the session starts with it allowed. Recommendation: **no confirmation for Accept edits and
   Automatic** (the row says what it does, the chip shows the new mode right away, and it is undone with one more
   choice), and **an inline confirmation only for Bypass permissions** (a second line in the row: "Runs everything
   without asking. Switch?" with Switch / Cancel), which is reachable only in terminal mode anyway.

B. **Busy session: refuse or wait?** Recommendation: refuse (decision 4). The alternative is the "will be applied
   when the session finishes" behaviour of the model chip, with the ordering problem described there.

C. **Passing through other modes.** The cycle goes one way only, so Plan → Manual passes through Automatic (and
   through Bypass, where available), each for well under a second, at the idle prompt. Nothing runs at an idle
   prompt, but an app message delivered by the waiter in that instant would start its turn in the passing mode (the
   hub's "typing" marker is in the hub's memory; the waiter does not read it). Recommendation: accept it (the same
   window exists today for `/model`), keep the presses fast (about 300 ms each), and have the app not send messages
   while the chip says "Switching…".

F. **Passing through Bypass in chat mode.** This bends decision 2, so it is a question of its own. In a session
   started by hand with Bypass allowed, Plan → Manual (or → Automatic) from chat mode passes through Bypass for a
   moment. If the attach dies right there (rare), the session stays in Bypass, switched from chat mode; the chip
   shows it (the hub stores the mode it read last) and the error says so. Options: (1) allow the transit, as an
   intermediate step and not a choice; (2) in chat mode, stop before pressing into Bypass and answer "switch in
   terminal mode" (the hub sees Bypass is next only after landing on it, so in practice: on landing on Bypass in
   chat mode, press once more at once and never stop there). Recommendation: (2) in the "press again at once" form:
   the transit stays possible but never ends in Bypass unless the attach dies in that instant, which is then
   reported. Sessions the app starts never have Bypass, so this only touches sessions started by hand.

D. **Should `+` offer "Allow Bypass permissions" (`--allow-dangerously-skip-permissions`)?** Without it, the Bypass
   row will be disabled in every session the app starts, so the author will only see it work in a session started
   by hand. Recommendation: **not now**. It would add a flag that lowers a safety default to an app-started
   session, and the first interactive start with Bypass enabled asks the person to accept responsibility (documented
   for interactive starts; what a background session started by the app does with that dialog is not verified, and
   it was not probed, because accepting it writes `skipDangerousModePermissionPrompt` to `~/.claude/settings.json`).
   Revisit if the author wants it.

E. **Mode names** (departs from the brief, which said to reuse the schedules' names). The menu uses Claude Desktop's names: Manual, Accept edits, Plan, Automatic, Bypass permissions
   (pt-BR: Manual, Aceitar edições, Planejamento, Automático, Ignorar permissões). Schedules call Manual "Ask
   everything" ("Pergunta tudo"). Recommendation: keep the schedules' wording (it says what a run does) and use the
   new names everywhere else, the chip included (today it shows "default", "auto mode", …).

## Hub

### Routes

Two routes, one per transport, both behind the same Host/Origin and token checks as every session route:

- **Chat mode:** `POST /api/sessions/<sid>/permission-mode`, body `{ mode }` (`SessionRoute` in
  `routes/background.ts`, next to `command`). Attach path.
- **Terminal mode:** `POST /api/sessions/<sid>/terminal/mode`, body `{ mode }`, with the `x-terminal-ticket` header
  of the open terminal, checked with `ticketOk` like `terminal/input` (`routes/terminal.ts`). Terminal path. The
  ticket already lets that view send any key, Shift+Tab included, so this route adds no authority; it only does the
  presses and the reading for the person.

- `mode` must be one of `default`, `acceptEdits`, `plan`, `auto`, `bypassPermissions` (`PERMISSION_TARGETS`,
  `src/shared/`). Anything else: 400 `invalid-mode`. `manual` is accepted and read as `default`.
- Session checks, in order, with the existing helpers: registered and active (404); not on Windows (501); listed by
  `claude agents` as a background session with a short id (else 409 `not-background`, the window case); not busy
  (`typeBlocked` minus the terminal check: 409 `busy`); not already being typed into (409 `busy`).
- **Chat route with a terminal open** (in another tab): 409 `terminal-open`, as `command` does; the app's chat view
  in that case shows the rows disabled with "Open in terminal mode to switch".
- **Bypass rule:** `bypassPermissions` is accepted only by the terminal route (valid ticket). The chat route answers
  403 `bypass-terminal-only`. The hub decides, not the UI.
- Already in the target mode (screen shows it): 200 with no key sent.
- Answers: 200 `{ ok: true, mode }` (the mode read on screen); 409 `mode-unavailable` (a full cycle never showed the
  target; the session is back where it started); 409 `not-at-prompt` (no free prompt on screen: a dialog, the agents
  view, a turn starting); 502 `not-confirmed` with `{ mode }` when known (the footer could not be read after a
  press, or the attach ended mid-cycle). Every failure that moved the mode stores the mode actually read last, so
  the chip never shows a mode the session is not in.

### Switching loop (both paths)

A pure function over a small screen interface, so both paths and the tests share it:

```ts
interface ModeScreen {
  /** The rendered rows of the visible screen. */
  rows(): Promise<string[]>;
  /** Sends Shift+Tab (ESC [ Z). */
  shiftTab(): Promise<void>;
}
switchMode(screen, target, { maxPresses: 6, settleMs: 300, timeoutMs: 1500 }): Promise<ModeResult>
```

1. Read the screen. It must show a **free prompt**: the input row (`❯ ` between two horizontal rules) and, below it,
   a footer row that matches one of the known labels. Otherwise stop with `not-at-prompt` and press nothing. The
   prompt marker alone is not enough: Claude Code's selection dialogs (permission prompts, plan approval, questions)
   use `❯` as their cursor too, and Shift+Tab at a plan approval **approves the plan** (documented).
2. Parse the mode from the footer (`/(⏸|⏵⏵) (manual mode|accept edits|plan mode|auto mode|bypass permissions|don't
   ask) on/`). An unknown or cut footer (the terminal can be 20 columns wide on a phone) fails closed: `not-confirmed`,
   nothing pressed.
3. Current = target → done. Otherwise press, wait until the footer changes (poll every 100 ms, up to `timeoutMs`),
   check again that the prompt is free, parse, repeat. **Any mode seen twice** → `mode-unavailable` (stop: a full
   cycle without the target; covers a start outside the cycle too). More than `maxPresses` → `not-confirmed`. On
   the chat route, landing on Bypass when it is not the target presses again at once (question F).

**The free-prompt signature is provisional.** The probe printed only the last non-blank rows (the footer), so the
rows around `❯` and what a dialog draws were not seen. Phase 2 starts by capturing full screens on a test session
(idle prompt in each mode, a permission prompt, a plan approval, the `/model` picker open, a turn running) and
saving them as test fixtures; the signature is written from those, before the loop.

Done in phase 2: the idle prompt in each of the four modes, with text typed, with the slash suggestions open and
with the help dialog open (`test/fixtures/claude-code/2.1.347/mode-screens/`). A permission prompt, a plan approval
and a running turn could not be captured: sending a prompt to the test session was refused by the automatic
permission check of the session doing the work. The signature therefore also refuses any `❯` cursor drawn after an
indent near the prompt box (the shape of every selection list seen), and the dialog case stays a live check.

Attach path: a new `withAttach(bgId, fn)` in `bgSessions.ts`, built from `typeCommand`'s spawn of `script … claude
attach` (same env, same `❯` wait, same kill at the end), feeding the output into a headless xterm (as
`sessionScreen.ts` does) for `rows()`, and writing `\x1b[Z` for `shiftTab()`. It never writes anything else.
`typing` holds the session during the attach path, as for commands, so a terminal cannot open in the middle
(`terminal` POST answers `command-typing`).
Terminal path: `TerminalManager.switchMode(sid, …)`: `rows()` from the session's `TerminalMirror`, `shiftTab()`
written to the attach directly. It does not use `typing` (no second attach, so another tab may still join). While
it runs (about 2 s at most) the person's own keys are held back: `input()` returns false, which the app already
handles by sending the same keys again shortly (the 429 `terminal-busy` path). So text and Enter typed meanwhile
cannot start a turn in a passing mode, and a Shift+Tab of their own cannot confuse the loop.

After the loop, when a mode was read: `setMode(sid, mode)` and `fanOut({ type: 'sessions' })`. Logs: the session,
the target and the result, never screen content.

### New session

`POST /api/sessions` accepts `permissionMode` ∈ `default | acceptEdits | plan | auto` (new list
`NEW_SESSION_MODES`); `startInBackground` passes `--permission-mode` with `default` written as `manual`. The
schedules keep `PERMISSION_MODES = ['manual', 'auto']` and their own check, so a schedule still cannot ask for plan
or acceptEdits. If auto is not available, Claude Code starts the session in its default mode; the chip then shows
what the session reports.

## App

- **The chip** (`ModeMenu`, new component next to `SessionControls`): the shield icon and the mode name, a chevron
  when it can open. Chat mode: where it is today, in the composer's controls. Terminal mode: the composer is not
  shown, so the same chip goes into the header tools, first in the group (the group is right-aligned, so the
  buttons after it do not move); on narrow screens only the icon shows, as with the Chat/Terminal labels.
- **The menu** ("Permission mode"): five rows (Manual, Accept edits, Plan, Automatic, Bypass permissions), each with
  its name, one explanation line, a ✓ on the current one; plus "Don't ask" as the current row when the session is
  in it. Keyboard: arrows, Enter, Esc, and 1 to 5 while it is open. Disabled rows keep their explanation and add the
  reason: "Only in terminal mode", "Not available in this session", "Available when the session finishes the
  turn". After a `mode-unavailable` answer, that row stays disabled for the session until the page reloads.
- **States:** choosing a row closes the menu and the chip shows "Switching…" (spinner, disabled) until the route
  answers; the chip then shows the mode the hub read. On an error the chip goes back to the mode it had, with a short
  error line next to it, as the model chip does ("Couldn't switch the mode", "Not available in this session",
  "The session is busy"). While switching, the composer does not send (decision C).
- Explanations (en / pt-BR):
  - Manual: "Asks before editing files or running commands." / "Pergunta antes de editar arquivos ou rodar comandos."
  - Accept edits: "Edits files without asking; asks before the rest." / "Edita arquivos sem perguntar; pergunta
    antes do resto."
  - Plan: "Reads and plans, changes nothing until you approve the plan." / "Lê e planeja; não muda nada até você
    aprovar o plano."
  - Automatic: reuses the schedules' line: "Claude Code approves by itself what is safe…" / "O Claude Code aprova
    sozinho o que for seguro…", shortened to one line.
  - Bypass permissions: "Runs everything without asking. Only for isolated environments." / "Roda tudo sem
    perguntar. Só para ambientes isolados."
- **New session dialog:** an "Initial mode" select under Model and Effort, with the same names and lines; Default
  first ("Claude Code's setting").
- Light and dark themes, a conversation with a background, and the phone layout (the menu opens upward from the
  footer chip and downward from the header chip, full width under 640 px).

## READMEs and changelog

README (both languages): the background sessions paragraph adds "switch their permission mode", and Limitations adds
"Bypass permissions is switched only in terminal mode, and only in a session started with it allowed; in a terminal
window, use Shift+Tab". CHANGELOG: one line for the menu, one for the initial mode.

## Tests

Hub (`test/hub`): the switching loop against a fake screen (target reached in 1 to 4 presses; already there; not in
the cycle → back at start, `mode-unavailable`; a dialog on screen → nothing pressed; unknown or cut footer →
nothing pressed; a start outside the cycle (`dontAsk`) stops at the first repeat; footer stops changing mid-cycle →
`not-confirmed` with the last mode stored; chat route landing on Bypass presses again); the chat route (invalid
mode, `manual` read as `default`, window session 409, busy 409, terminal open 409, Windows 501, bypass refused 403,
`setMode` and fan-out after success); the terminal route (bad ticket 403, bypass accepted, input held while
switching); `POST /api/sessions` with each initial mode and an invalid one; schedules still refuse plan. Footer and
free-prompt parsing against the screens captured at the start of phase 2 (fixtures).

UI (`ui/src`): the menu opens from the chip; ✓ on the current mode; disabled rows with their reasons (bypass in chat
mode, window session, busy); "Switching…" while the request runs; the error line and the old mode on failure; the
chip in the header in terminal mode; the initial mode field in the new session dialog.

## To check live (after the build)

- A background session: Plan, then Accept edits, then back to Manual (passes through Automatic); the chip and the
  next turn's hook agree.
- Terminal mode: the same, watching the footer change on the real screen; Bypass in a session started by hand with
  `--allow-dangerously-skip-permissions`; Bypass disabled in chat mode.
- A window session: the menu opens disabled with "Change it in the terminal (Shift+Tab)".
- A new session started in Plan from `+`.
- **Not verified in phase 1:** a dialog on screen (permission prompt, plan approval) refusing the switch; Bypass in
  a background session; `dontAsk` sessions; which mode a session resumed from the app starts in (the transcript
  keeps a `permission-mode` entry; not checked whether `--resume` restores it); the footer text on Claude Code versions before 2.1.347 (the minimum is 2.1.333).
