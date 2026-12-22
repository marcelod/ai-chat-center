# Side question (`/btw`) in chat mode

Round of 2026-12-22, version 0.11.17. Observed on Claude Code 2.1.355.

## Goal

Ask Claude something about a session from chat mode without entering its conversation, also while it works, and keep the questions of a session in a list.

## Where the answer comes from

- `SubagentStop` fires when a `/btw` ends, with the whole answer in Markdown (`last_assistant_message`). Claude Code draws it with cut tables and scrolling, so the screen is never the source.
- The same event fires for real subagents, prompt suggestions and recaps. Only a real subagent has its `agent_transcript_path` on disk. `agent_type` tells nothing: it is empty, or the session's `--agent` name, for the other three alike. So the hook hands over what may be the answer, and the hub takes the one the open panel shows.
- The side chat also writes a `state:kept` row in the transcript, with the question: a second source, used when the hook did not run.

## Asking

- The hub types `/btw <question>` through its own `claude attach` and reads the screen before every key (`src/hub/sideScreen.ts`, a closed set of states; anything else: nothing is typed). It presses Enter only when the prompt holds exactly its line.
- Two panels exist. The side chat (the built-in plugin `cc-plugin-btw`) closes with `ctrl+x x`; the overlay, shown when that plugin is off, closes with Space. Esc is never sent: it stops Claude's turn.
- `ctrl+x x` closes one thread of the side chat and does nothing when the panel lost the keys, as when a permission opens while it answers. Then the hub hides it with `/btw` alone, at a free and empty prompt only. Behind an open permission the panel stays; it takes no keys, and the next side question hides it.
- The overlay may have room for a few lines of a long answer only (its footer then offers to scroll): those must be how the hook's text starts.
- Refused, with the question kept in the field: terminal session, Windows, an open permission or question, the app's terminal open, unsent text in the session's prompt, another panel open, another side question under way.
- `/btw` through the command route is refused: only this route closes the panel again. The rule for other commands (only at a free prompt) did not change.
- `claude agents` calls the overlay an open dialog ("waiting"): while the hub has it open, the app does not show it as something Claude asks.

## Storing

`~/.ai-chat-center/side-questions/<sid>.json`, 0600, the 50 newest, secrets masked before writing and again before sending. `side-answers/<sid>/` exists only while a question is under way; without its `ask.json` the hook does nothing. A question cut short with its hub reads as not answered. The session list carries only the count and a mark that changes with the list.
