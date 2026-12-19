# New version notice (2026-12-10)

Backlog "A fazer" → "Avisar quando há versão nova" (seen 2026-12-10 on 0.9.14), which resumes part 4 of idea 29
(left out of 0.9.12). The author published 0.9.15 from one computer and expected the app on another computer
(still on 0.9.14) to notice and offer the update. Nothing in the app looks at the remote, so it did not. The 0.9.12
Update button only shows when a session runs an older plugin than the hub. For a folder install (the author's case,
a directory marketplace pointing at this repository) it does nothing on purpose: `updatePlugin` returns `folder`.

The author decided (2026-12-10) to do both install kinds:

- **GitHub (marketplace) install:** every few hours, compare the installed version with the newest one and show
  "Version X available" with the Update button that already exists.
- **Folder install:** `git fetch` in the plugin's repository and show the notice when the upstream branch has a
  newer version. Update with a fast-forward, from a button, only with a clean tree on a branch that tracks the
  remote. Otherwise the app says why and touches nothing.
- Both reach the network from time to time: explained in the privacy section of both READMEs, with a way to turn
  it off.
- After an update, the existing path stays: sessions reload the plugin, the hub is replaced on the next message,
  and the app shows "Updated to X".

This spec has the investigation (what was checked and how), the design, and the decisions left to the author.
Nothing is implemented yet.

## Findings

Claude Code 2.1.345, git 2.53.0, Node 22.23.3, Linux. **Verified** means a command was run and its output read.
All experiments that could write anything ran in `/tmp` with an isolated `CLAUDE_CONFIG_DIR` and a throwaway bare
repository served over smart HTTP on 127.0.0.1. Nothing was run against the real `~/.claude` except reads, and no
git command was run in the author's main checkout (its refs were read from a worktree of the same repository).

### Marketplace install

1. **No read-only Claude Code command gives the newest available version.** Verified.
   - `claude plugin --help` subcommands: `configure`, `details`, `disable`, `enable`, `eval`, `init`, `install`,
     `list`, `marketplace`, `prune`, `restore-set-aside`, `tag`, `test`, `uninstall`, `update`, `validate`. No
     `outdated` or `check`, and `update` has no dry-run (`--accept-command`, `--json`, `--scope`, `--yes` only).
   - `claude plugin list --json` gives the **installed** version (`[{ id, version, scope, enabled, installPath,
     … }]`). `--available` adds an `available` array; ours was absent from it before and after the remote moved,
     and the run made no request to the marketplace's remote (inferred: it lists only plugins not installed, from
     the local clone).
   - `claude plugin details` has no `--json` and no version information.
2. **Where Claude Code keeps the state.** Verified.
   - `<config dir>/plugins/known_marketplaces.json`: per marketplace `source` (`{ source: "github", repo }`,
     `{ source: "git", url }`, `{ source: "directory", path }`), `installLocation`, `lastUpdated`, `autoUpdate`.
   - `<config dir>/plugins/marketplaces/<name>/`: a **shallow** git clone of the marketplace
     (`git rev-parse --is-shallow-repository` → `true`), with `origin` set to the source.
   - `<config dir>/plugins/installed_plugins.json` (`version: 2`): `plugins["ai-chat-center@ai-chat-center"]` is a
     list of `{ scope, installPath, version, installedAt, lastUpdated, gitCommitSha, entryDeclarations }`. The
     plugin is loaded from `installPath` under `plugins/cache/<marketplace>/<plugin>/<version>/`.
   - For the author's directory marketplace, `installed_plugins.json` still says `0.9.6` (installPath in the cache),
     while the running hub is `<repo>/plugin/dist/hub.mjs` at 0.9.15 (`ps`), so
     **that file is not a reliable version for folder installs**: a directory marketplace is read in place.
3. **`claude plugin marketplace update ai-chat-center` used only to check is heavy and writes Claude Code's state.**
   Verified in the isolated config with the remote at 0.9.14, then moved to 0.9.15:
   - It **re-clones** the marketplace ("Cloning repository … Replacing the existing marketplace clone"): 5 HTTP
     requests, **3.7 MB** downloaded for this repository (the committed `plugin/dist` is most of it).
   - It does **not** change what is installed or loaded: `installed_plugins.json` and `claude plugin list --json`
     still said 0.9.14 and the cache folder was unchanged; only the marketplace clone moved to 0.9.15. This matches
     the 0.9.12 finding ("`marketplace update` alone does not update the installed plugin").
   - Side effects if used as a check: 3.7 MB per check, the marketplace clone and its `lastUpdated` change
     (`/plugin` then shows the update as available), and the plugin would be writing Claude Code's files, which
     `src/core/pluginInstall.ts` promises never to do. Not recommended for the check; it stays the first step of
     the Update button.
4. **Cheaper ways to learn the newest version.** Verified, with costs:
   - **Raw file over HTTPS** (GitHub sources only):
     `GET https://raw.githubusercontent.com/marcelod/ai-chat-center/HEAD/plugin/.claude-plugin/plugin.json` →
     200, **411 bytes**, ~0.4 s, `cache-control: max-age=300`, an `etag` (a later `If-None-Match` can get a 304).
     No auth for a public repository; a private one answers 404. Rate limits: inferred not to matter at this
     cadence (a CDN, not `api.github.com`'s 60 requests/hour); not measured.
   - **`git ls-remote <url> HEAD`**: one round trip, ~1 KB, ~0.8 s. Gives the commit, not the version: commits that
     do not change the version (backlog and docs commits are frequent here) move it too.
   - **Shallow blobless fetch into a private bare repository** (`git fetch --depth=1 --filter=blob:none --no-tags
     <url> <ref>`, then `git show FETCH_HEAD:plugin/.claude-plugin/plugin.json`): 5 requests, **~20 KB** (the trees
     of one commit) plus one lazily fetched blob (~0.3 KB). Measured on the lab server and against the public
     GitHub repository (19.5 KB pack, ~1.4 s, then 0.3 KB for the blob; read 0.9.16). Works with private
     repositories through the credential helpers. A server without partial-clone support would probably send the
     whole shallow commit instead (~3.7 MB here; untested); GitHub and GitLab support it.
   - **Proxies:** Node's `fetch` **ignores** `HTTPS_PROXY` (with `HTTPS_PROXY` pointing to a closed port it still
     got 200); it honours it only with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21, printed an "experimental" warning).
     git **honours** it (failed through the closed proxy). The plugin supports Node 18+, so on a network that only
     allows a proxy, the raw URL check would always fail; git checks would work.
   - The version lives only in `plugin/.claude-plugin/plugin.json` (the marketplace entry in
     `.claude-plugin/marketplace.json` has `source: "./plugin"` and no `version`). The plugin path can be read
     from the local marketplace clone's `marketplace.json` or from `entryDeclarations.relativeSource` (`./plugin`).

### Folder install

5. **Finding the repository and its upstream.** Verified on clones in `/tmp` and on the shared refs of this repo.
   - The plugin folder is the directory marketplace's `source.path` (`known_marketplaces.json`) plus the
     marketplace entry's `source` (`./plugin`). It is also the hub's own location: the hub runs
     `<repo>/plugin/dist/hub.mjs`.
   - `git -C <plugin folder> rev-parse --show-toplevel` → the repository (for the author: the main checkout, not a
     worktree, since the marketplace path is the main checkout).
   - `git symbolic-ref -q --short HEAD` → branch (fails on a detached HEAD);
     `git rev-parse --abbrev-ref --symbolic-full-name @{u}` → `origin/main`; `branch.<b>.remote` and
     `branch.<b>.merge` give the remote name and the remote ref.
   - `git --no-optional-locks status --porcelain=v2 --branch` gives `branch.oid`, `branch.head`,
     `branch.upstream`, `branch.ab +A -B` and the changed entries in one call, without taking the index lock
     (important: other sessions run git in this repository at the same time).
   - `git remote get-url <remote>` applies `url.<x>.insteadOf` (verified).
6. **Reading the remote version after a fetch:** `git show <remote>/<branch>:plugin/.claude-plugin/plugin.json`.
   Verified (0.9.15 on the lab remote).
7. **The author's checkout today, a real example.** Local `main` is `b352f3d` (0.9.15, one unpushed backlog
   commit); `origin/main` is `955ed29` (0.9.16); `git rev-list --left-right --count main...origin/main` → `1 5`. So
   the check must say "0.9.16 available", and the Update button must refuse with "your branch has commits that are
   not on the remote". (This also made `git merge --ff-only main` fail in this spec's own worktree.)
8. **Fetching without ever asking or hanging.** Verified with this test variant (it differs from the proposed
   runner below: it also unset `DISPLAY`, always set `GIT_SSH_COMMAND` with `StrictHostKeyChecking=yes`, and set
   `GIT_HTTP_LOW_SPEED_LIMIT`/`_TIME`; the runner's `SSH_ASKPASS_REQUIRE=never`, its conditional SSH command and
   Windows are untested):

   ```
   env -u SSH_ASKPASS -u DISPLAY GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/false GCM_INTERACTIVE=never \
       GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes' LC_ALL=C \
     git -C <repo> -c core.hooksPath=<empty dir> -c fetch.recurseSubmodules=false -c gc.auto=0 -c maintenance.auto=false \
       fetch --no-tags --no-write-fetch-head --quiet <remote>   (stdin: /dev/null, 30 s timeout, then kill)
   ```

   | Case | Result |
   | --- | --- |
   | Reachable remote | exit 0, `<remote>/main` updated |
   | Connection refused | exit 128 at once ("Could not connect to server") |
   | Unroutable address (10.255.255.1) | still waiting after 30 s: killed by the timeout (exit 124). Needs the timeout. |
   | Unknown host | exit 128 at once ("Could not resolve host") |
   | HTTPS needing a password, no credential helper | exit 128 in 0.7 s: "could not read Username … terminal prompts disabled" |
   | Same, with the author's `gh auth git-credential` helper | the helper answered silently; GitHub said "repository not found" (exit 128) |
   | SSH with `BatchMode=yes` | exit 128 at once, no prompt |

   No `git-remote-http` process was left after the killed case here, but a Node `spawn` timeout kills only `git`:
   the implementation must start git in its own process group (`detached: true`) and kill the group (`taskkill /T`
   on Windows), so `ssh` or `git-remote-https` children cannot outlive it.
9. **Cost of the folder fetch** (estimated with `git pack-objects`, not a live fetch). Nothing new: one ref
   advertisement (~1–2 KB). One release step (0.9.14 → 0.9.15,
   21 commits, 186 objects): ~0.5 MB thin pack (~0.9 MB full), mostly `plugin/dist`.
10. **When a fast-forward is safe.** Verified on a clone at 0.9.14 tracking a remote at 0.9.15:
    - Clean tree, behind only: `git merge --ff-only @{u}` moved to 0.9.15.
    - An untracked file the update does not touch: merged fine, file kept.
    - An untracked file the update **adds**: git refused ("untracked working tree files would be overwritten"),
      exit 1, nothing changed, the file kept its content.
    - A modified tracked file the update changes: refused ("Your local changes … would be overwritten"), exit 1,
      nothing changed.
    - A local commit (diverged): refused ("Not possible to fast-forward"), exit 128.
    - `git -c pull.rebase=true pull --ff-only` still fast-forwarded (no rebase), but `pull` fetches again, so the
      version merged may differ from the version shown. `git merge --ff-only <sha checked>` does not.
    - The repository has no hooks today (`.git/hooks` holds only samples, no `core.hooksPath`), but a hub acting
      unattended should not run any (a `post-merge` hook could prompt or hang).
11. **What happens after a folder fast-forward.** Inferred from the code, not tested live.
    - Claude Code reads a directory marketplace in place, so every hook run after the merge executes the **new**
      `plugin/dist/*.mjs`. The prompt hook then sees `hub.json` older than its `VERSION` and replaces the hub
      (`src/hooks/hubUpgrade.ts`), which sends `bye` to open pages; the app reopens on the new hub and shows
      "Updated to X" (`ui/src/whatsNew.ts`). This is what happens today when the author merges into `main`.
    - Long-running waiters keep their old code until they restart; `/reload-plugins` reloads `hooks.json` and the
      commands. The 0.9.12 `reloadSessions` (typing `/reload-plugins` into idle background sessions) applies as is.
    - Between the merge and the hub swap, the running hub serves `plugin/dist/ui` from disk with new hashed file
      names; an open page that has not yet loaded the lazy `TerminalView-*.js` chunk would get a 404 for it. Short
      window; the swap is triggered by the next message. The folder Update can shorten it by asking for the swap
      itself (see "Folder Update").

## Design

### Which install the hub checks

One install: **the one the hub runs from.** The hub knows its own file (`import.meta.url` → `<plugin root>/dist/hub.mjs`).

- If the plugin root is under `<config dir>/plugins/cache/<marketplace>/<plugin>/<version>/`, it is a marketplace
  install in that config dir. The source comes from that config dir's `known_marketplaces.json`.
- Otherwise it is a folder install. It is confirmed by a `directory` (or `file`) source in the default config dir's
  `known_marketplaces.json` whose path contains the plugin root. Without one (a copy run by hand, tests), nothing
  is checked.

Sessions in another config dir (`CLAUDE_CONFIG_DIR`) with another install are not checked; the 0.9.12 per-session
button still serves them. The "current version" is the newest of the hub's `VERSION` and the version on disk
(marketplace: `installed_plugins.json` for that config dir; folder: the working tree's
`plugin/.claude-plugin/plugin.json`). An update already on disk but not yet loaded is the existing yellow-version
and hub-swap path, not a "new version" notice.

### Learning the newest version

Recommended: **git for both kinds** (one runner, one no-prompt environment, works behind a proxy, private
repositories and any git host).

- **Marketplace (`github` or `git` source):** URL `https://github.com/<repo>.git` or `source.url`, ref
  `source.ref` or `HEAD`.
  1. `git ls-remote <url> <ref>` (~1 KB). If the commit equals the last checked commit (cache file below), the
     answer is the cached version.
  2. Otherwise a shallow blobless fetch into the hub's own bare repository
     `~/.ai-chat-center/update-probe.git` (created with `git init --bare` on first use) and
     `git show FETCH_HEAD:<plugin path>/.claude-plugin/plugin.json` (~20 KB). The plugin path comes from the
     local marketplace clone's `marketplace.json` (read only), default `plugin`.
  - Nothing is written under `~/.claude`.
- **Folder:** `git fetch --no-tags --no-write-fetch-head <remote> <branch>` in the repository (the backlog's
  choice; only the tracked branch, so other remote branches such as dependabot's are not fetched), then
  `git show <remote>/<branch>:<plugin path>/.claude-plugin/plugin.json`. It moves `<remote>/*` for every worktree,
  as an editor's background fetch does; it never touches the branch, the index or the working tree.
- A version is accepted only if it matches `^\d+\.\d+\.\d+$` and is compared with `compareVersions`
  (`src/shared/version.ts`).

Alternatives:

- **Marketplace via the raw URL** (`raw.githubusercontent.com`, 411 bytes, no git needed): lighter, but GitHub and
  public repositories only, and Node's `fetch` ignores proxy settings (a work network with a proxy would never see a
  notice). Could be the first try with the git probe as fallback, at the cost of two code paths.
- **Folder check in the private probe** (`git remote get-url` of the upstream remote, then the same probe as the
  marketplace): never moves the author's `origin/*` refs and never takes a ref lock in his repository, but loses
  repository-local settings (a local `credential.helper` or `core.sshCommand`) and duplicates objects. The real
  fetch happens anyway on Update.
- **`claude plugin marketplace update` as the check:** rejected (finding 3).

### No-prompt git runner

`src/hub/updateCheck/git.ts`: `runGit(args, { cwd, timeoutMs })` → `{ code, stdout, stderr } | { error: 'timeout' |
'missing' }`.

- `spawn('git', args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'], detached: true })`, kill of the process
  group on timeout (30 s for checks, 120 s for the Update fetch; `taskkill /T /F` on Windows). Output capped
  (64 KB).
- Environment: the hub's own without `SSH_ASKPASS` (with a `DISPLAY`, it could open a password window), plus `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS` set to a command that fails (`/bin/false`; on Windows an
  `exit 1` script in `~/.ai-chat-center`), `SSH_ASKPASS_REQUIRE=never`, `GCM_INTERACTIVE=never`, `LC_ALL=C` (stable
  messages for the reason codes), and `GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15'` **only when**
  neither `GIT_SSH_COMMAND` nor `GIT_SSH` is set and `core.sshCommand` is empty (otherwise the person's own SSH
  command stays; with no terminal and no askpass, ssh still cannot prompt).
- Always `-c core.hooksPath=<empty dir under ~/.ai-chat-center> -c gc.auto=0 -c maintenance.auto=false
  -c fetch.recurseSubmodules=false`.
- Credential helpers stay (a private repository needs them; the non-interactive ones, like `gh auth
  git-credential`, answer silently). For a public repository git only asks for credentials after a 401, so none are
  sent (inferred from the HTTP protocol). See decision 5.
- Arguments are fixed strings plus values the hub read from git itself and validated: remote names and branches
  `^[A-Za-z0-9._/-]+$` without `..`, commits `^[0-9a-f]{40,64}$`, every ref after `--end-of-options`.
- git missing (`ENOENT`): no check, one log line per hub start.

### When and how often

- First check 1 minute after the hub starts **if the last check is older than the interval**, then every
  **6 hours** while the hub runs. The hub exits after 2 idle hours and is replaced on every version change, so
  "at start" alone would check far too often: the last result is kept in `~/.ai-chat-center/update-check.json`:
  `{ checkedAt, kind, current, latest?, commit?, failures? }`.
- One check at a time (single flight, as the hub's other timers). A check that fails keeps the previous answer
  and is retried at the next tick; after 3 failures in a row the interval doubles, up to 24 h; a success resets it.
- The setting off (below): the tick only reads the config and does nothing else (no request, the cache file is
  not touched); turning it on again checks at the next tick if the last check is old enough.

### Errors

No network, timeout, a remote that wants a password, a repository not found, a malformed `plugin.json`, git missing:
**no notice**, one line in the hub log (`~/.ai-chat-center/logs/`, through the hub's log wrapper, which already
masks the token and the secrets; the home folder becomes `~`, and any `user:password@` in a URL is removed). Never
stderr, never the app. The check never changes what the app shows from a previous success except to remove the
notice when the current version catches up.

### The notice in the app

- `SessionsResponse` gets `newVersion?: { version: string; kind: 'marketplace' | 'folder' }`, set only when
  `latest` is newer than the current version. It rides the existing list request and the `sessions` change on the
  event stream (the hub sends one when a check changes the answer), so the app needs no new polling.
- **List footer**, in the slot of the "Updated to X" card (`WhatsNewCard`, above the overview and usage row):
  "Version 0.9.16 available · **Update**", with × to hide it. Hiding stores that version in the browser
  (`acc.dismissedUpdate`); a newer version shows again. When both cards apply, "Updated to X" wins (it is about
  what just happened).
- **⚙ menu**, next to "AI Chat Center 0.9.15": "0.9.16 available" with the same Update action, never hidden.
- The Update result appears in the same small panel as the 0.9.12 button (the `updateLines` text, extracted into a
  shared component), plus the folder reasons below. On success the hub swap brings "Updated to X" as today.
- Collapsed list: nothing (the ⚙ still has it). Phone layout: the footer card as for "Updated to X".
- Check both themes, a conversation with a background, and the phone layout.

### Update from the notice

`POST /api/plugin-update` (new, hub-wide, no body). Behind the same Host/Origin and token checks as every API route
(it is registered after the token check in `server.ts`). It shares the `updating` flag with the per-session route,
so one update runs at a time (409 `update-running`).

- **Marketplace:** the existing `updatePlugin(configDir of the hub's install)`, then `reloadSessions` as the
  per-session route does. Answer: the existing `PluginUpdateResponse`.
- **Folder:** `updateFolder()` in `src/hub/updateCheck/folder.ts`, then `reloadSessions`. Answer:
  `PluginUpdateResponse` with a new outcome `{ outcome: 'blocked'; reason: FolderBlock }`.
- The per-session route keeps working. For a folder install it now runs the same `updateFolder()` on the
  directory marketplace of that session's config dir (the same folder as the hub's in the author's setup) instead
  of returning `folder` (decision 6).

#### Folder Update

Each step stops with a reason code; nothing is changed before the last step.

1. Repository, branch and upstream as in finding 5. Detached HEAD → `detached`; no upstream → `no-upstream`.
2. Operation in progress (`MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `rebase-merge/`, `rebase-apply/`,
   `BISECT_LOG` under `git rev-parse --git-dir`) → `in-progress`.
3. Tracked changes, staged or not (`git --no-optional-locks status --porcelain=v2 --untracked-files=no`) → `dirty`.
   Untracked files are allowed: git refuses on its own when the update would overwrite one (finding 10).
4. `git fetch` (as the check, 120 s). Failure → `fetch-failed` (the log has git's message).
5. `git rev-list --left-right --count HEAD...<remote>/<branch>`: ahead > 0 → `diverged`; behind = 0 →
   `up-to-date`. The remote version must still be newer than the working tree's (`git show`); otherwise
   `up-to-date` (only commits without a version change: do not move the author's checkout for them).
6. `git merge --ff-only --quiet <commit read in step 5>`. A refusal (untracked file in the way, a change that
   appeared meanwhile, `index.lock` held by another git) → `refused`, nothing changed (git aborts the merge
   atomically).
7. Success → `{ outcome: 'updated', from, to }`. The hub then asks for its own replacement by starting the
   existing upgrade helper from the new files (`node <plugin root>/dist/hook.mjs hub-upgrade`, the one the prompt
   hook starts), so the new hub is up without waiting for a message (decision 10; to be confirmed in
   implementation that the helper can be started this way).

App texts (EN; pt-BR alongside in the locales), with no path, URL or git output:

| Reason | Text |
| --- | --- |
| `detached` | The plugin folder is not on a branch. Update it in a terminal. |
| `no-upstream` | The plugin folder's branch does not track a remote branch. Update it in a terminal. |
| `in-progress` | A merge, rebase or other git operation is in progress in the plugin folder. Finish it first. |
| `dirty` | The plugin folder has uncommitted changes. Commit or discard them, then try again. |
| `diverged` | Your branch has commits that are not on the remote. Update it in a terminal. |
| `fetch-failed` | Couldn't reach the plugin's remote repository. |
| `refused` | git refused the update (a local file is in the way, or git is busy). Nothing was changed. |

### Turning it off

- New `/cc` argument, like the other settings: `/ai-chat-center:cc updates on` / `off`, config key `checkUpdates`
  (on unless a saved `false`). The prompt hook answers as for the others; the hub reads the config at each tick,
  so off takes effect at the next one and nothing is fetched.
- Environment variable `AI_CHAT_CENTER_NO_UPDATE_CHECK=1` also turns it off (for a company image or a machine
  without network), whatever the config says.
- The Update button and the per-session button keep working with the check off (they act only on a click).

### READMEs (drafts)

Privacy, first paragraph, replacing "the plugin reads no credentials and sends nothing over the network" (EN):

> Everything stays on your computer: the hub listens only on 127.0.0.1 and the plugin reads no credentials. It goes
> to the network only to look for a new version: every 6 hours the hub asks the plugin's git repository (GitHub,
> or the remote your plugin folder tracks) for its newest version with `git`, which sends nothing about your
> sessions; like any `git fetch`, it uses your git credentials only if the repository asks for them (a private
> repository or an SSH remote). `/ai-chat-center:cc updates off` turns it off. The **Update** button runs
> `claude plugin marketplace update` and `claude plugin update`, so Claude Code fetches the plugin from GitHub, as
> `/plugin` does; for a plugin folder, it runs `git fetch` and a fast-forward of its branch.

pt-BR:

> Tudo fica no seu computador: o hub só escuta em 127.0.0.1 e o plugin não lê credenciais. Ele só usa a rede para
> procurar versão nova: a cada 6 horas o hub pergunta ao repositório git do plugin (o GitHub, ou o remoto que a
> sua pasta do plugin segue) qual é a versão mais nova, com o `git`, que não envia nada sobre as suas sessões;
> como qualquer `git fetch`, ele só usa as suas credenciais do git se o repositório pedir (um repositório privado
> ou um remoto SSH). `/ai-chat-center:cc updates off` desliga. O botão **Atualizar** roda
> `claude plugin marketplace update` e `claude plugin update`, então o Claude Code busca o plugin no GitHub, como
> o `/plugin` faz; numa pasta do plugin, ele roda `git fetch` e avança o branch dela (fast-forward).

Also in both: a row `/ai-chat-center:cc updates on` / `off` ("Looks for a new version every 6 hours and shows it in
the app. On by default.") in the commands table, and in "Update" one sentence: "The app also tells you when a newer
version is available, with an Update button."

### Security

- The new route is a POST behind the Host/Origin and token checks, takes no input, and decides what to update from
  the hub's own install only.
- git runs without a shell, with fixed arguments and validated values (above). No `-y` for Claude Code, as in
  0.9.12.
- What reaches the app: the version strings (validated), the kind, and fixed reason texts. Never a path, a URL (it
  may carry `user:token@`), git's or claude's output for the folder case. The marketplace failure keeps the 0.9.12
  behaviour (start of claude's message, secrets masked, home as `~`).
- Logs pass through the hub's redaction; URLs have their user info removed before logging.
- The probe repository lives in `~/.ai-chat-center` (owner-only like the rest of the state folder).

### Code layout

- `src/hub/updateCheck/git.ts`: the runner.
- `src/hub/updateCheck/marketplace.ts`: `checkMarketplace(install, deps)` → `{ latest, commit } | { error }`.
- `src/hub/updateCheck/folder.ts`: `checkFolder(root, deps)` and `updateFolder(root, deps)`.
- `src/hub/updateCheck/index.ts`: which install (`hubInstall()`), the scheduler, the cache file, `current()`.
- `src/hub/routes/background.ts`: `POST /api/plugin-update`, folder path in the per-session route.
- `src/shared/types.ts`: `newVersion` in `SessionsResponse`, `blocked` outcome and `FolderBlock`.
- `src/core/config.ts`, `src/core/ccCommand.ts`, the prompt hook: `updates on|off`.
- UI: `NewVersionCard` (list footer), ⚙ line, shared update result panel; locales EN and pt-BR.

## Implementation plan (parallel)

The interfaces above are the contract, so three worktrees can run at once:

1. **Marketplace check** (`git.ts` + `marketplace.ts` + tests). Owns the runner.
2. **Folder check and update** (`folder.ts` + tests), using the runner's interface (a stub until 1 lands, or 2 takes
   the runner and 1 waits for it: the runner is small).
3. **State, route, setting and UI** (`index.ts` scheduler and cache, `SessionsResponse.newVersion`, the route, `/cc
   updates`, the card, the ⚙ line, locales, READMEs, CHANGELOG) with the check functions injected.

Then one integration pass, `npm run build`, version bump and the release checklist.

## Test plan

Hub (Vitest; git and claude outputs, the file system and the clock injected, as `new ClaudeCodeProvider(lookup,
{ now, isAlive })` does):

- Marketplace: newer version → `newVersion`; same version; older remote; same commit as the cache → no fetch;
  `ls-remote` failure, timeout, "terminal prompts disabled", repository not found → no notice and one log line;
  malformed or missing `plugin.json`; `ref` honoured; installed version on disk newer than the hub → no notice.
- Folder: newer upstream; same version with new commits → no notice; no upstream; detached; fetch asking for a
  password; fetch timeout (the process group is killed).
- Folder Update: each reason (`detached`, `no-upstream`, `in-progress`, `dirty`, `diverged`, `fetch-failed`,
  `refused`, `up-to-date`) and success, checking that no command after the stopping step ran; the merge uses the
  commit read in step 5.
- A small suite with real git on temporary repositories (a bare remote and a clone, file URLs; no network): fetch,
  untracked file in the way, dirty tree, diverged, success. It skips when git is missing.
- Scheduler: no check before the interval since `checkedAt`; one in flight; backoff after failures; off by config
  and by environment variable; the `sessions` change is sent only when the answer changes.
- Route: token and Origin required; 409 while an update runs (shared with the per-session route); no path or URL
  in any answer (a test with a home folder and a `user:token@` URL in git's output).
- `/cc updates on|off` parsing and config default.

UI (`*.test.tsx` inside `<LangProvider lang="en">`): the card with `newVersion`, hidden after ×, back for a newer
version, "Updated to X" wins; ⚙ line; Update running, each result and reason text; no card without `newVersion`.
Live check by the author in light and dark themes, with a conversation background, and on the phone layout.

Live tests for "A testar no uso": the work computer on 0.9.14/0.9.15 sees the notice within a minute of a hub
start when the last check is more than 6 hours old (delete `update-check.json` to force it); a folder install
behind `origin/main` updates and the hub swaps; the author's own diverged checkout shows the
notice and the `diverged` text; `updates off` stops the requests (no new lines in the hub log).

## Decisions for the author

1. **How to read the newest version (marketplace).** Recommended: git (`ls-remote`, then a ~20 KB blobless fetch
   into a private repository only when the commit changed): works behind a proxy, with private forks and any git
   host. Alternative: the raw GitHub URL (411 bytes, no git), GitHub public only, fails behind a proxy.
2. **Folder check: real `git fetch` in the repository or the private probe.** Recommended: the real fetch, as
   decided in the backlog (uses the repository's own settings; moving `origin/*` is what an editor does).
   Alternative: the probe, which never touches the repository until Update.
3. **Interval.** Recommended: 6 hours, first check 1 minute after the hub starts when the last one is older, kept
   on disk across hub restarts, backoff after failures.
4. **Where the notice shows.** Recommended: a card in the list footer (where "Updated to X" shows), hideable per
   version, plus a line in the ⚙ menu that is always there.
5. **Credential helpers.** Recommended: keep them (needed for a private repository; only non-interactive ones can
   answer). Alternative: `-c credential.helper=` for the check, so it is anonymous and works only with public
   repositories. Say which in the README.
6. **The 0.9.12 per-session button on a folder install.** Recommended: run the same folder update instead of
   answering "installed from a folder".
7. **Untracked files in the plugin folder.** Recommended: allowed (git refuses on its own if the update would
   overwrite one, verified). Alternative: any untracked file blocks, which would block the author's checkout most
   of the time.
8. **Commits without a version change.** Recommended: no notice and no fast-forward for them (the author's `main`
   moves often with backlog commits). Alternative: offer the fast-forward whenever the branch is behind.
9. **How to turn it off.** Recommended: `/ai-chat-center:cc updates off` (like the other settings, typed in a
   terminal) plus `AI_CHAT_CENTER_NO_UPDATE_CHECK=1`. Alternative: a switch in the ⚙ menu too.
10. **Hub swap right after a folder update.** Recommended: the hub asks for its own replacement at once (shorter
    window with a new `plugin/dist` under an old hub). Alternative: wait for the next message, as today.

## Author's decisions (2026-12-11)

These override the recommendations above where they differ.

1. **Marketplace: read the raw `plugin.json` from GitHub** (one small HTTPS GET), not git. Lighter and faster; the repository is public, so GitHub-public-only is accepted. Behind a proxy the check simply fails quietly (log line only).
2. Folder: as recommended (real `git fetch` of the tracked branch in the plugin's repository, no prompts, time limit).
3. **Interval: every 24 hours** (and on hub start when the last result is older than that), result saved on disk, one check at a time, longer interval after repeated failures. May be shortened later.
4. Notice: as recommended (footer card, dismissable per version, plus a line in ⚙).
5. Credentials: as recommended; the repository is public, so in practice no credentials are needed.
6–8, 10: as recommended.
9. **Turning it off: `/ai-chat-center:cc updates off` (and the environment variable) for now.** A switch in the app's settings comes later, when the settings screen is reworked.
