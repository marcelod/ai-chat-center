# Design round 0.12.0: stable header, usage footer, row badges, composer footer, one dialog, settings page

Proposals drawn in the screens canvas "AI Chat Center — telas do app" (section "Fase 2 — propostas de melhoria
(2026-12-14)") and approved by the author on 2026-12-14. Each item names its board.

## P1 · Stable conversation header (board "P1 · PROPOSTA A")

Problem: in the chat header the search button exists only in chat mode, and both the chat/terminal toggle and the
status pill carry `ml-auto`, so they split the free space. Switching modes (and the "terminal open" badge) moves the
toggle: back from the terminal, the search button lands where the Terminal button was and the next click opens search.

Decision:
- One group on the right, in this order: search, a divider, the Chat/Terminal toggle. Nothing else has `ml-auto`.
- The search button is always rendered. In terminal mode it is disabled (`aria-disabled`), dimmed, and its title
  says search works in chat mode.
- The toggle buttons show their names ("Chat", "Terminal") with a fixed width each, so the bold active label does
  not change the width. Below the `md` breakpoint (and when the side panel leaves little room) they show icons only.
- The status pill moves next to the name, as a small pill with a dot; it is still the button that opens the
  subagents.
- The green "terminal open" badge goes away: the toggle already shows the mode.
- The info line keeps the path, the branch (SVG branch icon instead of `⎇`) and `claude attach <id>` with an SVG copy
  icon instead of `⧉`.

## P2 · List footer with the 5-hour usage (board "P2 · PROPOSTA A")

Problem: next to the two footer buttons the meter has about 216 px, so "5-hour usage" and "30% · resets in 2 min"
each wrap onto two lines and the footer changes height.

Decision: three fixed lines that never wrap: label left and percentage right (bold; the waiting colour from 80%),
the bar, then "resets in …" (or "Restarted" / "No updates") in 11 px. `whitespace-nowrap` with truncation.
The collapsed list keeps the percentage only.

## Quick fixes

- Schedules summary: singular forms ("1 active", "1 paused"); new keys `activeOne` and `pausedOne`.
- Schedule form: the model options use the same label as the cards ("Opus", "Sonnet"…), not the raw id.
- Text glyphs replaced by SVG icons where this round touches the code (header, composer footer, dialogs).

## P3 · Conversation row badges (board "P3 · PROPOSTA")

Problem: the orange agents chip and the blue unread counter have the same shape side by side.

Decision: working subagents become a small orange count on the avatar corner, in place of the state dot (any state
but disconnected). The unread counter stays alone on the right, and the time turns accent and semibold when there is
unread news. A row waiting for the author shows a warning icon before the preview. Group headers keep their
summary chips.

## P4 · Composer footer (board "P4 · PROPOSTA")

Decision:
- A short hint ("Enter sends · Shift+Enter new line · Ctrl+Enter joins the turn") followed by an info icon whose
  title (and accessible description) is the whole sentence of today.
- Context, model and permission mode use one chip style (border, surface, 11.5 px); the model chip keeps its menu
  arrow (SVG). The mode chip shows the mode name with an SVG icon instead of `⏵⏵`.
- The quick replies button gets an SVG bolt icon and the word "Replies" instead of the `⚡` emoji.
- The plugin version shows only when it differs from the hub (old or newer): that is when it matters, and it keeps
  its Update button. The version stays in the settings page "About".

## P5 · One dialog (board "P5 · PROPOSTA")

Decision: a shared `Dialog` component (`ui/src/components/Dialog.tsx`): backdrop `bg-black/40`, panel `max-w-md`,
`rounded-xl`, title 18 px semibold with an optional subtitle and a × close button, body, and a footer with a top
border and 40 px buttons (secondary with a border on the left, primary on the right, danger only to delete). It keeps
the current behaviour: Escape closes, Tab stays inside, a click on the backdrop closes (not a drag that ends there),
focus goes back where it was. Used by New session, Stopped sessions, Cold cache, the background picker, Scenes and the Schedules dialogs; a
`faint` backdrop lets the Scenes stage preview show the conversation behind. Shared button classes `btnPrimary`, `btnSecondary`, `btnDanger`.

## P6 · Settings as a page (board "P6 · PROPOSTA (opção)")

Decision: the ⚙ button opens Settings in the main area, like Overview and Schedules (and shows pressed while open).
Sections:
- Appearance: theme previews (the grid of today) and language as two buttons.
- Scenes: the scene settings inline (same fields as the Scenes dialog), without the stage preview: the preview
  shows the conversation's own scene, which the page hides, so it stays in the Scenes dialog that "Adjust scenes…"
  in the background picker opens over the conversation (the page says where to find it).
- Conversations: show file changes, group by project.
- Notifications: system notifications with its status line.
- Sessions: clean up stopped sessions (opens its dialog).
- About: version, What's new, the new version line with Update.
- Usage hint when no usage is recorded.

Escape closes the page (as Overview) and gives the focus back to ⚙, a back button on phones, a close button on
desktop. The page is a container: below 48 rem of its own width the two columns become one. Opening a conversation, Overview or Schedules closes Settings.

## Not in this round

Board "P2 · PROPOSTA B" (labelled footer buttons) and "P1 · PROPOSTA B" (tabs) were not chosen.
