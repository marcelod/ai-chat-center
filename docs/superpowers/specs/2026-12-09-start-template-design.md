# Start template in the new session dialog (2026-12-09)

Backlog idea 32 "Modelo de início na nova sessão". The author decided (2026-12-09) to build it: the "+" dialog gets
a "Start template" choice, None by default plus the user's Claude Code skills and agents, so a new session can
start already acting, for example, as a coordinator of developer agents (the user skill `coordinator`).

## How a template starts

The new session still starts with `claude --bg [-n] [--worktree=] [--model] [--effort] … "/ai-chat-center:cc"`.
The first prompt must stay the bare `/cc`: it is what connects the session, on every platform, and when the
template part fails the session is still connected and usable.

- **Agent:** `--agent <name>` is added before the prompt. Claude Code runs the main thread as that agent; the /cc
  prompt and its hooks run as usual. One process, no timing, works on Windows too.
- **Skill:** after `claude --bg` returns its short id, the hub waits until that background session has connected
  (an active registration: its /cc hook ran) and is at a free prompt on two looks in a row (2 s apart: the /cc
  turn has ended, not just begun; the hook writes the registration just before its busy marker), then types
  `/<name>` once through `claude attach` (`typeCommand`, the same path as `/reload-plugins` and Connect). It gives
  up after 3 minutes; the session is then a plain connected session. The watch stops with the hub.

Options set aside:

- `--append-system-prompt "invoke skill X"`: relies on the model obeying, cannot run a skill with
  `disable-model-invocation`, and the text stays in the system prompt for the whole session (it would ask again
  after `/clear` or a compaction). Typing the command is exactly what the user would do.
- Putting the skill body into `--agents '{…}' --agent x`: file contents on a command line (quoting on Windows,
  length limits), and a skill is not an agent.
- New `/cc` arguments (`/cc start x`) or hook changes: more surface on the security-sensitive `/cc` parser for
  something the hub can do from outside.

Windows: `claude attach` typing is not available there (`CommandUnsupportedError`), so the listing leaves skills
out and says so (`skillsUnavailable`), and a skill template in a POST is refused before anything starts (400
`template-unavailable`), never a session left half configured. Agents work on Windows.

## Hub

- `src/hub/startTemplates.ts`:
  - `listTemplates({ userDir, cwd, skills })` reads `<userDir>/skills/*/SKILL.md`, `<userDir>/agents/*.md`,
    `<cwd>/.claude/skills/*/SKILL.md` and `<cwd>/.claude/agents/*.md`, one level only, dot entries skipped, at most
    200 entries per folder and the first 8 KB of each file. `userDir` is the folder's Claude config dir
    (`configDirOf` of its registrations) or `<home>/.claude`, as everywhere in the hub.
  - Only `name`, `description` and `user-invocable` are read from the frontmatter (`parseFrontmatter`: one-line
    values, quoted or not, `>`/`|` blocks). The description has control characters removed and is capped at 200
    characters. Nothing else of a file ever leaves the module.
  - Names: `^[A-Za-z0-9][A-Za-z0-9_:-]{0,63}$` (`isTemplateName`, the same rule as `isAgentName` in
    `bgSessions.ts`), so a name is safe on a command line (also on Windows, unquoted) and as a typed command.
  - A skill's name is its folder name; it is offered only when the frontmatter `name` is absent or the same, so
    the hub does not depend on which of the two Claude Code uses. Left out: `user-invocable: false`, names of
    Claude Code's own commands (`clear`, `logout`, `model`… typed, they would run the built-in), and the `/cc`
    command itself.
  - An agent's name is its frontmatter `name` (Claude Code requires it); a file without a valid one is skipped.
  - One entry per kind and name (the user level is listed first), sorted, skills first, at most 100.
  - `typeWhenReady(bgId, text, deps)` is the watch described above, with injected lookups, clock and pause.
    It never throws; failures go to the hub log.
- `GET /api/templates?cwd=<folder>` answers `{ templates, skillsUnavailable? }`. The folder is checked as for a new
  session (a known folder or a folder inside the home folder), so the route never reads another place.
- `POST /api/sessions` takes `template: { kind: 'skill' | 'agent', name }` (null or absent: None). The template must
  be in the listing for that folder, not just match the name rule (400 `unknown-template`). An agent goes to
  `startInBackground({ agent })`; a skill answers `201 { ok, bgId, template: 'pending' }` and starts the watch, or
  `template: 'not-typed'` when `claude --bg` showed no short id.
- `startInBackground` validates `agent` and adds `--agent <name>` before the prompt.

## App

- `NewSessionDialog` gets a "Start template" select under model and effort: None, then optgroups Skills and
  Agents; a folder's own templates show "(this folder)". The list is asked again when the folder changes (stale
  answers ignored); a choice the new folder does not list goes back to None. Loading or a failed list never
  stops a start with None.
- Under the field: the chosen template's description (3 lines at most) and what will happen ("Typed as /x once
  the session has connected…" or "The session runs as the agent x"); on Windows, a line saying skills are not
  available there.
- The last choice is remembered per browser (`acc.lastTemplate` in localStorage) and offered again only when the
  folder lists it.

## Limits

- A message sent from the app right after the start can reach the session before the skill is typed: the skill
  then runs after that message's turn.
- If the skill is not typed (timeout, `claude attach` failed), only the hub log says so; the dialog's hint tells to
  type `/<name>` in the chat.
- An agent's own `model` in its frontmatter and the dialog's model: Claude Code decides which wins.
- Plugin skills and agents are not listed.
- The folder's templates come from `<cwd>/.claude` only (not from the git root when a subfolder is chosen). With
  an isolated session the session runs in the new worktree: a folder skill or agent that is not committed is not
  there, and `/<name>` is then an unknown command.
- "Free" is what `claude agents` says (`idle`; the hub's busy marker is read only when it says busy), so the two
  looks 2 s apart are what keeps the skill from landing inside the /cc turn.
- The list of Claude Code's own command names left out is partial.
- `--agent` together with the `/cc` prompt in a background session is not verified live yet (no real session was
  created while building this).
