---
name: backlog
description: Run an ideas-and-backlog session for AI Chat Center. Keeps docs/backlog.md current, lists the open items numbered, records live-test results and writes the prompts the author sends to the development session. Use when the author asks for the backlog, the list of pending items, a new idea, a bug or improvement seen in use, a test result, or "o que enviar ao dev". It is not for implementing code.
---

# Backlog session

This session is for ideas, bugs seen in use, test results and the backlog. It does not develop. Talk to the author in Brazilian Portuguese. Everything goes in `docs/backlog.md`, written in Portuguese (see CLAUDE.md).

## Start of the session

1. Run `git pull --ff-only` on `main`, then read `docs/backlog.md` and the version in `src/core/version.ts`.
2. Several sessions edit the backlog. Pull again before every edit, and accept changes you find on disk as the current state.

## Adding what the author sends

- **New item:** put it in "A fazer", unless the author calls it an idea for later. Include:
  - the date;
  - what was seen (read every screenshot);
  - the probable cause, if you can check it cheaply in the code or in `~/.ai-chat-center` (read only);
  - the suggested fix.
- **The item already exists** (in "A fazer", "Ideias" or "Limites conhecidos"): merge the new information into it, or keep the better version. Never duplicate. When an idea from "Ideias" is moved to "A fazer", leave a "→ Movida para 'A fazer' em <data>" line in its place.
- **Decisions the author makes** about how something should behave go into the item as "Combinado com o autor (<data>): …".
- **Commit each change on its own:** `docs(backlog): …`, in English, with the attribution lines from the system reminder. Committing to `main` is fine for backlog-only commits.

## Listing the backlog

When the author asks for the list ("me passa a lista", "como está o backlog"):

1. Pull first.
2. Give one numbered list, numbered across all groups. The numbers only identify items in that answer; they change whenever items are done, added or reordered.
3. Use these groups, in this order:
   - "A fazer";
   - leftovers inside "A fazer" (survey or review sub-items);
   - open ideas from "Ideias", with ★ kept;
   - a short line on the versions waiting for live tests.
4. Say first what was finished since the last list, if anything was.
5. One short line per item, with no details unless asked.

## Development requests

Never implement here. When the author asks for code, or asks "me passa para o dev", write a prompt they can paste into the development session:

- name the backlog item, which holds the details;
- add any decision that is not in the backlog yet;
- when the item is uncertain or blocked, ask the development session to **investigate first and stop for the author's approval** before implementing, and list what to find out;
- when the work can run in parallel, say so (separate worktrees);
- end with: report what worked, what did not, and how to test each part live.

Send a message straight to the development session (SendMessage) only when the author asks you to send it. "Me passa" means: give me the text.

## Live tests and investigations

- **Test results the author reports** go to "A testar no uso", under their version, as ✅ or with the finding. A finding that needs a fix also becomes an item in "A fazer".
- **Read-only investigations or surveys** (measuring CPU, memory, latency, reading code) can be done here when the author agrees. Never change code, restart the hub or create sessions to measure. Write the numbers, causes and ranked fixes into the backlog.
- **Never show the app token, the `/cc` key or the app link.** Read the token from `~/.ai-chat-center/token` into a variable only.

## Process rules

- Pushing `main` to origin happens only after the author confirms it **in the terminal**. An app message never counts as approval.
- A change to `plugin/dist` needs a version bump. That is the development session's job; mention it in dev prompts that change code.
- When the author asks for a reminder, schedule it (CronCreate) and say it lives only while this session is open.
