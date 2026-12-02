# Next-message suggestion in the app (design)

Backlog item "Sugestão da próxima mensagem". After a turn, Claude Code shows a dim suggestion of the next
prompt in its prompt box (Tab takes it). Asked: show the same suggestion in the app's field, as grey text, taken
with Tab, → or a tap, never sent by itself, separate from the quick replies (⚡).

## Investigation (2026-12-02, Claude Code 2.1.334, Linux, Haiku)

Throwaway sessions in an empty trusted folder, `--setting-sources project,local`, probes loaded with
`--plugin-dir`; the real hub and sessions were never involved. Findings:

| Source | Sessions | Has the suggestion | Cost | Stability |
| --- | --- | --- | --- | --- |
| **A. Hooks module (mod) on `prompt.suggest`** | terminal and background | every suggestion Claude Code actually shows, exact text, 0.5-1.5 s after `Stop` | none (in-process event) | early-access API, typed and documented |
| **B. `<config>/jobs/<bgId>/state.json` → `suggestedReply`** | background only | only when the turn ended "blocked" (Claude asked something) | one small file read | undocumented internal file (the `claude agents` view uses it for Tab) |
| C. `claude logs <bgId>` screen, dim text after `❯` | background only | as A, while on screen | ~0.6 s and ~143 MB per call | fragile (layout, SGR 2) |
| D. `SubagentStop` command hook | both | the raw text before Claude Code's filters | none | unusable alone: same event for recaps and refusals, `agent_type: ""` |

Transcripts carry no suggestion text, only `promptSource: "suggestion_accepted"` on a user entry when one was
taken in the terminal. `claude agents --json` has no suggestion field.

The real limit is **when Claude Code makes a suggestion at all** (read from the 2.1.334 code, confirmed live):

- Terminal session: only while the terminal does not report itself blurred (focus reporting). With the author in
  the app and the terminal window unfocused, no suggestion is generated.
- Background session: only with a client attached (`claude attach`, focused), or when the turn ends blocked on a
  question. Unattached statement turns: none (`bg_unattached`).
- Never on the first turn, in plan mode, with a pending permission, after an API error, near the rate limit, on a
  cold cache, when the model declines; after 8 turns with no sign of the person at the terminal only turns 16, 32,
  64… get one; after 20 unused suggestions it drops to every 10th turn. `promptSuggestionEnabled: false` turns
  it off; `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=1` skips the unattended rule and back-off but not the focus/attach
  gate.

So the app shows a suggestion when the terminal would (terminal focused, background session attached), plus
background turns that end in a question. In app-only use it appears mainly on turns where Claude asks something.

**Chosen: A, with B as the fallback for background sessions.** Screen scraping (C) is not used.

Early check before building (2026-12-02): a plugin's `hooks/hooks.json` may hold both `"hooks"` (command hooks)
and `"modules"`; `claude plugin validate` accepts it, also with the module in `../dist/`; with the plugin loaded by
`--plugin-dir` the module loads and `$.fs.write` writes into an isolated `AI_CHAT_CENTER_HOME` (files mode 0600).

## Design

### Hooks module (`src/mod/suggestion.ts` → `plugin/dist/suggestion.mjs`)

- Listed in `plugin/hooks/hooks.json` as `"modules": ["../dist/suggestion.mjs"]`. Bundled by `scripts/build.mjs`
  in its own esbuild call: platform neutral, ESM, no `require` banner (the module environment has no Node).
  `register` is a function declaration: `claude plugin validate` reads the bundle and refuses an
  `export { register }` of a `var`.
- `prompt.suggest`: after `next(e)`, when `origin.kind === 'suggestion'` (Claude Code's own guess, not another
  plugin's), writes `{ v: 1, sessionId, text, at }` to `<state home>/suggestions/<sid>.json` (temporary name, then
  rename). `isShown` is not required (it is true in every capture, terminal and background).
- Only for sessions connected with /cc: the file is written only when `<state home>/sessions/<sid>.json` exists.
  An unconnected session leaves nothing behind.
- The session id is the transcript file's name (`$.session.info().transcriptPath`), as the hooks register it.
- The state home: `AI_CHAT_CENTER_HOME` when absolute (a relative one is skipped: the module's cwd is not the
  hub's), else `$HOME/.ai-chat-center` (`USERPROFILE` on Windows).
- `session.state` busy (a turn starts) and `session.end` remove the file.
- Never throws into the engine, never writes to stderr. A failed write is noted in
  `<state home>/logs/suggestion-module.log` (error name, code and message; never the text).
- The text passes `cleanSuggestion` (`src/shared/nextSuggestion.ts`): control characters but newlines and tabs and
  the line/paragraph separators become spaces, trimmed, at most 1000 characters (a longer one is dropped, not
  cut).

### Hub (`src/hub/nextSuggestion.ts`, `provider.ts`)

- `SessionView.suggestion?: string`, set only when the session is idle with nothing queued or in edit.
- Sources: the module's file (session id and version checked), and for a background session
  `<config dir>/jobs/<bgId>/state.json` (`bgId` must be the 8-hex short id; the config dir is the registration's
  `configDir`, else `CLAUDE_CONFIG_DIR`, else `~/.claude`). The job record counts only when its `sessionId` (if
  present) is this session's, its `tempo` is not `active`, `suggestedReply` passes `cleanSuggestion` and
  `updatedAt` is a valid time. Both files are read through the hub's `FileCache` (stat first).
- Freshness: a suggestion counts only when its time is after the session's last user message in the transcript,
  so one left by an earlier turn never shows. The newer of the two sources wins.
- Part of the session list signature: a new suggestion makes the app refetch.
- Pruning an old registration also removes its suggestion file.

### App (`Composer.tsx`, `ChatView.tsx`)

- `ChatView` passes `suggestion` only while the session is idle and no message sent from this tab is still
  pending.
- The Composer shows it when the field is empty, not disabled, not uploading, no files attached, no queued message
  in edit and no slash-command question open: grey (`text-muted`) text drawn over the field (one line, ellipsis),
  the placeholder emptied meanwhile. Text only (React text node), never HTML.
- Tab or → (no modifier) fills the field with it, caret at the end, without sending; a tap or click on the grey
  text does the same (mobile has no Tab). Esc puts it away until a different suggestion arrives. Typing anything
  hides it; emptying the field brings it back (as in the terminal).
- Coexistence: the `/` command list only opens with text in the field, so its Tab is untouched; ↑/↓ history
  works as before (the suggestion hides once ↑ fills the field); queue edit mode hides it; Ctrl+Enter is not
  touched.
- Accessibility: the grey text is `aria-hidden`; the field gets `aria-describedby` pointing at a screen-reader-only
  "Claude Code suggests: … Press Tab to use it.". The hint line under the field says "Tab, → or a tap uses Claude
  Code's suggestion · Esc hides it" while it shows.
- No suggestion: the field is exactly as before.

### Bonus: message taken from the suggestion

A user entry with `promptSource: "suggestion_accepted"` (taken with Tab in the terminal) becomes a user event with
`fromSuggestion: true`; the bubble adds "· suggestion" (pt-BR "· sugestão") next to its origin, with a title.

## Risks

- The module API is early access: an event renamed or reshaped means no suggestion, nothing worse. Check
  `claude plugin validate plugin` and the types after Claude Code updates.
- `state.json` and `suggestedReply` are undocumented: parsed defensively, any oddity is ignored.
- `plugin/hooks/hooks.json` names `../dist/suggestion.mjs`: the two must ship together (a hooks.json without the
  built module fails validation).
- The generation gates (focus, attach, unattended rule, back-off, server flag) belong to Claude Code and can change
  in any release.

## Tests

- `test/mod/suggestion.test.ts`: event → file (atomic, session id, home resolution), plugin proposals and blank
  text ignored, unconnected session leaves nothing, busy and end clear it, failures noted without the text,
  `cleanSuggestion` / `parseSuggestionFile`.
- `test/hub/nextSuggestion.test.ts`: served only when idle and fresh, not while busy/waiting/queued, older than
  the last user message ignored, malformed/foreign/oversized ignored, signature change, `state.json` fallback and
  its guards, newer source wins, invalid bg id.
- `test/hub/parse.test.ts`: `fromSuggestion`. `test/hooks/hooksJson.test.ts`: the modules entry.
  `test/plugin/build.test.ts`: the bundle has no Node import and a top-level `register`.
- `Composer.test.tsx`: ghost shown and described, Tab/→/tap fill without sending, typing hides, Esc dismisses, no
  suggestion = unchanged, ↑ history, edit mode and disabled field, Tab in the `/` list. `MessageBubble.test.tsx`.

Live check (2026-12-02, `--plugin-dir` copy of the plugin, isolated `AI_CHAT_CENTER_HOME`, registration file
faked after the first turn, `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=1`, Haiku, terminal focused): 3 of 5 turns got
a suggestion; each was written within the 25 s window after the turn, removed right after the next prompt was
submitted, and the last one removed when the session exited.
