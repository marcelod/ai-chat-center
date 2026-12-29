# Start templates from plugins, favorites and hidden (2026-12-29)

Follows `2026-12-09-start-template-design.md` (idea 32). The author's `coordinator` became a plugin, so the "Start
template" list no longer had it. This round lists the skills and agents of the enabled plugins and adds idea 34:
favorites first, and hiding the ones not wanted.

## What Claude Code does (2.1.358, checked live)

Checked with `claude plugin list --json`, and against the `slash_commands` and `agents` of the `init` event of
`claude -p "/context" --output-format stream-json`, with the author's plugins and with a test marketplace in a
throwaway `CLAUDE_CONFIG_DIR`.

- `claude plugin list --json`, run in a folder, says per plugin `enabled` for a session in that folder: user,
  project and local settings are applied (a plugin of another project, or turned off in `settings.local.json`, is
  `enabled: false`). It takes 0.55 to 0.6 s. `installPath` is the copy; `readFromFolder` is there for a folder marketplace,
  and is where the plugin is loaded from. Plugins built into Claude Code or synced from claude.ai have no path.
- The prefix is the `name` of `plugin.json`, or the marketplace's name for the plugin without a manifest.
- Skills: `skills/<dir>/SKILL.md` is `/plugin:<dir>`, whatever the frontmatter's `name`. `skills` in the manifest and
  in the marketplace entry add to it; a declared folder that holds a `SKILL.md` is one skill, named by its frontmatter.
- Agents: `agents/*.md`, named by the frontmatter or else the file; a subfolder goes in the name (`plugin:sub:x`).
  `agents` in the manifest replaces the default folder; in the marketplace entry it adds.
- Commands: `commands/*.md` by file name, subfolders in the name (`/plugin:git:pr`), replaced and added like agents.
  Claude Code itself lists them as skills.
- Links inside a plugin: a linked skill folder counts, unless that skill is already there under its own name; linked
  `.md` files do not.
- `claude plugin list` does not show what the marketplace entry declares; `installed_plugins.json` has it
  (`entryDeclarations`). A real plugin (hyperframes, 9 skills) names its skills only there.
- `/coordinator:coordinator` typed through `claude attach` loads the skill (`invokedSkill` in the transcript), and
  `claude --bg --agent plugin:agent` runs as that agent (`agent-setting`). The role tag shows both.

## Hub

- `src/hub/pluginTemplates.ts`:
  - `createPluginLookup` runs `claude plugin list --json` in the folder, with its config dir. The answer is kept per
    folder while the settings files, `installed_plugins.json` and `known_marketplaces.json` keep their time and size,
    for 5 minutes at most. Simultaneous calls share one run. A failure, a timeout (10 s) or unexpected output is null.
  - `listPluginTemplates` reads each plugin's folder by the rules above.
  - Not offered, because it is not certain: plugins with a load error, two plugins of the same name, a manifest that
    cannot be read, `commands` given as an object, plugins with no folder. Also `/cc`, `user-invocable: false` and names
    outside the name rule. A built-in command cannot shadow a `plugin:skill`.
  - Every file and folder is resolved (`realpath`) and must be inside the plugin's folder.
  - Limits: 60 plugins, 1000 files and folders read, 8 KB per file, 200 skills and 100 agents. They are apart from the
    100 of the user and the folder, which are never cut by plugins.
- `GET /api/templates`: the user's and the folder's, then the plugins' (`scope: 'plugin'`, `plugin`). `pluginsFailed`
  when the plugins cannot be told.
- `POST /api/sessions` still takes only what the listing offers for that folder. The plugins are asked only when the
  template is not one of the user's or the folder's.
- Names go up to 129 characters (`plugin:name`).
- Windows: agents only, as before.

## App

- The native select stays: choosing is as quick as before, on a phone too. Plugin items show as
  "coordinator (coordinator plugin)". Favorites are the first group; hidden ones are left out, except the chosen one.
- "Favorites and hidden…" under it opens a list with a search and two toggles per row, a star and an eye. The
  ones already hidden come first, and the link says how many there are. Rows do not move while it is open. The list is
  one Tab stop, with arrow keys inside.
- One mark at a time: hiding takes the star off, and the star shows a hidden one again.
- Marks are kept per browser (`acc.templateMarks` in localStorage), like the last choice. A mark whose template is not
  listed is kept: it may belong to another folder.
- While the list loads the select says "Loading…". Start waits for it only when there is a remembered template,
  which would otherwise be dropped without a word. When the plugins cannot be told, the remembered choice is kept.

Set aside: replacing the select with a custom list (more to learn and to get right with a screen reader, for people who
never mark anything); keeping the marks in the hub's config (the other list choices are per browser).

## Cost

Author's 8 plugins (46 skills and commands, 4 agents), `GET /api/templates`: 0.6 to 0.7 s the first time in a folder and
0.09 to 0.13 s after that, nearly all of it the check of the known folders, which was there before. Reading the plugin
files takes 4 to 27 ms. The dialog opens at once; only this field waits.

## Limits

- A project's plugins are enabled for its root folder only, not for a subfolder (that is Claude Code's answer).
- With an isolated session, `settings.local.json` is not in the new worktree: a plugin enabled or disabled there may
  differ.
- `entryDeclarations` is an internal record; if it changes, the skills declared only there stop being offered.
- Skills turned off with `skillOverrides` in the user's settings are still offered (as before this round).
