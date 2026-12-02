# Overview panel (design)

Backlog idea 17 "Painel geral", now a work item. The author wants a view like the `claude agents` screen inside the
app: every session at a glance, grouped by folder, with its state, a one-line summary and how long ago, opened by a
button. The approved mockup (2026-12-02) has three screens: desktop, mobile and the button placement (option C).
The mockup uses its own colours; the app uses its theme tokens (light and dark).

Agreed with the author (2026-12-02):

- The top of the session list does not change (logo, "AI Chat Center", +, ⚙, collapse).
- The button sits in the list footer next to the 5-hour usage: a grid icon with no text. "Painel geral" is its
  `title` and `aria-label`. An orange count shows how many sessions wait for the author and is hidden at zero.
- The icon swaps the conversation pane for the panel. A row opens its conversation. Esc, the X or the icon again
  go back. On mobile the panel is full screen.
- Panel: a summary at the top ("3 esperando você · 1 trabalhando · 13 paradas"), state filters with counts (Todas,
  Esperando você, Trabalhando, Paradas), and groups by folder that reuse the 0.6.8 grouping (`ui/src/groups.ts`).
  Groups with only stopped sessions start closed.
- Each row: name, state, a one-line summary (the last message), chips (2º plano or terminal, context %, agentes
  N) and how long ago. Rows waiting for the author have an orange background and a "Responder" button that opens
  the conversation with the pending question or the message field focused.
- No PRs: `claude agents --json` does not carry them.

Constraint from the "Rodada de desempenho" notes: the hub cycle must not cost more. The 0.6.19 work brought the
list build to about 2.3 reads per cycle (FileCache) and one build per poll.

## Investigation (2026-12-02, Claude Code 2.1.334, Linux)

### What `claude agents --json` gives

The keys are `cwd`, `id`, `kind`, `name`, `pid`, `sessionId`, `startedAt`, `state` and `status`. On the
author's machine (16 entries):

| kind | status | state | pid | count |
|---|---|---|---|---|
| interactive | idle | (none) | yes | 7 |
| background | idle | done | yes | 4 |
| background | busy | working | yes | 2 |
| background | idle | blocked | yes | 2 |
| background | (none) | blocked | no (stopped) | 1 |

- `state` exists only for **background** sessions. `blocked` is the "Needs input" of the `claude agents` screen.
  Checked against the transcripts: 2 of the 3 `blocked` sessions ended their last turn with a question to the
  user ("…quer que eu…?"). `status` is still `idle` for them, so **the hub shows them as idle today**. These are
  the "Esperando você" rows of the mockup ("Quer que eu analise ele também?"). Without this signal the panel's
  main filter would almost always be empty.
- Interactive sessions have no `state`. Their `status` is `busy`, `idle` or `waiting`. `waiting` means a
  permission or notification prompt, which the app already shows as `waiting`.
- `src/hub/status.ts` `toLive` drops `state` today.
- A stopped background session has no `pid`. `toLive` skips it, so it never reaches the session list. The cleanup
  dialog gets it from `GET /api/background/stopped`, which runs `claude agents` on demand.

### What the session list already carries (`SessionsResponse`)

`connected: SessionView[]` has, for every registered session that the user has not removed (active and ended):

| Row needs | Field | Notes |
|---|---|---|
| name, folder | `name`, `cwd` | |
| state | `state` (`busy`/`idle`/`waiting`/`disconnected`), `waitingKind` | `blocked` is missing (see above) |
| pending question | `pendingQuestion.questions[0].question` | |
| summary | `lastEvent` | ended sessions too (from the transcript tail, cached) |
| context % | `context` (`used`/`size`) | active sessions only |
| agents | `agentsWorking` | active sessions only |
| 2º plano / terminal | `bgId` present or not | active sessions only. An ended one shows no chip. |
| how long ago | `lastEvent.ts` | |
| how long working ("Trabalhando 12 min") | **missing** | The hub reads the busy marker's mtime every build but does not expose it. |
| pinned, unread | `pinned`; unread lives in the app (`unread.counts`) | |

`others: LiveSession[]` lists running **interactive** sessions not connected to the app (`kind === 'interactive'`
filter in `provider.build`). Running background sessions that never ran `/cc` (1 on the author's machine) are
left out of every list.

### The app

- There is no router. The URL hash carries only the pairing code (`#pair=…`, removed with `replaceState`), and the
  selected conversation is React state (`useLiveSessions.selectedId`).
- On mobile the layout switches on `selectedId`: the list when null, the conversation when set.
- The side panel (file, diff, subagents, screen) lives inside `ChatView` (`panelStack`) and is cleared on every
  session switch. Its Esc handler is on `document` and skips events already `defaultPrevented`.
- `useAppWindow` (a later `/cc`) and `useSystemNotifications` (a notification click) call `select(id)`.
- Unread: `applyEvents` treats the selected session as seen. `select()` marks both the previous and the new
  session seen.
- The list footer is `UsageMeter`, which renders **nothing** when there is no 5-hour usage (`/cc usage on` not
  run). In the collapsed list (72 px) it shows only the percentage.

## Answers

### 1. Which sessions the panel shows

**Decided:** every session the app knows plus the running ones `claude agents` lists that never connected.
Stopped background sessions are left out.

- **Connected (active and ended):** full rows. A click opens the conversation, as in the list. An ended one opens
  read-only with its "Retomar" button, as today.
- **Running but not connected** (`others`, extended to background sessions, see the hub changes): we know the
  name, folder, kind, `status` (busy/idle/waiting), the background `state` (blocked = needs input) and `bgId`. We
  have no summary, context, agents or time: the app never reads an unregistered transcript, because the trust and
  keys model rests on the registration. The row shows a "não conectada" chip in place of the summary. A click
  does not open a conversation: it opens an inline note under the row:
  - interactive: "Para conversar por aqui, digite /cc no terminal dessa sessão" (reuses `ui.othersHint`);
  - background: "Para conversar por aqui, conecte com `claude attach <id>` e digite /cc", with a copy button
    for the command, like `AttachCommand`.
- **Stopped background sessions** (no process) stay out. They are not running and cannot be answered, and listing
  them would cost a `claude agents` spawn when the panel opens (0.14 s, 160 MB). The cleanup dialog already
  handles them. If the author wants them later, they would load on panel open only, never per cycle.

**Decided by the author (2026-12-02):** a background session that is not connected also gets a **"Conectar"**
button in its note. The button types `/ai-chat-center:cc` into the session (see "Connect" and "Security review"
below). A terminal session gets only the note.

### 2. Does the hub already provide everything?

Almost everything. Three small additions, all built from data the hub **already reads each cycle**: no new file
reads, no new spawns and no new endpoint.

1. **`LiveSession.state?: 'done' | 'working' | 'blocked'`**: `toLive` keeps the field when it holds one of those
   values (any other value is dropped, as for `status`). It is already in the `claude agents` output the hub
   parses.
2. **`SessionView.needsInput?: true`**: an active background session whose live entry says `state === 'blocked'`
   while the app state is `idle` (busy or waiting win). The UI counts it as "Esperando você". The list is unchanged
   (its preview stays the last message), except that the footer count includes it.
   - Lag: when every session is idle, `claude agents` runs only every 30 s (`LIVE_IDLE_TTL_MS`). The turn end
     itself runs on the short TTL (a busy marker forces it), so the flag usually shows within 5 s.
   - Interactive sessions have no such signal, and nothing stands in for it (decision 3).
3. **`SessionView.busySince?: string`**: when `state === 'busy'`, the ISO time of the busy marker's mtime,
   floored to whole seconds. `provider.busyAge` already stats the marker every build, so it now keeps the mtime
   next to the age (refactor `busyAge` into one that returns `{ age, mtimeMs }`, or derive both from one stat).
   Floored to whole seconds so the value does not jitter between builds: it changes only when a new turn
   rewrites the marker.
4. **`others` also lists running background sessions not connected** (`!activeIds.has(sessionId)`, any kind).
   `SessionList` filters `kind === 'interactive'` for its "Outras sessões abertas" section, which stays as it is.

The poll signature gets `needsInput` and `busySince`. Both change at most once per turn, when the state changes
too, so the number of `sessions` changes (refetches) does not grow. `others` is already in the signature. No new
cache and no change to `FileCache`, `LIVE_TTL_MS` or `SNAPSHOT_MS`. `PROTOCOL` stays (the app message format does
not change).

The panel itself uses the data `useLiveSessions` already holds and makes **no request of its own**. Opening it
costs the hub nothing.

### 3. Coexistence, routing, keyboard, focus, unread

- **Opening:** `Shell` keeps `overview: { returnTo: string | null } | null`. Opening stores the selected id and calls
  `select(null)`. `ChatView` unmounts and the previous conversation is marked seen, so new replies there count as
  unread while the panel is shown.
- **Closing** (Esc, X, the icon again, the back arrow on mobile): `select(returnTo)` when that session is still
  listed, else `select(null)`.
- **Side panel:** it is part of `ChatView`, so it closes with the conversation and does not come back on return.
  This is the same as switching conversations today. Keeping `ChatView` mounted and hidden was considered and
  rejected: its scroll anchoring and the 200-message window measure a hidden element, its Esc handler would still
  run, and the gain (the side panel stack) is small. Drafts survive in any case (`drafts.ts`, sessionStorage).
- **Any selection closes the panel:** a list row, a search hit, a notification click, `/cc` focusing a session
  (`useAppWindow`), a new session that connects. `Shell` wraps `select` as `openSession(id)` =
  `setOverview(null); select(id)` and passes it to all of them.
- **Search:** the list search keeps working while the panel is open (it filters the list, and a hit opens the
  conversation and closes the panel). The panel has no search of its own in this version.
- **Collapsed list (72 px):** the footer shows the grid button above the percentage, with the count as a corner
  badge like the unread badge on avatars. The panel takes the wider pane.
- **Mobile:** the aside shows when `!selectedId && !overview`, the main pane when `selectedId || overview`. The panel
  header has the back arrow (like `ChatView`). The button sits in the list footer, so it is reachable from the list.
- **Routing / URL:** none. The app has no router and the hash is reserved for pairing. The open panel, the filter and
  the group overrides live in `Shell` state and reset on reload, like the selected conversation. The browser back
  button does nothing special, as for conversations today (a history integration for both would be a separate
  item).
- **Keyboard:** Esc closes the panel. The listener is on `window` in the capture phase, so it runs before the
  usage popover and any other `document` listener. It does nothing when the event is already `defaultPrevented`,
  when focus is in `input, textarea, [role="menu"], [role="dialog"]`, or when a modal dialog is open (new session,
  cleanup). When it closes the panel it calls `preventDefault`. Filters are a `role="group"` of toggle buttons
  (`aria-pressed`). Group headers are buttons with `aria-expanded`. Each row's main button and its "Responder" are
  separate tab stops. No global shortcut to open the panel (decision 5).
- **Focus:** on open, focus goes to the panel heading (`tabIndex={-1}`), which announces "Painel geral". On close it
  returns to the footer button, which is visible on desktop. On mobile it goes to the list footer button, or to the
  conversation when one is restored. A row opens its conversation and moves focus to the conversation region.
  "Responder" focuses the reply control (see below).
- **Unread:** the row shows the same accent count as the list (`unread.counts`), next to the time. Opening a row
  goes through `select`, which marks it seen. The footer badge counts **waiting** sessions, not unread messages.

## Design

### State model (`ui/src/overview.ts`, pure, tested)

```ts
export type OverviewState = 'waiting' | 'working' | 'stopped';
export type OverviewRow =
  | { type: 'session'; s: SessionView; state: OverviewState }
  | { type: 'other'; o: LiveSession; state: OverviewState };
```

- `waiting`: `s.state === 'waiting'` (question, permission, input) or `s.needsInput`. For others: `status ===
  'waiting'` or `state === 'blocked'`.
- `working`: `s.state === 'busy'`, or `idle` with `agentsWorking > 0` (the list already shows that as activity;
  decision 4). For others: `status === 'busy'`.
- `stopped`: everything else: `idle` (pill "Parada"), `disconnected` (pill "Encerrada"), idle others.
- `summarize(rows)` returns the counts for the summary and filters. `waitingCount` is also the footer badge, built
  from the same function so the badge and the "Esperando você" filter always agree.
- `rowSummary(s, t)`: for a question, the question text. For permission, `ui.waiting`. Otherwise the existing
  `eventPreview(s.lastEvent)` (exported from `format.ts`), whitespace collapsed.
- `sortRows`: waiting, working, stopped (idle before disconnected). Inside each, the most recent `lastEvent.ts`
  first. Others go last inside their state.
- `overviewGroups(rows)`: groups by `folderKey(cwd)` with the 0.6.8 helpers (`folderKey`, `folderName`). Unlike the
  list, pinned sessions stay in their folder (the panel has no pinned section) and keep the pin icon. Groups are
  ordered by their best state (waiting, then working, then the rest), then by their most recent row.
- `startsClosed(group)`: every row is `stopped`.
- `shortPath(cwd)`: the group header shows the folder path as `claude agents` does, with `/home/<user>`,
  `/Users/<user>` or `C:\Users\<user>` shortened to `~`. The rule is a regex in the UI, so the hub contract does not
  change. The full path is in `title`.

### Components

- **`OverviewButton`** (in the `SessionList` footer). The footer becomes a row: `[OverviewButton][UsageMeter
  flex-1]`. When `UsageMeter` renders nothing, the button stands alone. In the collapsed list the two stack.
  - 44×40 button, `GridIcon` (new in `icons.tsx`), `title`/`aria-label` `t('ui.overview.open')`. With a count:
    `aria-label` `t('ui.overview.openWaiting', { n })`. When open: `aria-pressed="true"` and `bg-selected
    text-accent ring-2 ring-inset ring-accent`.
  - Count badge: `bg-waiting text-accent-contrast` (light: white on `#c2410c`; dark: needs a contrast check, since
    `#fb923c` with `#0e1015` text reads fine), `ring-2 ring-surface`, "99+" cap, hidden at 0.
  - `UsageMeter` takes a `className`/layout prop so it can share the row. Its popover still anchors left.
- **`OverviewPanel`** (`ui/src/components/OverviewPanel.tsx`), rendered by `Shell` in `<main>` in place of
  `ChatView` or the placeholder.
  - Props: `connected`, `others`, `unread`, `onOpen(id)`, `onReply(id)`, `onClose`, and `now` (tests).
  - Header: `h2` "Painel geral" and the summary ("3 esperando você · 1 trabalhando · 13 paradas"; zero parts left
    out; "Nenhuma sessão" when empty). On the right, the "Agrupar por pasta" checkbox (pref `acc.overviewFlat`,
    grouped by default, separate from the list's "Agrupar por projeto") and the X (`CloseIcon`,
    `t('ui.overview.close')`). On mobile the X becomes the back arrow on the left.
  - Filters: `Todas N`, `Esperando você N`, `Trabalhando N`, `Paradas N`, each with its dot (`bg-waiting`,
    `bg-busy`, `bg-idle`). Active: `bg-ink text-surface` (inverted, as in the mockup, in both themes). Inactive:
    `bg-surface border-line`. Scrolls sideways on narrow widths. A filter with 0 still shows. With a filter on,
    empty groups are hidden.
  - Body: one `section` (`bg-surface border border-line rounded-xl`). Group header (`font-mono text-xs
    text-muted`): ▾/▸, `shortPath`, "· N" or, when closed and all stopped, "· N paradas". A closed group with a
    waiting or working row shows its dot, like `groupActivity` in the list. Overrides of the open/closed default
    are kept in `Shell` state (`Map<key, boolean>`) for the page's life. A group that gets a waiting session opens
    by its default rule unless the author closed it explicitly.
  - Ticking: a 30 s interval re-renders "há X" and "Trabalhando N min" while the panel is mounted (as
    `UsageMeter` does).
- **`OverviewRow`**: the layout follows the **panel's** width, not the viewport (Tailwind 4 container queries:
  `@container` on the section, `@3xl:` for the grid). With the 360 px list, the pane is only 400–660 px wide
  between 768 and 1024 px.
  - Wide (`@3xl`): grid `minmax(180px,240px) 128px 1fr auto 52px`: dot + name (+ pin), state pill, summary, chips
    (+ "Responder"), time (+ unread count).
  - Narrow: two lines as in the mobile mockup. Line 1: dot, name, time. Line 2: "Esperando você · <summary>". No
    chips and no "Responder": the row itself opens the conversation and focuses the reply control when waiting.
  - Pills: waiting `bg-warn-bg text-waiting-text`; working `bg-busy-bg text-busy-text` ("Trabalhando 12 min" when
    `busySince`, else "Trabalhando"; "Agentes trabalhando" for idle with agents); idle `bg-field text-muted`
    "Parada"; disconnected `bg-field text-muted` "Encerrada"; not connected: chip "não conectada".
  - Dot: `bg-waiting`, `bg-busy` (with `ring-4 ring-busy-bg`), `bg-idle`, `bg-disconnected`.
  - Waiting row background `bg-banner-bg`, hover `bg-warn-bg`. In light mode these are exactly the mockup's
    `#fff7f2`/`#fdebe3`; in dark they become `#2d1f19`/`#3b2218`. Other rows hover `bg-field`. Rows are separated by
    `border-line`.
  - Chips (`bg-field text-muted rounded-md text-[11.5px]`): "2º plano" (`bgId`) or "terminal" (active without
    `bgId`); none for ended sessions. Context "◔ 54%" with the `ContextMeter` pie, which `ContextMeter.tsx` exports
    as `Pie`, in `text-waiting-text` at 80% and above and `text-danger` at 90% and above, like the meter.
    "agentes N" when `agentsWorking > 0` and not disconnected.
  - Time: "há X" from `lastEvent.ts` with a new `formatAgo` (`format.ts`): "agora" under 1 min, "N min", "N h",
    "N d". Full date in `title` and `<time dateTime>`.
  - Structure: `<li class="relative">` with the main `<button>` stretched over the row (`after:absolute
    after:inset-0`) and "Responder" as a sibling `<button class="relative z-10">`. There are no nested
    interactive elements. The accessible name of the main button is "name, state, summary".
  - Not connected rows: the main button toggles the inline note (`aria-expanded`). The note shows the hint and, for
    background sessions, the `claude attach <id>` command with a copy button.

### "Responder"

`Shell.onReply(id)` = `openSession(id)` plus a one-shot focus request (`{ sid, n }`, like `hitSearch`) passed to
`ChatView` as `focusRequest` (`{ kind: 'reply' | 'view', n }`; a row asks `view`). `ChatView` handles it once, after the first render of that session:

- a pending question with `answersFromApp`: focus the first control of `QuestionCard`;
- a question without answers from the app, or a permission: focus the "Abrir terminal" button when there is one,
  else the banner (`tabIndex={-1}`);
- otherwise (input, `needsInput`, idle): focus the `Composer` textarea (`Composer` gets an imperative `focus` via a
  prop or ref).

`answersFromApp` is fetched by `Shell` when a question shows up. When the request lands after the first render,
`QuestionCard` takes the focus when it becomes interactive, while the request is still pending.

### i18n keys (`ui.overview.*`, en and pt-BR)

| key | pt-BR |
|---|---|
| `open` | Painel geral |
| `openWaiting` | Painel geral, {n} esperando você |
| `title` | Painel geral |
| `close` | Fechar painel geral |
| `back` | Voltar para a lista |
| `summary.waiting` / `summary.working` / `summary.stopped` | {n} esperando você / {n} trabalhando / {n} paradas |
| `summary.empty` | Nenhuma sessão |
| `filters` | Filtrar por estado |
| `filter.all` / `filter.waiting` / `filter.working` / `filter.stopped` | Todas / Esperando você / Trabalhando / Paradas |
| `state.waiting` / `state.working` / `state.workingFor` / `state.agents` / `state.idle` / `state.ended` | Esperando você / Trabalhando / Trabalhando {d} / Agentes trabalhando / Parada / Encerrada |
| `group` | Agrupar por pasta |
| `groupCount` / `groupStopped` | · {n} / · {n} paradas |
| `chip.background` / `chip.terminal` / `chip.context` / `chip.agents` / `chip.notConnected` | 2º plano / terminal / Contexto {pct}% / agentes {n} / não conectada |
| `reply` | Responder |
| `replyAria` | Responder a {name} |
| `ago.now` / `ago.minutes` / `ago.hours` / `ago.days` | agora / {n} min / {n} h / {n} d |
| `connectHint` | Para conversar por aqui, conecte com {cmd} e digite /cc. |
| `copy` / `copied` | Copiar / Copiado |
| `noMatch` | Nenhuma sessão neste filtro. |

Plurals follow the existing pattern (`…One` keys where the language needs them: "1 parada", "1 esperando você").
The interactive hint reuses `ui.othersHint`.

### Hub changes (`src/hub/status.ts`, `src/hub/provider.ts`, `src/shared/types.ts`)

As in answer 2: `LiveSession.state`, `SessionView.needsInput`, `SessionView.busySince`, background sessions in
`others`, and the poll signature. `SessionList` filters `others` to interactive.

## Tests

Hub (`test/hub`):
- `status.test.ts`: `state` kept for `done`/`working`/`blocked`, dropped for anything else and for interactive
  entries without it.
- `provider.test.ts`: an active background session with live `state: 'blocked'` and status idle gets
  `needsInput`. Busy, waiting or a pending question win and get no `needsInput`. An interactive session never gets
  it.
- `provider.test.ts`: `busySince` equals the marker mtime floored to whole seconds; it is absent when idle and
  stable across two polls (no second `sessions` change). A new turn (marker rewritten) changes it.
- `provider.test.ts`: a running background session that is not connected appears in `others` with its `bgId`; a
  stopped one (no pid) does not.
- Cost guard: with the injected clock and lookup, two polls in a row with nothing changed run `listLive` and read
  files no more than before. Extend the existing FileCache/read-count test if there is one, else count `fs` calls
  through the cache.

UI (`ui/src`, inside `<LangProvider lang="en">`):
- `overview.test.ts`: state classification (question, permission, `needsInput`, busy, idle with agents,
  disconnected, others by status and state), counts, row and group order, `startsClosed`, pinned rows kept in
  their folder, `shortPath` (Linux, macOS, Windows, root, home itself), `formatAgo` boundaries.
- `OverviewPanel.test.tsx`: summary text, filter counts and filtering, closed stopped-only groups and toggling,
  waiting row class and "Responder", chips (2º plano/terminal/none for ended, context, agents), "Trabalhando N min"
  with injected `now`, the not-connected row opening its note with `claude attach <id>`, the X calling `onClose`,
  and Esc closing except inside an input or with a dialog open.
- `SessionList.test.tsx`: footer button with and without usage; the count is hidden at 0 and shows "99+" above
  99; `aria-label` with the count; `aria-pressed` when open; button present in the collapsed list; `others` section
  still interactive-only.
- `App.test.tsx`: the button swaps the conversation for the panel and back to the same conversation (Esc, X, the
  icon). A row opens its conversation and closes the panel. A list selection while the panel is open closes it.
  Mobile (narrow `matchMedia`): the panel is full screen and the back arrow returns to the list. Unread grows for
  the previous conversation while the panel is open.
- `ChatViewFocus.test.tsx`: `focusRequest` focuses the composer, the question card (answers on) or the terminal button
  (permission), only once.
- `i18n.test.ts` already enforces the same keys in both languages.

Manual (to "A testar no uso"): both themes, with and without a conversation background; desktop at 800 px and 1400
px; mobile; the collapsed list; a background session ending a turn with a question shows "Esperando você" within a
few seconds; hub CPU unchanged with the panel open (compare with the 0.6.19 numbers).

## Risks

- **`blocked` is Claude Code's own judgement** and is undocumented: it may be missing in a future version (the
  panel then falls back to the app's states) or flag a turn that did not really need input. It is shown as is.
- **Interactive sessions never get `needsInput`**: a terminal session that ended with a question shows as "Parada".
- **Badge vs. list:** a `needsInput` session counts in the badge but its list preview still shows the last
  message (not the orange "waiting" text). This is intended, but it may look inconsistent.
- **Not connected rows** can be clicked but open nothing. The inline note has to make that clear.
- **Width:** the 5-column row needs about 760 px. The container query keeps narrower panes on the two-line layout.
- **Dark badge contrast** (`#fb923c` with dark text) must be checked against the light-mode white-on-orange.
- **Side panel lost on return** (as on any switch today).

## Connect (a background session that is not connected)

`POST /api/background/<bgId>/connect` sits behind the usual token, Origin and Host checks and has no body. Its
steps:

1. Check `bgId` against `isBgId` (8 lowercase hex characters). Anything else gets 400.
2. Return 501 on Windows, as `/command` does.
3. Run a fresh `claude agents` lookup. A failed lookup gets 503 (`claude-missing` when `claude` is not found).
4. Look for the session: it must be listed with `kind: background` and this `bgId`. Otherwise 404.
5. Check its `sessionId` with `assertSessionId`. If it has an **active** registration, return 409
   `already-connected`. An ended registration may connect again.
6. Require `status === 'idle'`. `busy` (a turn is running) and `waiting` (a permission or question dialog, where
   typed text would answer the dialog) get 409 `busy`. `blocked` with status `idle` is allowed: Claude Code says
   that when a turn has ended with a question in its text, and the prompt is free.
7. Allow one connect at a time per session, plus a 15 s cooldown (`CONNECT_COOLDOWN_MS`). A second request gets 429
   `connecting`. A failed typing lifts the cooldown.
8. Call `type(bgId, RESUME_PROMPT)`. The text is the constant `/ai-chat-center:cc` and never comes from the
   request. A failure gets 502 `type-failed`; the log line is redacted with `redactAppSecrets`.

When `/cc` runs, the session registers as it would from the terminal. The next poll moves it from `others` to
`connected`, and the row becomes a normal connected row. `/cc` may also ask the open app window to show the session
(`useAppWindow`), which closes the panel on that conversation. The UI shows "Conectando…", then "/cc digitado…",
or a fixed error message per status (busy, already connected, under way, Windows, `claude` not found, failure).

## Security review

**Threat.** Anyone holding the app token (a compromised app page or hub, or the token leaking) could connect any of
the user's running background sessions. A connected session then takes signed app messages as the user's input.

**Same power as today.** The token already gives that power: "Nova sessão" starts sessions with `/cc`, "Retomar"
resumes ended ones with `/cc`, and `/command` types slash commands, including a bare `/cc`, into connected
background sessions. This route adds no new kind of action. It only reaches background sessions that the hub
already lists but that were never connected.

**Mitigations.**
- The route can type exactly one fixed string, `RESUME_PROMPT`. There is no request body and no user text. The
  `/cc` settings (`answers`, `window`, `usage`, `off`) cannot be typed: the 0.6.13 rule still covers `/command`, and
  this route has no argument to carry them.
- The id is validated as 8 hex characters. `scriptArgs` validates it again before the util-linux shell line.
- The session must be listed by `claude agents` as a running background session of the hub's own config directory.
- The route refuses a busy session and a session on a dialog, so the keystrokes never answer a permission or
  question prompt.
- One connect at a time per session, and a 15 s cooldown.
- Fixed error messages: the output of `claude attach` goes only to the hub log, redacted.
- No change to signatures, keys, tokens or `PROTOCOL`. The session gets its own per-connection key when `/cc`
  registers it.

**Residual risk.** A session that turns busy between the lookup and the typing would receive `/ai-chat-center:cc`
as a queued prompt. That is harmless: the same command runs at the end of the turn.

## Decisions (author, 2026-12-02)

1. Running sessions that never connected are shown and **count** in "Esperando você" and in the orange badge. The
   badge always equals the filter: both use `waitingCount`/`countRows`.
2. "Conectar" for non-connected **background** sessions ships in this version (see above). Terminal sessions get
   only the "/cc no terminal" note.
3. "Esperando você" covers Claude Code's `blocked` signal for background sessions and the question, permission or
   input prompts the app already knows. Nothing is guessed for terminal sessions.
4. An idle session with subagents working is "Trabalhando", with the "agentes N" chip and the pill "Agentes
   trabalhando".
5. No keyboard shortcut.
6. Ended sessions appear under "Paradas" with the "Encerrada" pill. A click opens the conversation with "Retomar".
7. "Agrupar por pasta" is a panel-only setting, on by default (`acc.overviewFlat` stores the opposite choice), and
   separate from the list's "Agrupar por projeto".

## Not covered

PRs, connecting terminal sessions from the app, stopped background sessions, a search inside the panel, a
keyboard shortcut to open it, URL/history integration, the waiting time of interactive sessions, scheduling (idea
15) and per-session usage (idea 18).

## Size

About 1 000–1 300 lines including tests. Hub ~60 lines plus ~150 of tests. UI: `overview.ts` ~150,
`OverviewPanel.tsx` ~350, footer and `App` wiring ~80, `ChatView`/`Composer`/`QuestionCard` focus ~40, `format.ts`
~20, ~35 keys × 2 locales, ~500 lines of tests. Then the version bump and the `plugin/dist` rebuild. One focused
dev session.

## Fix: states as Claude Code shows them (2026-12-02, after 0.6.22)

Live report (Claude Code 2.1.334): the `claude agents` screen said "5 awaiting input"; the panel said 2 waiting,
0 working. Two causes:

1. **Stopped at "Needs input".** `claude agents --json` lists a background session that Claude Code keeps at
   "Needs input" with `state: 'blocked'` and **no pid and no status**. `toLive` dropped it (no pid), so the app
   saw a session it knew as ended, and did not list an unknown one at all.
   - `queryLiveSessions` keeps them apart as `parked` (`LiveList = LiveSession[] & { parked?: ParkedSession[] }`),
     never in the running list: presence, exit detection, resume and connect still see only running sessions.
     An entry whose session id also runs (resumed) is not parked. A parked item has status idle, state blocked,
     `stopped: true`; with a status of busy or waiting it is not parked. No extra lookup: same `claude agents`
     call per cycle.
   - A session the app lists (connected, or ended in the app) that is parked gets `needsInput` (state idle or
     disconnected). The panel counts it as waiting, with "Responder". Its conversation shows "Retomar" (the
     ended state is unchanged): Reply focuses that button. Retomar runs `claude --bg --resume <id> /cc`, which the
     hub allows because no running entry has that session id; once the session reconnects the author replies in
     the message field. Not checked live yet: whether Claude Code reuses the parked job or starts a new one (both
     work for the app; a parked entry left behind with the same id is ignored while the session runs).
   - An unknown parked session joins `others` (marked `stopped`) and shows as "Esperando você" with the chips
     "não conectada" and "2º plano". Its note says no process runs, so the app cannot connect it: answer it on
     the `claude agents` screen (that resumes it), then type /cc. No Connect button and no attach command.
2. **Busy wins over blocked.** A background session Claude Code calls `status: 'busy'` and `state: 'blocked'`
   (a shell still running after a turn that ended with a question) is "Working" there. The hub keeps the prompt
   state idle when its turn marker says the turn ended, but no longer sets `needsInput` (only for status idle)
   and sets `SessionView.liveBusy` (Claude Code says busy, the turn marker does not). The panel shows it as
   "Trabalhando". `liveBusy` is in the poll signature; it changes when the shell starts or ends.

The badge still comes from `waitingCount`, the same function as the "Esperando você" filter.
