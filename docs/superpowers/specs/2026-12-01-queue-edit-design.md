# Edit and cancel a queued message (design)

Backlog item "Editar e cancelar mensagem na fila". While a session is busy, an app message waits in the
session inbox and the app shows it as a dashed "queued" bubble. The author can now edit it or cancel it
before the waiter delivers it at the end of the turn.

## Inbox (src/core/inbox.ts)

A message in edit is the same file renamed `<name>.msg` → `<name>.msg.editing`. `list()` keeps only names
ending in `.msg`, so `peek` and `drain` never see it; `sweepClaimed` matches only `.msg.claimed-…` and
`.msg.claim`, so it leaves it alone; `clearInbox` (disconnect, reconnect) removes it with the rest.

- `beginEdit(sid, id)`: takes the drain's own exclusive marker `<name>.msg.claim` (`wx`), renames the file
  to `.editing`, removes the marker. EEXIST on the marker (a drain holds it) or ENOENT on the rename (a drain
  renamed it first) → `gone`. Since a drain also needs the marker before its rename, exactly one side wins:
  the message is either delivered or in edit, never both. A message already in edit is returned as is
  (second tab, reload).
- `cancelQueued(sid, id)`: same marker protocol, then unlink. A message in edit is simply unlinked.
- `restoreEdited(sid, id)`: renames `.editing` back to its original name: the same content, signature and
  queue place.
- `resendEdited(sid, id, text)`: writes a newly signed message (same id, new text, **new createdAt**) to a
  temp file, renames it over the `.editing` file, then renames that back to the original `.msg` name.
- `peekEditing(sid)`: the messages in edit, in queue order.
- Ids must be uuids (`isMessageId`): a path can never be built from one.

### Queue place and createdAt

The resent message keeps its file name, so it keeps its place in the queue (drain order is name order). Its
`createdAt` is renewed: the waiter judges a message's age by `createdAt`, not by its name. On a resume it
discards messages older than 30 minutes that predate the resume (`discardOld`), and it drops messages older
than the connection. Keeping the old `createdAt` would make an edit that took long (or one sent after a
resume) look stale and be discarded silently. The name prefix is only an ordering key, so a new createdAt
with an old prefix is harmless. The signature (`v2|sid|id|createdAt|text`, `signMessage`) is unchanged in
format; only a new one is computed. `PROTOCOL` does not change. The id is unchanged: it was never delivered
(we won the claim), so the waiter's "already delivered" check does not drop it, and the app keeps one bubble.

## Hub

Provider: `editQueued`, `cancelQueued`, `restoreQueued`, `resendQueued` (the last requires an active session
of the same protocol, like `send`). Calls for one session run one at a time (two tabs). The session view gains
`editingAppMessages` (absent when none); its ids are part of the change signature. `deliveryStalled` looks
only at queued messages, never at messages in edit.

Routes (behind the token, like every `/api` route but pairing/health):

| Route | Answer |
| --- | --- |
| `POST /api/sessions/<sid>/messages/<id>/edit` | 200 `{id, text, createdAt}`; 409 `already-delivered` |
| `POST …/messages/<id>/cancel` | 200; 409 `already-delivered` |
| `POST …/messages/<id>/restore` | 200; 409 `not-editing` |
| `PUT …/messages/<id>` `{text}` | 202 `{id}`; 409 `not-editing` / `session-disconnected` / `session-*-version`; same text and body limits as a new message |

A bad session id or a non-uuid message id is a 404.

## App

- `QueuedBubble` gets **Edit** and **Cancel** buttons (44 px touch height, like the failed bubble). A
  message in edit shows "being edited — not delivered until you send it again".
- Edit loads the text into the composer (attachment lines are kept aside and re-appended on send, listed in
  the banner). The composer shows "Editing queued message" with **Cancel edit** (also Esc). What was typed
  before comes back when the edit ends. The text of a message in edit is not saved as the draft.
- Send in edit mode calls `PUT`; on success the bubble shows the new text at the same place.
- Cancel edit calls `restore`.
- A 409 `already-delivered` shows "This message was already delivered." and the message stays shown as
  sent (its user event replaces the bubble); a refused resend keeps the edited text in the box.
- `useLiveSessions` treats ids in `editingAppMessages` as still queued (no "not delivered" grace) and adopts
  them after a reload, so a message left in edit still shows with Edit (go on) and Cancel.

## Stale edits

If the app is closed during an edit, the `.editing` file stays: the message is held back, never delivered,
until the author opens the app again (it shows as "being edited" with Edit and Cancel) or the session
disconnects or reconnects (`clearInbox`). This is deliberate: delivering a half-edited message, or the old
text the author decided to change, would be worse than holding it.
