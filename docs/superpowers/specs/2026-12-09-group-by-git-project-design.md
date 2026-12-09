# Group by git project (2026-12-09)

Backlog item "Agrupar por projeto, não só por pasta". "Group by project" (spec 2026-11-27-group-by-project) grouped
by the session folder, so a project's linked worktrees (`.claude/worktrees/x` inside it, or a sibling folder) and
its subfolders each made a group of their own. The author decided (2026-12-09) that the option now groups by the
git project, with no way back to the folder grouping.

## Hub

- `readProjectRoot(cwd)` (`src/core/gitBranch.ts`) walks up from the folder to the first `.git`, from files only
  (no `git` process), sharing the walk with the branch lookup (`findDotGit`):
  - a `.git` folder: the project is the folder holding it;
  - a `.git` file whose `gitdir:` (absolute or relative to the folder holding the file) ends in
    `.git/worktrees/<name>`: a linked worktree; the project is the folder holding that `.git`;
  - any other `gitdir:` (a submodule's `.git/modules/...`, a separate git dir): its own project, so a submodule
    never joins the project above it;
  - no `.git`: no project (the folder is its own group, as before). A folder that no longer exists is walked
    through.
- Paths are normalized (resolved, no trailing separator, upper-case drive letter on Windows) so the main checkout
  found from its own folder and from a worktree's `gitdir:` give one string.
- `ProjectRoots` (`src/hub/sessionCaches.ts`) caches the result per folder for 60 s.
- `SessionView` and `LiveSession` (so the overview's sessions not connected too) carry `projectRoot` and, in a
  linked worktree, `worktreeRoot`; both are in the poll signature.

## App

- `groupByProject` (`ui/src/groups.ts`) keys the groups by `projectRoot ?? cwd`; the header shows the main
  repository's name, its path on hover.
- `placeLabel` gives the chip next to a conversation's name inside a group: the worktree (`.claude/worktrees/`
  left out; a sibling folder without the project's name in front, so `meetaone-v4-investigacao-recebidas` shows
  `investigacao-recebidas`) and the subfolder (`backend`), joined by `/`; none at the project's root. Its title
  is the full folder.
- The overview panel groups the same way and shows the same chip (phone and desktop), only while grouped. Its
  checkbox now says "Group by project".
- Remembered closed groups: the key of a project is its main checkout's folder, the same key the folder grouping
  used for it, so a project group closed before stays closed. The keys of former worktree groups are left unused.
