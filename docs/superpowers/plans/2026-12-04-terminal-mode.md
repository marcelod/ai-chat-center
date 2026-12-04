# Terminal Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per conversation, let the author swap the chat view of a running background session for the real Claude Code TUI of that session, streamed by the hub and drawn with xterm.js.

**Architecture:** The hub keeps one `claude attach <bgId>` open under `script` per open terminal, plays its bytes into an `@xterm/headless` mirror, masks secrets on the mirror's cells and sends the app only re-serialized changed rows (ANSI) over SSE; keys come back by POST. The app writes those frames into an xterm.js terminal in place of the bubbles and the composer.

**Tech Stack:** Node (hub, esbuild bundle), `@xterm/headless` 6 + `@xterm/addon-unicode11` 0.9 (hub), `@xterm/xterm` 6 + `@xterm/addon-fit` 0.11 + `@xterm/addon-unicode11` (UI, lazy chunk), React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-terminal-mode-design.md` (read its "Decisions (2026-12-04)" first: they override the proposal). Mock-up: https://claude.ai/artifact/EsJ5EsuaQEgswTBBCUfo8R

## Global Constraints

- Linux and macOS only. On `win32` the hub refuses the terminal routes (501) and `GET /api/config` reports `terminal: false`.
- Background sessions only (`isBgId`, and listed by `claude agents` as `kind: 'background'`); the conversation must be connected (`isActive(reg)`).
- Off by default. Only `/cc terminal on|off` (typed in Claude Code, hook) changes `terminalMode`; `PUT /api/config` never does.
- No new native dependency: `script` as in `typeCommand` (`scriptArgs`, `cleanEnv`, `TERM=xterm-256color`, plus `COLORTERM=truecolor`, `COLUMNS`/`LINES`).
- Nothing from the pty reaches the app as is: only frames serialized from the masked mirror. OSC (window title) never forwarded. The stream is never logged or written to disk; log lines say only "terminal opened/closed for <sid>" and a reason.
- Secrets masked: the token, every `trustedKeys(reg)` of every registration, the install secret; app URLs and `#token=`/`#pair=` fragments; 8+ char pieces of a secret at the end of a row and the start of the next. Generic long hex runs are not masked. Mask glyph: `•`.
- At most 2 open terminals; grace period 5 s before closing an unwatched terminal; frame throttle leading-edge, then at most every 33 ms.
- Resize bounds: cols 20-400, rows 5-200. Input body at most 64 KB.
- Command buttons (`SessionControls`, slash menu) are hidden in terminal mode; while a terminal is open the hub refuses `/command` and `/connect` for that session (409 `terminal-open`).
- Every UI string in both `src/core/locales/en.json` and `pt-BR.json`. Code, comments, commits in English. Conventional Commits with a scope.
- `plugin/dist` is committed: the last task rebuilds it and bumps the version to 0.8.0 in `package.json`, `ui/package.json`, `plugin/.claude-plugin/plugin.json`, `src/core/version.ts`. `PROTOCOL` unchanged.

## Review Focus

1. A secret the TUI wraps across two rows, or redraws after the user scrolls back up: no 8+ char piece of it may reach a frame (Task 2 test `masks a secret wrapped across rows`).
2. A second browser tab, or a reconnect after a network blip, joining an open terminal: it must get a full repaint, not a blank screen (Task 3 test `a late subscriber gets a full repaint`).
3. The hub stopping with a terminal open, or being killed: no `script`/`claude attach` left running, and the next hub reaps the pid file (Task 3 tests `closeAll kills the child`, `reapOrphans kills listed pids`).
4. The session stopping, `/exit`, or Ctrl+Z while the terminal is open: the app gets `closed` with a reason and offers Reconnect, never a frozen screen (Task 3 test `child exit emits closed`).
5. A `/model` from another tab, or a connect from the overview, while a terminal is open: refused with 409, never typed through a second attach into the half-typed prompt (Task 4 test `command is refused while a terminal is open`).

---

### Task 1: `terminalMode` setting and `/cc terminal on|off`

**Files:**
- Modify: `src/core/config.ts`, `src/core/ccCommand.ts`, `src/hooks/hook.ts:85-92,278-282`, `src/hub/server.ts:555-561`, `src/core/locales/en.json`, `src/core/locales/pt-BR.json`, `plugin/commands/cc.md`, `ui/src/api.ts:8`
- Test: `test/core/config.test.ts`, `test/hooks/hook.test.ts`, `test/hooks/ccMd.test.ts`, `test/hub/server.test.ts`

**Interfaces:**
- Produces: `Config.terminalMode: boolean` (default false); `CcCommand` gains `'terminal-on' | 'terminal-off'`; hook constants `TERMINAL_ON = 'AI Chat Center: terminal mode in the app is ON'`, `TERMINAL_OFF = 'AI Chat Center: terminal mode in the app is OFF'`; `GET /api/config` returns `{ ...config, terminal: boolean }` where `terminal = terminalMode && platform !== 'win32'`; `UiConfig` gains `terminal?: boolean`.

- [ ] **Step 1: Write the failing tests**
  - `config.test.ts`: `loadConfig()` gives `terminalMode: false` with no file and with `"terminalMode": "yes"`; `true` only for `true`.
  - `hook.test.ts`: `isCcCommand('/cc terminal on')` → `'terminal-on'`, `'/ai-chat-center:cc  Terminal  OFF'` → `'terminal-off'`; the prompt hook on `/cc terminal on` saves `terminalMode: true` and its output contains `TERMINAL_ON` and the `hook.terminalOn` text; `UNKNOWN_ARG` lists `terminal on` and `terminal off`.
  - `server.test.ts`: `GET /api/config` → `terminal: true` with `terminalMode: true` on linux, `false` with `bg.platform: 'win32'`; `PUT /api/config {language:'en', terminalMode:true}` → 200 and `loadConfig().terminalMode` still `false`.
  - `ccMd.test.ts`: whatever it pins about the argument list includes `terminal on | terminal off`.
- [ ] **Step 2: Run them** — `npx vitest run test/core/config.test.ts test/hooks/hook.test.ts test/hooks/ccMd.test.ts test/hub/server.test.ts` — expect the new cases to FAIL.
- [ ] **Step 3: Implement** following the `answers on|off` path exactly (config field, `isCcCommand` branch, hook branch with `saveConfig({ terminalMode: on })`, `output(on ? TERMINAL_ON : TERMINAL_OFF, t(language, …))`). Locale keys `hook.terminalOn` / `hook.terminalOff`:
  - en: "AI Chat Center: terminal mode is on. Background sessions can now be opened as a real terminal in the app, including approvals. To turn it off: /ai-chat-center:cc terminal off" / "AI Chat Center: terminal mode is off; the app shows chat mode only."
  - pt-BR: "AI Chat Center: modo terminal ligado. As sessões em segundo plano já podem ser abertas como terminal de verdade no app, inclusive para aprovar ações. Para desligar: /ai-chat-center:cc terminal off" / "AI Chat Center: modo terminal desligado; o app mostra só o modo chat."
  - Update `hook.unknownArg` (both) and `UNKNOWN_ARG`, and `cc.md` description, `argument-hint` and its reply rule.
- [ ] **Step 4: Run the tests** (same command, plus `npx vitest run test/core/i18n.test.ts`) — PASS.
- [ ] **Step 5: Commit** — `feat(hook): /cc terminal on|off saves terminal mode per machine`

### Task 2: Masked mirror and frame serializer (`src/hub/terminalScreen.ts`)

**Files:**
- Create: `src/hub/terminalScreen.ts`
- Modify: `package.json` (devDependency `@xterm/addon-unicode11@^0.9.0`), `src/hub/sessionScreen.ts` (export `redactSecretPieces`' rule as reusable if useful; no behaviour change)
- Test: `test/hub/terminalScreen.test.ts`

**Interfaces:**
- Produces:
  - `type TerminalModes = { mouse: 'none'|'x10'|'vt200'|'drag'|'any'; sgrMouse: boolean; focus: boolean; bracketedPaste: boolean; appCursor: boolean; cursorVisible: boolean }`
  - `class TerminalMirror { constructor(cols: number, rows: number, secrets: () => string[]); write(data: string | Uint8Array): Promise<void>; resize(cols: number, rows: number): void; frame(full: boolean): string | null; modes(): TerminalModes; isAgentView(): boolean; dispose(): void }`
  - `function maskRow(row: string, next: string | undefined, prev: string | undefined, secrets: string[]): boolean[]` — per-cell mask for one row of plain text (pure).
  - `const AGENT_VIEW_RE = /enter to return.*space to reply/i` (checked against the visible text; comment that it is per Claude Code version and belongs in the backlog's "Conferir o que depende do Claude Code" list).

- [ ] **Step 1: Write the failing tests** (`test/hub/terminalScreen.test.ts`, real `@xterm/headless`):
  - `frame(true) repaints every row`: after writing `"hello\r\nworld"` to a 20x3 mirror, `frame(true)` starts with `\x1b[0m\x1b[2J`, contains `\x1b[1;1H` … `hello` and `\x1b[2;1H` … `world`, and ends with a cursor move `\x1b[2;6H`.
  - `frame(false) sends only changed rows and null when nothing changed`: second `frame(false)` → `null`; after writing `"\x1b[1;1HHELLO"`, the frame contains `HELLO` and no `world`.
  - `keeps colours`: writing `\x1b[1;38;2;255;0;0mR\x1b[0m` yields a frame containing `\x1b[0;1;38;2;255;0;0m` before `R` (attribute order: reset, bold, dim, italic, underline, inverse, strikethrough, fg, bg; palette colours as `38;5;n`).
  - `masks an exact secret`: secret `S = 'a'.repeat(4)+'0123456789abcdef'.repeat(4)`; a row containing it shows `•` × its length and no 8-char slice of `S`.
  - `masks a secret wrapped across rows` (Review Focus 1): 40-col mirror, text `"key: " + S` wrapping onto row 2; neither row's frame text contains any 8-char slice of `S`.
  - `masks the app link`: `http://127.0.0.1:47123/#token=xyz` and a bare `#pair=abc` → masked; a 40-hex git hash with no secret match → kept.
  - `never forwards OSC`: writing `\x1b]0;title\x07x` → frame has `x`, no `]0;`.
  - `tracks modes`: after `\x1b[?1002h\x1b[?1006h\x1b[?2004h\x1b[?1004h\x1b[?25l`, `modes()` → `{mouse:'drag', sgrMouse:true, bracketedPaste:true, focus:true, cursorVisible:false}`; `frame(false)` includes `\x1b[?1002h\x1b[?1006h\x1b[?2004h\x1b[?1004h\x1b[?25l` once and not again on the next change.
  - `isAgentView`: true after writing `"enter to return · space to reply · ctrl+x to remove"`, false otherwise.
  - `emoji width`: writing `😀x` puts `x` in column 3 (Unicode 11 active).
- [ ] **Step 2: Run** `npx vitest run test/hub/terminalScreen.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement.** Headless terminal with `scrollback: 0`, `allowProposedApi: true`, `logLevel: 'off'`, Unicode11 addon loaded and `term.unicode.activeVersion = '11'`. Track private modes 1000/1002/1003/1004/1006/2004/1/25 with `term.parser.registerCsiHandler({ prefix: '?', final: 'h' | 'l' }, …)` returning `false` (default handling continues). Serialize a row cell by cell (`getChars`, `getWidth`, skip width 0, attribute getters), emitting SGR only when attributes change. Mask: build each visible row's plain text, call `maskRow` with neighbours, replace masked cells' chars with `•` keeping their colours. Keep the last sent ANSI per row to diff. A changed row is sent as `\x1b[{y};1H` + row + `\x1b[0m\x1b[K`. Modes that changed since the last frame are appended, then the cursor position and visibility.
- [ ] **Step 4: Run** the test file — PASS.
- [ ] **Step 5: Commit** — `feat(hub): masked terminal mirror that serializes changed rows`

### Task 3: Terminal sessions (`src/hub/terminal.ts`)

**Files:**
- Create: `src/hub/terminal.ts`
- Modify: `src/core/paths.ts` (`terminalsFile: path.join(home, 'terminals.json')`), `src/hub/main.ts` (call `reapOrphans()` at start)
- Test: `test/hub/terminal.test.ts`

**Interfaces:**
- Consumes: `TerminalMirror` (Task 2), `scriptArgs`, `cleanEnv`, `isBgId` (`bgSessions.ts`).
- Produces:
  - `type CloseReason = 'detached' | 'exited' | 'error' | 'hub-stopped'`
  - `interface TerminalSubscriber { frame(data: string): void; notice(code: 'agent-view'): void; closed(reason: CloseReason): void }`
  - `interface TerminalDeps { spawn?: Spawn; platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; mirror?: (cols: number, rows: number) => TerminalMirror; resizePty?: (attachPid: number, cols: number, rows: number) => Promise<void>; attachPid?: (scriptPid: number) => Promise<number | null>; cmdline?: (pid: number) => Promise<string | null>; secrets: () => string[]; log?: (m: string) => void; graceMs?: number; frameMs?: number; guardMs?: number; maxOpen?: number }`
  - `class TerminalManager { constructor(deps: TerminalDeps); open(sid: string, bgId: string, cols: number, rows: number): { ticket: string }; isOpen(bgId: string): boolean; ticketOk(sid: string, ticket: string): boolean; subscribe(sid: string, s: TerminalSubscriber): () => void; input(sid: string, data: string): void; resize(sid: string, cols: number, rows: number): void; close(sid: string, reason: CloseReason): void; closeAll(): Promise<void> }`
  - `export class TooManyTerminalsError extends Error`
  - `async function reapOrphans(file = paths().terminalsFile, kill = process.kill): Promise<void>`

- [ ] **Step 1: Write the failing tests** with a fake child (`EventEmitter` with `stdin`/`stdout` `PassThrough`, `pid`, `kill` spy) and a stub mirror whose `frame()` returns queued strings, and fake timers:
  - `open spawns script with scriptArgs and the size`: `spawn('script', scriptArgs('0123abcd','linux'), {env: {TERM:'xterm-256color', COLORTERM:'truecolor', COLUMNS:'120', LINES:'40', …}})`; returns a 64-hex `ticket`; a second `open` of the same sid reuses the child and returns the same ticket.
  - `pty output reaches subscribers as frames, throttled`: two chunks within 33 ms → first frame at once, second after 33 ms.
  - `a late subscriber gets a full repaint` (Review Focus 2): `subscribe` calls `mirror.frame(true)` and delivers it.
  - `input writes to stdin`; `resize` clamps to 20-400 × 5-200, calls `resizePty(attachPid, …)` once after 100 ms debounce and `mirror.resize`.
  - `agent view: kills and reopens`: stub `isAgentView()` → true: subscribers get `notice('agent-view')`, the frame is not sent, the child is killed and a new one spawned; input in between is dropped. Same when `cmdline(attachPid)` stops containing `attach 0123abcd`.
  - `child exit emits closed` (Review Focus 4): child `close` → `closed('exited')`, `isOpen` false.
  - `last unsubscribe closes after the grace period`: after 5 s with no subscriber → child killed, `closed('detached')`; a re-subscribe within 5 s keeps it.
  - `at most two`: a third `open` throws `TooManyTerminalsError`.
  - `closeAll kills the child` (Review Focus 3) and empties `terminals.json`; `open` writes `{pids:[scriptPid, attachPid]}` to it.
  - `reapOrphans kills listed pids`: file with `{"pids":[111,222]}` → `kill(111,'SIGTERM')`, `kill(222,'SIGTERM')`, file removed; missing or malformed file → no throw.
  - `ticketOk` compares in constant time and is false for another sid.
- [ ] **Step 2: Run** `npx vitest run test/hub/terminal.test.ts` — FAIL.
- [ ] **Step 3: Implement.** Default `attachPid`: Linux reads `/proc/<scriptPid>/task/<scriptPid>/children`; macOS `pgrep -P <scriptPid>`. Default `resizePty`: Linux `stty -F $(readlink /proc/<pid>/fd/0) cols C rows R` then `process.kill(pid, 'SIGWINCH')`; macOS `stty -f <tty from ps -o tty= -p pid>`. Default `cmdline`: Linux `/proc/<pid>/cmdline` (NUL → space); macOS `ps -o command= -p`. Guard check every `guardMs` (1000) plus on every frame. Each pty chunk goes to `mirror.write`; frames go out with a leading-edge throttle of `frameMs` (33). Never log pty data.
- [ ] **Step 4: Run** the test file — PASS. Also `npx vitest run test/hub/main.test.ts`.
- [ ] **Step 5: Commit** — `feat(hub): terminal sessions over claude attach with an agent-view guard`

### Task 4: Terminal routes in the hub

**Files:**
- Modify: `src/hub/server.ts` (options `bg.terminals?: TerminalManager`; routes; `/command` and `/connect` guards; `close()` calls `terminals.closeAll()`)
- Test: `test/hub/terminalRoutes.test.ts`

**Interfaces:**
- Consumes: `TerminalManager` (Task 3), `loadConfig().terminalMode` (Task 1).
- Produces (all behind the Host/Origin check):
  - `POST /api/sessions/:sid/terminal` `{cols, rows}` → 200 `{ticket}`. 403 `terminal-off` unless `terminalMode`; 501 on win32; 409 `not-background` unless the live list has it as a background session; 409 `session-disconnected` unless active; 429 `too-many-terminals`.
  - `GET /api/sessions/:sid/terminal/stream?token=…&ticket=…` → SSE: `event: frame` (data = JSON string of the ANSI), `event: notice` (`{"code":"agent-view"}`), `event: closed` (`{"reason":…}`); 403 on a bad ticket.
  - `POST /api/sessions/:sid/terminal/input` (Bearer + header `X-Terminal-Ticket`) body raw UTF-8 ≤ 64 KB → 204; more than 100 requests in one second → 429.
  - `POST /api/sessions/:sid/terminal/resize` `{cols, rows}` → 204 (400 when not integers).
  - `DELETE /api/sessions/:sid/terminal` (Bearer + ticket) → 204.
  - `POST /api/sessions/:sid/command` and `POST /api/background/:id/connect` → 409 `terminal-open` while `terminals.isOpen(bgId)`.

- [ ] **Step 1: Write the failing tests** (pattern of `test/hub/server.test.ts`: injected provider, `bg.listLive`, a stub `TerminalManager`):
  - open refused with `terminalMode` off (403 `terminal-off`), on win32 (501), for an interactive session (409 `not-background`); accepted → `{ticket}` and `open(sid, bgId, 120, 40)` called.
  - stream without the token → 401; with the token and a wrong ticket → 403; with both → `text/event-stream`, and a frame pushed by the stub arrives as `event: frame`.
  - input without `X-Terminal-Ticket` → 403; with it → 204 and `input(sid, 'ls\r')`; 65 KB → 413; the 101st request in a second → 429.
  - `command is refused while a terminal is open` (Review Focus 5): stub `isOpen` true → `/command` 409 `terminal-open` and `type` not called; same for `/connect`.
  - `close()` of the hub calls `closeAll()`.
  - A log line `terminal opened for <sid>` is written; no log line contains frame data.
- [ ] **Step 2: Run** `npx vitest run test/hub/terminalRoutes.test.ts` — FAIL.
- [ ] **Step 3: Implement.** Secrets for the manager: `[token, …trustedKeys of every registration, install secret]`, loaded when a terminal opens and refreshed on each `open`. Token from the query is accepted only for `/api/stream` and the terminal stream path. The SSE subscriber writes `event: frame\ndata: ${JSON.stringify(ansi)}\n\n`; on `res` close it unsubscribes.
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit -p .` — PASS.
- [ ] **Step 5: Commit** — `feat(hub): terminal routes behind terminal mode, ticket and token`

### Task 5: `TerminalView` in the app

**Files:**
- Create: `ui/src/components/TerminalView.tsx`, `ui/src/terminalApi.ts`
- Modify: `ui/package.json` (dependencies `@xterm/xterm@^6.0.0`, `@xterm/addon-fit@^0.11.0`, `@xterm/addon-unicode11@^0.9.0`), `ui/src/index.css` (`.terminal-view` container rules, xterm CSS import), locales
- Test: `ui/src/components/TerminalView.test.tsx`

**Interfaces:**
- Produces:
  - `terminalApi.ts`: `openTerminalSession(sid: string, size: {cols: number; rows: number}): Promise<{ticket: string}>`; `terminalStream(sid: string, ticket: string, h: { frame(ansi: string): void; notice(code: 'agent-view'): void; closed(reason: string): void; error(): void }): () => void`; `terminalInput(sid: string, ticket: string, data: string): Promise<void>`; `terminalResize(sid: string, ticket: string, size: {cols: number; rows: number}): Promise<void>`; `closeTerminalSession(sid: string, ticket: string): Promise<void>` (keepalive).
  - `TerminalView({ sessionId, onBackToChat }: { sessionId: string; onBackToChat(): void })` — default export, for `React.lazy`.
  - Locale keys `ui.terminal.*`: `modeChat` "Chat"/"Modo chat", `modeTerminal` "Terminal"/"Modo terminal", `badge` "terminal open"/"terminal aberto", `hint` (keys line of the mock-up), `masked` "The /cc link and keys show masked (••••)."/"O link do /cc e as chaves aparecem mascarados (••••).", `agentView` "The agents view is not available in the app. Back to this session."/"A visão de agentes não está disponível no app. Voltamos para esta sessão.", `closed.exited` / `closed.detached` / `closed.error` / `closed.hub-stopped`, `reconnect` "Reconnect"/"Reconectar", `backToChat` "Back to chat"/"Voltar ao chat", `opening` "Opening the terminal…"/"Abrindo o terminal…", `tooMany` "Two terminals are already open: close one first."/"Já há dois terminais abertos: feche um antes.", `needsBackground` "Terminal mode works with background sessions only."/"O modo terminal só funciona com sessões em segundo plano.", `queued` "{n} message(s) from the app are queued and will be delivered at the end of the turn, in terminal mode too."/"{n} mensagem(ns) do app está(ão) na fila e será(ão) entregue(s) no fim do turno, mesmo no modo terminal.", `openAnyway` "Open terminal"/"Abrir terminal", `stayChat` "Stay in chat"/"Ficar no chat", `openFromBanner` "Open in terminal mode"/"Abrir no modo terminal".

- [ ] **Step 1: Write the failing tests** — mock `@xterm/xterm` (a `Terminal` stub recording `write`, `onData`, `loadAddon`, `open`, `focus`, `options`) and `terminalApi`; render inside `<LangProvider lang="en">`:
  - on mount calls `openTerminalSession(sid, {cols, rows})` from the fit addon's proposal, then `terminalStream`; a `frame` is written to the terminal.
  - keys from `onData('a')` then `onData('b')` within 5 ms → one `terminalInput(sid, ticket, 'ab')`.
  - `notice('agent-view')` shows the `agentView` text as `role="status"`, hidden after 4 s.
  - `closed('exited')` shows the closed bar with Reconnect and Back to chat; Reconnect calls `openTerminalSession` again; Back to chat calls `onBackToChat`.
  - 429 `too-many-terminals` on open shows `tooMany`.
  - unmount calls the stream's close function and `closeTerminalSession`.
  - window `focus` re-sends the size (`terminalResize`).
- [ ] **Step 2: Run** `cd ui && npx vitest run src/components/TerminalView.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** xterm options: `scrollback: 0`, `allowProposedApi: true`, font `JetBrains Mono` (already bundled), theme from the computed `--c-*` variables (background `--c-text` in light, `--c-page` in dark, as the mock-up's dark pane), `cursorBlink: false`. Unicode11 active. No web-links addon. Fit on a `ResizeObserver`, debounced 100 ms, then `terminalResize`. The stream uses `EventSource` with token and ticket in the query (as `openStream`).
- [ ] **Step 4: Run** the test file and `cd ui && npx tsc --noEmit -p .` — PASS.
- [ ] **Step 5: Commit** — `feat(app): TerminalView draws the hub's terminal frames with xterm.js`

### Task 6: Chat/Terminal toggle in the conversation

**Files:**
- Modify: `ui/src/components/ChatView.tsx` (header toggle, terminal branch, waiting banner button), `ui/src/prefs.ts` (per-session mode), `ui/src/App.tsx` (pass `terminalAvailable` from config), `ui/src/components/SessionList.tsx` (subtitle "no modo terminal"), `ui/src/components/icons.tsx` (`ChatModeIcon`, `TerminalModeIcon`: the mock-up's two stroke icons), locales
- Test: `ui/src/components/TerminalMode.test.tsx`

**Interfaces:**
- Consumes: `TerminalView` (Task 5, via `React.lazy(() => import('./TerminalView'))`), `UiConfig.terminal` (Task 1).
- Produces: `prefs.ts`: `readTerminalMode(sid: string): boolean`, `saveTerminalMode(sid: string, on: boolean): void`, `useTerminalMode(sid: string): [boolean, (on: boolean) => void]` (localStorage key `acc.terminalMode`, a JSON list of sids, at most 200 kept); `ChatView` prop `terminalAvailable?: boolean`; `SessionList` reads `readTerminalMode` for the subtitle; locale `ui.terminal.inList` "in terminal mode"/"no modo terminal".

- [ ] **Step 1: Write the failing tests** (`TerminalMode.test.tsx`, `TerminalView` mocked):
  - no toggle when `terminalAvailable` is false, or the session is disconnected.
  - a live background session: a group with two icon buttons named `Chat mode` / `Terminal mode` (`aria-label`, `title`), no visible "Chat"/"Terminal" words; Chat is `aria-pressed="true"`.
  - a live interactive session: the terminal button is disabled with title `needsBackground`.
  - clicking Terminal: the log, the composer, the search button and `SessionControls` are gone; `TerminalView` renders; the header shows the `badge`; the choice survives a re-render with the same sid (`readTerminalMode(sid)` true) and does not apply to another sid.
  - with queued messages, clicking Terminal shows the `queued` warning with `openAnyway` / `stayChat` first.
  - the waiting-for-approval banner of a background session shows `openFromBanner` when `terminalAvailable`, which switches to terminal mode.
  - `onBackToChat` from `TerminalView` returns to the bubbles.
  - session list shows `inList` for a session in terminal mode.
- [ ] **Step 2: Run** `cd ui && npx vitest run src/components/TerminalMode.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** In terminal mode `ChatView` renders the header (without search and without `SessionControls`) and `<Suspense>`-wrapped `TerminalView` in place of the message area, the banners and `Composer`. The side panel stays available. Check light and dark themes and a conversation with a background (the terminal pane covers the background).
- [ ] **Step 4: Run** `npm -w ui test` and both `tsc` — PASS.
- [ ] **Step 5: Commit** — `feat(app): per-conversation Chat/Terminal toggle`

### Task 7: Build, version, backlog and live-test guide

**Files:**
- Modify: version files (0.8.0), `plugin/dist` (rebuilt), `docs/backlog.md`, `README.md` (one paragraph on terminal mode and `/cc terminal on`)
- Create: `docs/testing/terminal-mode.md` (Portuguese, the spec's live test plan plus: `/exit`, Ctrl+Z, `/clear` and `/resume` inside terminal mode; every `/` command typed in the terminal)

- [ ] **Step 1:** `npm run build`, bump the four version files to 0.8.0.
- [ ] **Step 2:** `npm test && npm -w ui test && npx tsc --noEmit -p . && (cd ui && npx tsc --noEmit -p .) && npm run test:build` — all PASS (the build suite compares `plugin/dist` with the last tag: expected to require the bump done in Step 1).
- [ ] **Step 3:** Backlog: the "Modo terminal" item moves to "Feito" (0.8.0); "A testar no uso" gets the live test guide; the "Conferir o que depende do Claude Code" list gains the agent-view footer text and `claude attach` keys.
- [ ] **Step 4: Commit** — `build: 0.8.0 (terminal mode) and regenerate plugin/dist; backlog update`
