# Composer history: ↑ and ↓ recall sent messages

Backlog: "Seta ↑ e ↓ para as últimas mensagens enviadas". UI only; no hub or protocol change.

## Behaviour

In the message field of a conversation, like a shell:

- ↑ shows the last message the author sent in that conversation; each further ↑ the one before. Past the
  oldest, ↑ does nothing.
- ↓ walks forward; after the newest it brings back the text that was in the field before the first ↑
  (empty, or the draft being typed).
- After each step the caret goes to the end of the text.
- ↑ acts only with the caret on the first line of the text, ↓ only on the last line, so moving in a
  multi-line text works as usual. When the text wraps (its height is more than its logical lines), the line
  of the caret cannot be told from the text, so ↑ needs the caret at the very start and ↓ at the very end
  (in a browser, one ↑ on the first visual line takes the caret to the start, so a second ↑ recalls).
  With a selection, ↑ looks at its start and ↓ at its end.
- While an entry is shown untouched and the caret is still at its end, ↑ and ↓ keep walking even if the
  entry has several lines.
- Editing a shown entry makes it the new draft: the next ↑ starts again from the newest message and puts the
  edited text aside. Sending (edited or not) sends it normally; the walk starts over.
- No effect with Shift, Alt, Ctrl or Meta held, during IME composition, or while the command list (`/` in a
  background session) is open: there the arrows keep moving in the list.
- Each conversation has its own history; switching conversation starts over (the composer is keyed by
  session id, and the hook also resets on a new session id).

## Source of the history

`sentHistory(events, queued)` in `ui/src/useMessageHistory.ts`, computed in ChatView from the timeline:

- `user` events, whatever their origin (typed in the terminal or sent from the app), then the messages still
  queued or failed (pending and not yet in the transcript), oldest first.
- Left out: `!` shell commands (sent again from the app they would be a prompt, not shell mode), tool
  results, agent messages, recaps and notices (they are other event kinds), and empty texts.
- Slash commands: the transcript parser does not turn them into `user` events, and commands typed into a
  background session from the app go through `onCommand`, not the timeline, so they are not in the history.
- Attachments: only the text comes back (attachment lines are stripped with `splitAttachments`, as the
  bubbles do); a message with only attachments is left out. Re-attaching files would need the uploaded paths
  to still exist and is not done.
- Consecutive identical entries count once.

## Drafts

While an entry is shown, the draft saved for the conversation (`ui/src/drafts.ts`) is the text put aside
before ↑, not the entry, so switching conversation or reloading mid-walk keeps the real draft. Sending a
recalled entry clears the field and so the draft, as in a shell.

## Code

- `ui/src/useMessageHistory.ts`: `sentHistory` and the `useMessageHistory` hook (`onKeyDown` returns true when
  it took the key; `draftFor(text)` gives the text to save as draft).
- `Composer`: new optional `history` prop; the hook runs after the command-list keys and before Enter.
- `ChatView`: passes `history`.
- Tests: `ui/src/useMessageHistory.test.tsx`.
