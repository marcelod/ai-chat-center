# Session role tag: the skill or the agent that defines a session

Round of 2026-12-29, version 0.11.18; copies corrected in 0.11.19. Observed on Claude Code 2.1.299 to 2.1.358 (live tests on 2.1.358).

## Goal

A discreet tag that says what a session is for: the agent it was started with, or the first skill the person called in the conversation. In the session list, the conversation header and the overview. The header also lists the other skills.

## What Claude Code records

| Question | Finding | Seen in |
| --- | --- | --- |
| Who called a skill | Typed: a command row (`<command-name>/x</command-name>`, `origin.kind: "human"`), then its child, an `isMeta` row with `invokedSkill: { name, path }`. Called by Claude (Skill tool): the same `isMeta` row with `sourceToolUseID`. | 2.1.346 to 2.1.358: 104 rows, no exception |
| Compaction | No new `invokedSkill` row. One `invoked_skills` attachment: without who called or the order, and it may leave out a skill called before (a real copy lists only `/cc`, after a typed `/coordinator`). So it is not used. | 2.1.353, 2.1.358 |
| `/clear` | A new session id and a new file. | 2.1.299 to 2.1.358 |
| Resume that becomes a copy, fork | A new file that repeats rows with their ids and times, but starts at the last compaction: earlier skill rows are not in it. | 2.1.358 |
| Starting agent | `agent-setting` rows (`agentSetting`), repeated on every turn, also after `/clear` and in a fork. So nothing has to be stored when the app creates the session. | 2.1.358 |

Also:

- `promptId` does not pair a command with its skill (some are shared with an older command). `parentUuid` does.
- `/loop` firing again writes command rows without a human origin. They are not the person's.
- Subagents' skills are only in the subagents' own files.
- `path` starts with `userSettings:`, `projectSettings:`, `plugin:` or `bundled:` (Claude Code's own, such as `/doctor`).
- Before 2.1.346 there is only `attributionSkill` on the replies (from 2.1.299). It is used only right after a matching command typed by the person.

## Rules

- Main tag: the agent; else the first skill the person called. It never changes later in the conversation. `/cc` never counts, nor do built-in commands (they load no skill).
- Claude Code's catch-all agent, `claude`, is ignored: it says nothing about the role.
- Only skills Claude called: no main tag; the header shows "N skills".
- In doubt, no tag. A transcript that begins at a compaction, and whose original the app does not know, is such a case, whatever that compaction restored: what was called before is not in the file. Its list of skills still shows, and so does the agent. A conversation compacted in its own file keeps its tag.
- A skill named in an app message to a terminal session arrives as text. If Claude then loads it, it counts as Claude's.

## Reading

- The transcript parser takes the signals as it reads (`src/hub/transcript/skills.ts`); nothing is read twice.
- The hub reads only the last 64 KB of a long transcript until the conversation is opened. The part before it gets one light pass: chunks of 1 MB, and only the lines with a marker are parsed. It runs once per reader, one transcript at a time, after the list is built, so the tag of a long conversation comes with a later list.
- `~/.ai-chat-center/skills/<sid>.json` keeps the summary: names, origins, times and counts, never a skill's text or path. It serves ended sessions, the first list after a hub start, and copies made by Resume: the copy starts from the original's summary, and rows it repeats are not counted again. It is deleted with the session's other data, and read back with the same checks as the transcript (a damaged entry is left out).
- Copies linked before 0.11.18 have nothing from their original. After a list is built, in the same queue as the light passes, the hub looks once per run at each listed session (`src/hub/skillRecovery.ts`): it goes up the `continuedAs` links, also through sessions removed from the app, and rebuilds each copy from the oldest on, from the transcripts. Each transcript is read at most once, and not again when its reader already has the facts. The result is kept (also "the original had none"), so the next hub run reads nothing. When the original cannot be read, that is one failed open per hub run.
- A copy's own counts come from its transcript again, on top of the original's. If the original went on after the copy was made, what it loaded since the copy's first own load is left out.
- The file has `rules: 2`. One without it (0.11.18) is rebuilt once from the transcript, as it may hold a main skill that is not the first.
- Cost on a real chain (16.7 MB, 2.6 MB and a live 7.7 MB): 44 to 60 ms in the background, once; under 1 ms on the next hub run.
- Limits: 30 different skills (the main one always kept), 500 loads, names up to 100 characters in a closed set of characters.
- Not connected sessions have no tag: the hub does not read their transcripts for the list. Sessions that ended before 0.11.18, other than those copies, have one only when the transcript fits in the 64 KB already read.

Cold start, on real transcripts, all as connected sessions (before → after):

| | 10 files, 436 MB | 40 files, 782 MB |
| --- | --- | --- |
| First list | 1.4 s → 1.3 s | 2.5 to 3.0 s → 2.7 to 2.9 s |
| Last tag shown | 1.9 to 2.0 s | 4.3 to 4.6 s |
| Later lists (median) | 7 ms → 9 ms | 18 ms → 22 ms |

## Interface

- The tag has the short name (`superpowers:brainstorming` → `brainstorming`); the full name and the origin are in its tooltip and in its text for screen readers. The wording is "loaded in this conversation", never "in use".
- Neutral, 11 px, and the first to give up its room. In the list it is on the preview line (at most 40%), away from the name, the time and the unread count; when the session waits for you, the warning takes the room first.
- In the header, the tag and "+N" are one button that opens the list: full name, origin, first time, and how many times you and Claude called it. The main skill comes first. Esc closes it and returns the focus.
- In a column under 28rem (a phone, two conversations side by side) the header tag has a line of its own.

## Not done

Search or filter by skill; tags on not connected sessions; "in use now".
