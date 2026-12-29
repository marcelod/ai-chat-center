<p align="center"><img src="assets/brand/logo.svg" width="112" alt="AI Chat Center"></p>

<h1 align="center">AI Chat Center</h1>

<p align="center">Follow and reply to your Claude Code sessions from one chat window.<br>
<a href="https://marcelod.github.io/ai-chat-center-site/">Website</a> · <a href="README.pt-BR.md">Português</a> · <a href="CHANGELOG.md">Changelog</a></p>

A Claude Code plugin with a small local web app that works like a chat app. Keep an eye on long tasks, answer when Claude is done, and start or resume sessions without opening a terminal. Everything runs on your computer.

## Features

- **Every connected session in one window:** messages, replies, the actions Claude ran and the agents it talked to.
- **Two conversations side by side:** drag one from the list onto the open conversation, or choose "Open beside" in its ⋮ menu; a narrow window shows one at a time.
- **Messages while Claude works** wait in a queue and are delivered when the turn ends, or right away with "Send now".
- **Session state** (working, idle, waiting for you), an overview panel and optional browser notifications.
- **Background sessions:** start, resume, stop and remove them, run slash commands, switch model, effort and permission mode.
- **Terminal mode:** a background session's real Claude Code screen inside the app (see below).
- **Schedules:** tasks Claude runs on this computer every day, on chosen weekdays or once a month, each run kept as a conversation (see below).
- **Side panel:** the files Claude mentions, the session's folder, its subagents and its terminal screen.
- **Answer multiple-choice questions** from the app (opt-in), attach files and images, use quick replies, dictate a message with the microphone, or talk to a session in a voice call, with the replies read aloud (Chrome).
- **Search, export** (Markdown or PDF), rename, pin, group by project, pick a theme and give each conversation a background (a color, a gradient, an image, or a scene that changes as the context fills up: weather that turns stormy, a city that ends in an alien invasion, a desk that gets messy, an aquarium whose fish show what Claude is doing, an office or a mine). Scenes also add a worker for each working subagent, empty a resource with your 5-hour usage and react to compaction, the model, a question waiting, a cold cache and queued messages; **Settings → Scenes** picks what moves each scene, its stage limits and the reactions (kept in the browser).
- In English and Brazilian Portuguese.

## Requirements

- **Claude Code 2.1.333 or newer** (background sessions use `claude --bg`, `claude agents` and `claude attach`; Claude Code's suggested next message reaches the app through a mod).
- **Node.js 18 or newer on the PATH that Claude Code sees.** Without it, every prompt shows a hook error. On Windows, the native Claude Code installer does not install Node: install it (`winget install OpenJS.NodeJS.LTS`), then reopen every terminal and editor.
- **A browser** (Safari 16.4 or newer, or any current browser). Chrome, Chromium or Edge open the app in its own window; any other browser opens a tab.

## Install

In Claude Code:

```
/plugin marketplace add marcelod/ai-chat-center
/plugin install ai-chat-center@ai-chat-center
```

Then turn on automatic updates: `/plugin` → **Marketplaces** → **ai-chat-center** → enable auto-update. Claude Code then downloads new versions by itself when it starts (`/cc` reminds you while it is off). Type `/cc` in a session.

## Update

With automatic updates on, a new version is downloaded when Claude Code starts. Without them, run `claude plugin marketplace update ai-chat-center` and then `claude plugin update ai-chat-center@ai-chat-center` in a terminal.

Open sessions keep the old version until they reload it: the app shows their plugin version in yellow, with an **Update** button. It updates the plugin and types `/reload-plugins` in the idle background sessions; in a terminal session, type `/reload-plugins` yourself. The hub is replaced on the next message of a connected session. With `window off`, run `/cc` to get a new link for your tab.

The app also tells you when a newer version is available, with an **Update** button.

## Usage

`/cc` connects the session and opens the app. The link to the app appears in the terminal; Claude never repeats it.

| Command | What it does |
| --- | --- |
| `/cc` | Connects (or reconnects) the session and opens the app. |
| `/ai-chat-center:cc off` | Disconnects the session. Messages not yet delivered are discarded. |
| `/ai-chat-center:cc answers on` / `off` | Lets the app answer Claude's multiple-choice questions, confirmations included. Off by default. |
| `/ai-chat-center:cc window on` / `off` | Opens the app in its own window on every `/cc`. On by default. |
| `/ai-chat-center:cc usage on` / `off` | Shows your 5-hour usage in the app (wraps your status line); the context percentage then uses the exact compaction point Claude Code reports, the cold-cache warning its prompt cache state, and the scene backgrounds show their 5-hour resource (the piggy bank, the food jar, the coffee pot…). |
| `/ai-chat-center:cc terminal on` / `off` | Allows terminal mode. On by default. |
| `/ai-chat-center:cc updates on` / `off` | Looks for a new version once a day and shows it in the app. On by default. |

These settings apply to every session. **Settings → Plugin** in the app shows all of them and can also turn `window` and `updates` on and off; `answers`, `terminal` and `usage` give the app more power or change your status line, so only a command typed in the terminal changes them. Type commands with arguments with the full name, `/ai-chat-center:cc`: typed by hand, `/cc off` may answer "Unknown command".

### Background sessions

Sessions started with the app's **+** button, or resumed from the app, run as Claude Code background sessions (`claude --bg`). The app can run slash commands in them, switch their model and effort, and open them in a terminal from the ⋮ menu. A session you opened in a terminal receives only messages: type slash commands in its terminal. As in Claude Code, `/model` and `/effort` from the app also become the default for new sessions (`~/.claude/settings.json`).

The permission mode chip under the message field opens a menu to switch it: Manual, Accept edits, Plan, Automatic or Bypass permissions, each explained in one line. The app presses Shift+Tab in the session for you, so only the modes that session offers can be chosen, and only between turns. Bypass permissions is switched only in terminal mode, and only in a session started with it allowed. A new session can start in any of the other four (**Initial mode**).

New sessions can start in any folder under your home folder; a folder you never opened in Claude Code must be trusted first (run `claude` there once). In a git folder, a new session can run isolated in its own worktree; removing that session also deletes its worktree. A new session can also start from a template: one of your Claude Code agents (`~/.claude/agents`, the folder's `.claude/agents` or an enabled plugin), or a skill (`~/.claude/skills`, the folder's `.claude/skills` or an enabled plugin), which the app types as `/<name>` once the session has connected (not on Windows yet).

### Side questions

Type `/btw` and a question in the message field to ask Claude something about the session without it entering the conversation, even while Claude works (Claude Code's own `/btw`). The answer shows in a card above the field, and the session's side questions stay in a list in the side panel. Background sessions only, on Linux and macOS: in a session you opened in a terminal, type `/btw` there.

### Schedules

The alarm clock next to the overview button opens **Schedules**. A schedule is a task (what Claude should do), a folder, when it runs (every day, chosen weekdays or one day of the month, at a time), the model and effort, and one of two permission modes: **Automatic** (Claude Code approves what is safe by itself and stops on anything risky) or **Ask everything**. "Configure with Claude instead" lets you describe the task in a chat; Claude only fills a draft, and you confirm it as with the form.

- Each run is a new background session that gets the task as its first message. Its conversation shows only under Schedules, with a notification when it ends, fails or waits for you (with the app's notifications on). A run is stopped after its maximum time (30 minutes by default); the last 32 runs are kept (up to 200), and older ones are removed with their sessions.
- The computer's scheduler (a systemd user timer or cron on Linux, launchd on macOS, Task Scheduler on Windows) starts AI Chat Center a couple of minutes before each run; nothing else runs from it. A run missed while the computer was off is asked about when the app opens, unless you ran the schedule by hand after it, and recorded either way.
- Schedules cannot use your home folder (Claude Code does not allow background sessions there), and a folder must be trusted in Claude Code first.

### Terminal mode

A background session's conversation has two icons in its header: chat and terminal (`/ai-chat-center:cc terminal off` removes them). In terminal mode the middle of the app is that session's real Claude Code screen, and every key goes straight to it: approvals, Esc, Tab and every slash command work as in a terminal.

- Background sessions only, on Linux and macOS. At most two terminals stay open; switching conversation closes the previous one.
- For a session you opened in a terminal window, the terminal icon offers to reopen it in the background once you close that window.
- Only the token and the keys show masked (••••); addresses and commands show as they are. The agents view (which lists every session) never reaches the app.

## How it works

`/cc` starts a local server, the **hub**, on 127.0.0.1. It reads the transcripts Claude Code already writes, asks `claude agents` for each session's state and pushes changes to the app. A message you send from the app is signed by the hub and put in the session's inbox under `~/.ai-chat-center`. A small process per session, the **waiter**, checks the signature and hands the message to Claude when the turn ends, as if you had typed it.

The plugin's hooks are in `src/hooks/`, the hub in `src/hub/` and the React app in `ui/`. There is no database and no cloud service. Details for contributors are in [CLAUDE.md](CLAUDE.md).

## Privacy and trust

Everything stays on your computer: the hub listens only on 127.0.0.1 and the plugin reads no credentials. It goes to the network only to look for a new version, once a day: installed from GitHub, the hub downloads the plugin's small `plugin.json` from GitHub (raw.githubusercontent.com), with no credentials and nothing about your sessions; installed from a plugin folder, it runs a `git fetch` of the branch that folder tracks, which uses your git credentials only if the remote asks for them. `/ai-chat-center:cc updates off`, Settings → Plugin or `AI_CHAT_CENTER_NO_UPDATE_CHECK=1` turns it off (the variable also locks it off in Settings). The **Update** button runs `claude plugin marketplace update` and `claude plugin update`, so Claude Code fetches the plugin from GitHub, as `/plugin` does; for a plugin folder, it runs `git fetch` and a fast-forward of its branch, only with no uncommitted changes and no local commits.

- **App messages have the same authority as typing in the terminal**, under the same permission rules, except that they never answer something Claude asked in the terminal (a permission prompt, "should I proceed?"). This relies on the model's behavior: if a future version refuses app messages, type the request in the terminal.
- **The app link carries a token.** It changes every time the hub starts and is removed from the address bar when the app loads. Claude Code saves it in the session transcript, so an exported transcript carries it until the hub restarts.
- **Side questions are stored on this computer**, the 50 newest of each session, in `~/.ai-chat-center/side-questions`, with the app's secrets masked. You can delete one or all of them in the app. Claude Code keeps its own record (in the session's transcript or in `~/.claude/history.jsonl`), which the app does not delete.
- **The skills of each session** (names, times and counts, never their content) are kept in `~/.ai-chat-center/skills`, for the tag that says what a session is for.
- **Messages are signed** with a secret made once per install, and the waiter delivers only valid ones. A per-connection key lets Claude tell real app messages from text that only looks like one.
- **A schedule runs code later, on its own.** Saving one asks for confirmation; schedules are signed with the install secret and kept in `~/.ai-chat-center/schedules`, and one that was changed outside the app never runs. The system scheduler entry only holds the path of a small wake script and the schedule's id. "Configure with Claude" runs Claude Code in print mode with no tools, so it can only write the draft.
- **Dictation and voice calls use the browser's speech recognition.** In Chrome, what you say into the microphone is sent to Google's servers to be turned into text; nothing is recorded unless you tap the microphone or start a call. In a call, replies are read aloud with the voices of the system or the browser (Chrome's own "Google" voices also run on Google's servers).
- **Terminal mode is the keyboard:** in it, the app can approve permissions and run anything the session can. It is on by default; only `/ai-chat-center:cc terminal off` or `on`, typed in a terminal, changes that, never the app.
- **Recommended:** add `"Read(~/.ai-chat-center/**)"` and `"Edit(~/.ai-chat-center/**)"` to `permissions.deny` in `~/.claude/settings.json`.

## Limitations

- Permission prompts are approved in the terminal or in terminal mode, not in chat mode.
- The permission mode of a session in a terminal window is switched there (Shift+Tab).
- A multiple-choice question from a turn you started in the terminal is answered in the terminal.
- App messages wait for the turn to end (unless sent with "Send now"). After a session sits idle for more than 24 hours, they wait for its next turn.
- After `/compact`, Claude may forget the connection: run `/cc` again.
- Slash commands, the session screen and terminal mode don't work on Windows yet, and sessions can't start in a network folder there.
- Schedules on Windows (Task Scheduler) are experimental: not yet tested on a real machine. Runs need the computer on and awake; on Linux the systemd user timer works only while your user session runs (or with lingering on).
- The app is reachable only from this computer. Claude Code only, for now.

## Troubleshooting

- **The app can't reach the hub:** type `/cc` in any session.
- **Every prompt shows a hook error:** Node.js is missing from Claude Code's PATH.
- **Port:** 127.0.0.1:7777, or the next free one up to 7787. `AI_CHAT_CENTER_PORT` changes the first one.
- **State and logs:** `~/.ai-chat-center` and its `logs/` folder (`AI_CHAT_CENTER_HOME` moves it).
- **Stop the hub:** delete `~/.ai-chat-center/hub.json`; it exits within a minute.

## Uninstall

1. If you used `usage on`, run `/ai-chat-center:cc usage off`. Delete your schedules in the app (that removes their system scheduler entries).
2. `/plugin uninstall ai-chat-center@ai-chat-center`, then `/plugin marketplace remove ai-chat-center`.
3. Delete `~/.ai-chat-center` (on Windows: `Remove-Item -Recurse -Force "$HOME\.ai-chat-center"`).
4. On Linux, after `window on`, also delete `~/.local/share/applications/ai-chat-center.desktop`.

## Development

Needs Node.js `^22.22.2 || >=24.15`.

```
npm install
npm test            # hub, hooks and core
npm -w ui test      # web app
npm run build       # bundles the plugin into plugin/dist (committed)
```

To try changes, add the clone as a marketplace (`/plugin marketplace add /path/to/ai-chat-center`), then run `/reload-plugins` after each build.

## Releasing

Bump the version in `package.json`, `ui/package.json`, `plugin/.claude-plugin/plugin.json` and `src/core/version.ts`, add its entry to [CHANGELOG.md](CHANGELOG.md), run `npm run build` and commit `plugin/dist`. Follow [docs/testing/release-checklist.md](docs/testing/release-checklist.md) before you push: pushing a new version to `main` publishes a public `vX.Y.Z` tag and GitHub Release by itself when CI is green. Installed copies update only when the version changes.

## License

MIT. See [LICENSE](LICENSE) and [plugin/THIRD-PARTY-NOTICES.md](plugin/THIRD-PARTY-NOTICES.md). Independent project, not affiliated with or endorsed by Anthropic.
