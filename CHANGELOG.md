# Changelog

## 0.11.21

- Closing "Favorites and hidden", or the new session dialog with that list open, no longer leaves the whole app blank in Chrome

## 0.11.20

- "Start template", in the new session dialog, also lists the skills, commands and agents of the plugins enabled for the folder, with the plugin's name next to each (on Windows, only the agents)
- "Favorites and hidden…", under that list, puts the ones you mark with a star at the top and takes out the ones you do not want to see. The hidden ones stay there, first in line, to show again

## 0.11.19

- Conversations that Resume had already continued in a copy before 0.11.18 now get their tag too, with the skill you first called in the original
- A conversation whose beginning the app does not know no longer shows a later skill as the first one: it has no skill tag, and its list of skills still shows

## 0.11.18

- A small tag shows what each connected session is for: the agent it was started with, or the first skill you called in the conversation. It is in the session list, the conversation header and the overview
- In the conversation header, "+N" next to the tag opens the list of the conversation's skills: when each was first used, how many times, and whether you or Claude called it
- The tag stays after `/compact` and in the copy made by Resume; `/clear` starts over

## 0.11.17

- Side questions: type `/btw` and a question in the message field to ask Claude something that stays out of the conversation, even while it works. The answer shows in a card above the field, where you can copy it or take it to the conversation
- The side questions of a session stay in a list in the side panel (the bubble with a question mark in the header, or `/btw` alone), where you can read, copy and delete them
- Side questions work in background sessions on Linux and macOS; in a terminal session, type `/btw` in its terminal

## 0.11.16

- A mistyped command (`/effor`) no longer shows as finished: the app says the command does not exist and, when Claude Code suggests one, which command you may have meant

## 0.11.15

- The context percentage is right on Opus 5.6, Sonnet 5.6 and the other models with a 1M context, also with the usage display (`/cc usage on`) off: it used to show double until the conversation passed 200k tokens
- The effort next to the model follows what Claude really used in its last reply, so a change made with Shift+↑/↓ in the terminal shows after the next reply

## 0.11.14

- Voice call: tap the sound-wave button next to the microphone to talk to a session out loud. Speak, and a short pause sends what you said; Claude's reply is read aloud (without code blocks and tables, which stay on screen) and the app listens again. Interrupt the reading with a tap, mute the microphone, or end the call with End or Esc. Questions are read with their options and you answer by saying the number or the name. Works in Chrome

## 0.11.13

- Dictate a message: tap the microphone next to Send and speak; the words appear in the box as you talk. Send (or Enter) sends it right away, or tap the microphone again to stop and edit first. Works in Chrome, which sends the audio to Google to turn it into text

## 0.11.12

- Scene backgrounds were reviewed: the drawings are redone and the signals are easier to read
- Weather: the thermometer is gone; the balloon fills with colour as your 5-hour usage rises (green, then yellow, red near the limit) and says when the window starts again at the limit; the sun shows more when it is cloudy
- City: the agents' drones are quadcopters with spinning rotors and a parcel
- Desk: the computer shows the model (a small laptop for Haiku, a laptop and monitor for Sonnet, two large monitors for Opus), each working agent adds a mug next to Claude's, and the piggy bank is redrawn
- Aquarium: the big fish's species shows the model (shark for Opus, ray for Sonnet, clownfish for Haiku, orca for Fable), orange fish are only the agents, the food jar is redrawn and the Loch Ness monster is bigger
- Office: the model shows on the wall board with its own chart, every monitor is the same size, the coffee machine stands on a counter and the window is bigger
- Mine: the pickaxe, the sledgehammer and the jackhammer no longer look alike
- A cold cache no longer shows the same cobweb everywhere: snow falls in the weather and the city, the desk window fogs up, the aquarium glass frosts, and snow covers the office window and the top of the mine
- The Fable model is recognised by the scenes

## 0.11.11

- The app's build and test tools were updated; nothing changes in how it works

## 0.11.10

- Resuming a conversation whose worktree was deleted now resumes it in the project's main folder, instead of failing with "claude not found on the PATH"
- When a conversation's folder and its project's folder are both gone, Resume says so and shows the folder
- The app always runs the same Claude Code, found by its full path, and never a program named claude in a project folder; if it can't find it, every action says so
- Starting a session, opening a terminal and configuring a schedule with Claude say when the folder is gone or Claude Code can't be found

## 0.11.9

- Resume of a long conversation with a cold cache no longer asks first: the cost shows as a line next to Resume
- To be asked again, turn on "Ask before resuming with a cold cache" in Settings → Sessions

## 0.11.8

- On Linux, a pairing code seen by another account on the same computer no longer opens the app

## 0.11.7

- Open a second conversation side by side: drag it from the list onto the open one, or choose "Open beside" in its ⋮ menu; the last one you clicked is the active one
- Drag the divider to resize the two conversations; the app reopens with the same pair and width, and a narrow window shows one at a time with a switch between them

## 0.11.6

- The usage bars show a small mark for how much of the window has passed ("Now: 1 h 48 min of 5 h", "Now: day 3 of 7"), and a bar turns amber when your usage runs ahead of it

## 0.11.5

- Running a schedule by hand also answers its missed run: the "did not run" question and the orange notice go away, and the history shows "Covered by the manual run at HH:MM"
- A missed run is not asked about when a run started by hand is still going, or already ran after the missed time
- Run now on a schedule with a missed run says it also resolves that run
- A missed run already answered in another tab leaves the question without an error

## 0.11.4

- Settings has a new Plugin section with the `/ai-chat-center:cc` options: opening the app in its own window and looking for a new version can be turned on and off there
- Answering questions from the app, terminal mode and the 5-hour usage show whether they are on, what they do and the command to type in a session to change them, with a copy button
- The 5-hour usage hint moved from About to the usage row of the Plugin section

## 0.11.3

- When Claude Code refuses a background session in your home folder ("trusted one session at a time"), the app now explains it in your language and suggests a subfolder or a terminal there, instead of asking you to trust the folder
- When Claude Code refuses to resume a session for that reason, the ended panel shows the `claude --resume` command to copy and run in a terminal in your home folder, instead of Claude Code's message
- Windows: a newly queued message and other changes show in the app right away, instead of up to 10 seconds later

## 0.11.2

- The permission mode chip opens a menu to switch the mode of a background session: Manual, Accept edits, Plan, Automatic or Bypass permissions, each with one line on what it does; the app waits until the session shows the new mode, and says so if it could not switch
- In terminal mode the permission mode chip sits in the conversation header; Bypass permissions can be chosen there, after a confirmation, in a session started with it allowed
- The mode chip uses Claude Desktop's names (Manual, Accept edits, Plan, Automatic, Bypass permissions)
- New sessions can start in a chosen permission mode (Initial mode in the + dialog)

## 0.11.1

- Scrolling a subagent's long list of actions in the side panel no longer pushes the whole app up and leaves the window empty below it
- A subagent's actions fit the side panel: long commands are cut with "…" (the whole command shows on hover) instead of making the panel scroll sideways

## 0.11.0

- The conversation header keeps its buttons in place: search and the Chat/Terminal switch no longer move when you change mode, so a click after switching lands where you expect; in terminal mode search is only dimmed
- The Chat/Terminal switch shows its names, the session state sits next to the conversation name, and the "terminal open" badge is gone
- The 5-hour usage at the bottom of the list no longer wraps onto two lines: name and percentage, the bar, then when it resets
- In the conversation list, working subagents show as a count on the avatar, and unread messages are the only badge on the right; the time is highlighted when there is something new
- Under the message field: a short keyboard hint (the full one on hover), one look for the context, model and permission mode chips, quick replies with an icon, and the plugin version only when it differs from the app's
- All dialogs share one look: title with a close button, and the buttons at the bottom
- Settings open as a page in place of the conversation, with Appearance, Scenes, Conversations, Notifications, Sessions and About
- Schedules say "1 active" and "1 paused" in Portuguese, and the schedule form names the models as the cards do

## 0.10.2

- Files in the side panel list the folder the session is in now, the same one shown at the top, not the folder where `/cc` was first run
- When a session's folder was deleted (a removed worktree), Files says which folder it was instead of "Folder not found"
- Files says so when the session no longer exists
- AI Chat Center now declares that it needs Claude Code 2.1.333 or newer: Claude Code 2.1.323 and later won't install, update or load it on an older version, instead of letting parts of it fail
- The Update button now says when the new version needs a newer Claude Code, instead of reporting it as updated
- A failed action can be opened to see the last lines of its output, so you can tell a real error from a stumble; this works for agents' actions too
- Action outputs shown in the app now have the app's token and keys masked

## 0.10.1

- Configure with Claude no longer blanks the app when you send a message, choose Fill it in myself or Open in the form
- The schedule form no longer says a trusted folder is not trusted
- The schedule name suggests a generic example
- A second AI Chat Center (another home folder, as in a test) no longer removes the computer's scheduler entries of the first one

## 0.10.0

- Schedules: a new alarm clock button next to the overview opens a page where you set tasks for Claude to run on this computer every day, on chosen weekdays or once a month, in a folder, with a model, an effort and either Automatic or Ask everything permissions
- Each run starts a background session with the task as its first message; its conversation shows only under Schedules, in the schedule's run history, with Run now, Pause, Edit, Duplicate and Delete
- The computer's scheduler (systemd or cron on Linux, launchd on macOS, Task Scheduler on Windows, experimental) opens AI Chat Center a couple of minutes before each run, so a schedule runs even with the app closed
- A run missed while the computer was off is asked about when the app opens (run it or skip it), and is recorded either way
- Runs stop after a maximum time, keep the last 32 runs by default (up to 200), and can show a system notification when they end, fail or wait for you
- "Configure with Claude instead" lets you describe a task in a chat: Claude asks what is missing and fills the form, and nothing is activated until you confirm it
- Saving a schedule asks for confirmation, and a schedule changed outside the app never runs; the home folder is refused, since Claude Code does not allow background sessions there

## 0.9.17

- The app tells you when a new version of AI Chat Center is available (it looks once a day): a card at the bottom of the session list, which you can hide until the next version, and a line in the ⚙ menu, both with an Update button
- Update works for installs from GitHub and from a plugin folder (a git clone): there it fast-forwards the folder's branch and restarts the hub on the new version, or says why it can't (uncommitted changes, local commits, no network…)
- The Update button next to an older plugin version in a conversation now also works when AI Chat Center runs from a plugin folder
- `/ai-chat-center:cc updates off` turns the new version check off and `updates on` turns it back on; the `AI_CHAT_CENTER_NO_UPDATE_CHECK=1` environment variable turns it off too

## 0.9.16

- Resume of a conversation with a cold cache no longer does nothing on a double click: the question stays open until you answer it with its buttons or Escape
- Dialogs opened by a double click no longer close at once, and a double click on Remove, Stop or Disconnect in the conversation menu only asks for the confirmation

## 0.9.15

- Two new scene backgrounds: an office whose desks fill with people and a mine whose tunnels fill with miners, both getting more chaotic as the context fills up
- Scenes add a worker for each working subagent (birds, drones, robots, small fish, people, miners) and empty a resource with your 5-hour usage, showing when it comes back
- Scenes react to the session: they clean up after a compaction, follow the model and effort, ring when a question is waiting, dim when the cache has gone cold and show queued app messages
- Settings → Scenes (also "Adjust scenes…" in the background picker) chooses what moves each scene, its stage limits and the reactions, with a stage preview

## 0.9.14

- Resuming a long conversation whose prompt cache has gone cold first asks you to confirm: it says how many tokens of context Claude must reload (which counts toward your usage limits) and your current 5-hour usage
- A long idle conversation whose prompt cache has gone cold says so above the message box, with the tokens your next message will reload

## 0.9.13

- New sessions can start from a template: one of your Claude Code agents, or a skill that is run as soon as the session connects (skills not on Windows yet)

## 0.9.12

- /cc reminds you to turn on automatic updates when AI Chat Center was installed from GitHub with them off
- An Update button next to an older plugin version updates AI Chat Center and reloads idle background sessions; it says which sessions still need /reload-plugins
- The old-version hint no longer asks you to run /cc

## 0.9.11

- "Group by project" now groups by git project: a project's worktrees (inside it or in a folder next to it) and its subfolders join the project's group, named after the main repository
- Inside a project group, a small tag next to the conversation's name shows the worktree or subfolder it runs in
- The overview groups by project the same way, with the same tag

## 0.9.10

- A copy started by Resume and an ended conversation keep the name you gave the session in Claude Code, instead of an automatic name or the folder name
- An ended conversation that went on in a copy says so in the list and above the message box, pointing to the copy, instead of asking to type /cc again
- Terminal mode: opening the same session in a taller tab no longer leaves old lines on screen after a resize
- On a phone, the conversation header shows the name again, also when its status is long (the full status stays above the message box)
- Terminal mode on a narrow screen: the app link in the /cc line is hidden in full when it wraps over three lines

## 0.9.9

- When Resume continues a conversation as a copy (for example after a /clear in that session), the app opens the copy with the same name, background and pin, and the old conversation says where it went on, instead of showing "did not reconnect within 60 s"
- Resume is refused, with a message, when a copy of that conversation is already running, so clicking again no longer starts more copies
- Logs written by the app's server and hooks hide the app link, keys and install secret in error messages

## 0.9.8

- New "Aquarium" background (⋮ → Background → Scenes): the water clouds over as the context fills up, ending with the kraken, the Loch Ness monster and the glass cracking; the fish swim fast while Claude works and come to the glass when it waits for you; a food jar empties with your 5-hour usage (shown with `/cc usage on`)

## 0.9.7

- Desk background: the piggy bank no longer has a coin falling into it

## 0.9.6

- New "Desk" background (⋮ → Background → Scenes): a desk that gets messier as the context fills up, with the Weather sky in its window, and a piggy bank that empties as your 5-hour usage grows (shown with `/cc usage on`)

## 0.9.5

- City background: the UFO, the alien, the monster and the LED screen now stand on the right, where Claude's long replies no longer cover them

## 0.9.4

- New "City" background (⋮ → Background → Scenes): a village that grows into a packed city as the context fills up, ending in an alien invasion, by day or night following the clock
- The context percentage now counts up to where Claude Code compacts, as its own status line does (on a 1M model that is near 400k tokens), so it, its warning colors and the scenes reach the top before a compaction

## 0.9.3

- New "Weather" background (⋮ → Background → Scenes): a clear sky that clouds over, rains and storms as the conversation's context fills up, by day or night following the clock

## 0.9.2

- Terminal mode is on by default; `/ai-chat-center:cc terminal off` still turns it off, and a saved "off" stays off
- When Claude's reply asks for something in the terminal, a banner like the approval one offers to open it; the terminal icon by the message field is gone
- New Settings look: switches for each option, and Theme and Language open their own screen, with the themes shown as color swatches
- In a session running in a terminal window, the terminal button explains how to reopen it in the background, and the conversation opens in terminal mode once it is resumed
- Going back from terminal mode to chat shows the newest messages instead of the top of the conversation

## 0.9.1

- Terminal mode, the session screen and exported conversations no longer hide local addresses: commands such as `curl http://localhost:4000/...` show whole
- Only the app's own token and keys are masked; the `/cc` link shows its address with the token as ••••, and tokens in other apps' links show as they are
- Git hashes and other long ids are no longer hidden in the session screen or in exports

## 0.9.0

- New themes in Settings: Dracula, Terminal (black, green, monospace), Solarized light and Nord
- Browse the session's folder from the conversation menu (Files): folders open and close, and files open in the side panel, without hidden files, secret files, node_modules or .git
- Background sessions have an "Open in a terminal" button next to the message box, which lights up when Claude asks you to do something in the terminal
- New sessions can start isolated in their own git worktree, from the "+" dialog
- After a plugin update, the app's server updates itself on your next message, and an open app window reopens on it; you no longer need to type /cc
- /cc now says when Node.js is too old or missing, and how to fix it
- The app starts faster with long connected conversations: only their latest part is read until you open them
- When a conversation is saved in a format the app doesn't recognise (for example after a Claude Code update), the app says so instead of showing an empty chat
- Terminal mode: switching quickly between chat and terminal, or leaving it in one tab, no longer closes it for the view still showing it
- Terminal mode: a second tab uses its own size as soon as it opens
- Terminal mode: if the agents view keeps coming back, the terminal closes with a message instead of reopening forever, and mouse and focus settings left by the old screen are cleared
- Terminal mode: opening it while the app is typing a command into that session now says so instead of mixing keys into it
- Terminal mode: very fast typing or pasting no longer piles up in the app's server; extra keys are sent again a moment later
- Terminal mode works with sessions that use a different Claude configuration folder
- On Windows, the status line you had before `usage on` runs in Git Bash (or PowerShell), as in Claude Code
- On Windows, the app no longer shows the session screen, commands or Connect, which do not work there yet
- On Windows, a folder written as `c:\x` and `C:\x` shows once in the new session list, and a session in a network folder is refused with a clear message
- The side panel no longer opens files from `AppData` on Windows or `Library` on macOS
- On macOS, sessions run from a `claude` in a folder with a space are detected
- Browsers older than Safari 16.4 show which browser is needed instead of a blank page
- `/cc` over SSH or without a display says the app window cannot open there
- Works on drives without hard links (exFAT, network shares)

## 0.8.6

- Terminal mode: typing /exit or /quit now takes you back to chat; the session keeps running in the background (before, the terminal just seemed to ignore it)

## 0.8.5

- 5-hour usage: when the status line no longer goes through AI Chat Center (another tool or session replaced it), the meter says "Not updating" and explains how to fix it, instead of showing 0% and "Window restarted"

## 0.8.4

- After an update, a small note at the bottom of the conversation list says which version you now have, with a link to what's new
- "See what's new" shows the changes since the version you last used, in the side panel
- The settings menu has a "What's new" link next to the version, with the full history
- Overview panel: a background session stopped in Claude Code waiting for your answer can be resumed from the app with "Resume", then connected and answered here
- Overview panel: with "Group by folder", each folder is its own card with a tinted header, so where one group ends is clear
- Terminal mode: keys always reach the session in the order you type them
- Terminal mode: when keys go too fast, the app says so and sends them again a moment later, so nothing is lost
- Terminal mode: a paste over 64 KB is no longer dropped silently; the app says it was not sent
- A command, a model or effort change, or Connect refused because the session is open in terminal mode now says so, instead of saying the session is busy

## 0.8.3

- The `/` command list scrolls with the arrow keys and while you type to filter, so the highlighted command is always visible
- The `/` command list opens on its first command every time

## 0.8.2

- Terminal mode: the same margin on every side, with no black band and no scrollbar

## 0.8.1

- Terminal mode: the last column no longer touches the right edge of the app

## 0.8.0

- Terminal mode: a background session's conversation can show its real Claude Code screen, with every key going straight to the session. Approvals, Esc, Tab and every slash command work as in a terminal. Turn it on with `/ai-chat-center:cc terminal on` (off by default; Linux and macOS)
- Terminal mode masks the `/cc` link, the token and the keys on screen, and never shows the agents view
- Switch between chat and terminal with two icons in the conversation header; the choice is remembered per conversation
- `/ai-chat-center:cc terminal off` closes a terminal that is already open

## 0.7.0

- Version for the overview panel released in 0.6.22 and 0.6.23; no other changes

## 0.6.23

- Overview panel: a background session stopped at "needs input" counts as waiting, and "Reply" leads to "Resume"
- Overview panel: a busy session with a question on screen counts as working

## 0.6.22

- Overview panel: an icon at the bottom of the session list with the number of sessions waiting for you, a summary, filters by state, groups by folder, and "Reply" and "Connect" buttons
- A numbered or bulleted list written right under a line of text shows as a list, as in the terminal

## 0.6.21

- Claude Code's suggested next message shows in grey in the empty message field: Tab, → or a tap fills it in without sending
- Messages sent from a suggestion are marked "· suggestion"
- The version indicator compares versions: a session is flagged as outdated only when it runs an older plugin than the hub, and an outdated hub shows a hint to run `/ai-chat-center:cc`

## 0.6.20

- "Send now" on a queued message, or Ctrl+Enter (⌘+Enter on Mac) in the message field, delivers it in the middle of a turn, after the current step

## 0.6.19

- Faster search across conversations, including ended ones
- Long conversations open much faster: the app draws the last 200 messages, with "Load earlier"
- The hub uses about half the CPU and memory while idle, and starts faster

## 0.6.18

- Edit or cancel a queued message before it is delivered
- ↑ and ↓ in the message field bring back the messages you sent in that conversation, from the app and from the terminal

## 0.6.17

- A session no longer stays "working" forever after Esc or an error while a background task runs
- Resuming no longer loses track of the session when `claude agents` fails
- The app forgets removed sessions

## 0.6.16

- The app window no longer spreads onto another monitor
- Search no longer reopens on its own, and returning to the tab reloads only conversations that changed
- "Try again" when a conversation fails to load
- Windows paths in messages become links
- Logs are capped at 5 MB and rotated
- A warning in the app for messages over 32,000 characters

## 0.6.15

- Model and effort changes show at once, whether made from the app, the terminal or the chip
- Multiple-choice questions: typing in "Other" clears the chosen option in single-answer questions, and is sent with the checked options in multi-answer ones

## 0.6.14

- Version bump only, so hubs already on 0.6.13 pick up its final build

## 0.6.13

- The hub finds `claude` in the usual install folders, even when started from the launcher icon
- Failed `claude agents` lookups back off instead of retrying twice a second, and the list says when `claude` is missing
- The app can no longer type the `/cc` settings commands into a background session
- The status line wrapper runs only a signed record of your status line
- A stricter Content Security Policy for the app

## 0.6.12

- App messages are no longer lost after a slow read or after resuming a session
- The text of a failed send is kept
- Answers to multiple-choice questions are signed by the hub

## 0.6.11

- A session that enters a worktree stays in the app
- Smaller side margins and chips in the bottom bar

## 0.6.10

- Faster rendering of long messages and link detection
- The side panel refuses hidden files in the home folder and files named like secrets
- Security: a `claude.cmd` planted in a project folder no longer runs on Windows, and a forged app message inside a subagent shows as plain text
- Fixes for the mobile submenu, screen readers, and plurals and numbers in Portuguese

## 0.6.9

- An old app window closes, or says "The app was updated", when a new hub replaces the old one
- A subagent waiting on its own background task shows as "Waiting for task"
- Side panel: "Wrap lines" for code, syntax highlighting, and a PDF hint on mobile

## 0.6.8

- `/status`, `/cost`, `/context` and similar commands work for background sessions and open their screen in the side panel
- "Open in terminal" supports Ptyxis and GNOME Console
- Subagents in the side panel: running ones on top, the rest under "History"
- Side panel: code at the cited line, PDF and diffs
- Quick replies suggested from what you often type
- Export a conversation as Markdown or PDF
- Optional grouping of sessions by project

## 0.6.7

- The app window opens larger and remembers its size
- Context usage as a pie in the bottom bar
- Quick replies (⚡)
- System notifications
- Side panel with the Markdown files and images Claude mentions, the session's subagents and its terminal screen
- "Agents working (N)" state
- Stop, restart and remove background sessions from the ⋮ menu, and clean up stopped ones

## 0.6.6

- Sessions opened before an update start running the newest installed version
- Code blocks with Copy and Wrap lines
- A conversation's background colour also tints its avatar
- Search in the conversation highlights every match, with ↑/↓ and an "i of n" counter

## 0.6.5

- Leaner conversation header; model, effort, mode and plugin version moved under the message field
- The model chip opens the list of models and effort levels

## 0.6.4

- Agent messages are collapsed to their first line, with "Show all"

## 0.6.3

- File diffs are off by default, with a setting to turn them on
- A model or effort chosen while the session works is applied when it becomes idle

## 0.6.2

- A notice when a background session waits on a question
- "Open in terminal" (`claude attach`) from the ⋮ menu and from the notices
- New sessions in any folder under your home folder
- App, plugin and Claude Code versions shown
- Diffs of edited files

## 0.6.1

- Without Chrome, Chromium or Edge, `/cc` opens the app in a tab of your default browser (Safari on macOS, with a hint to add it to the Dock)

## 0.6.0

- Start a new session from the app (folder, name, model and effort)
- The `/` command list in the message field
- Switch model and effort
- Search in a conversation and across conversations

## 0.5.1

- Resume no longer fails with "Workspace not trusted"

## 0.5.0

- Resume an ended session from the app, as a background session
- Run slash commands in background sessions

## 0.4.10

- The app opens in its own window by default (`/ai-chat-center:cc window off` turns it off)

## 0.4.9

- The session's mode in the conversation header
- Your 5-hour usage at the bottom of the list (`/ai-chat-center:cc usage on`)

## 0.4.8

- Attach files and images (📎, drag and drop, or paste)
- A background per conversation
- Pin to top and Disconnect in the ⋮ menu

## 0.4.4 – 0.4.7

- Fixed sessions stuck as "working"
- A draft per conversation
- ⋮ menu with Rename and Remove from the app
- Windows and macOS shortcuts
- The app can be installed as a PWA
- Agent conversations shown as a group chat

## 0.4.3

- Fewer `claude agents` lookups while everything is idle

## 0.4.2

- A single app window
- A launcher icon on Linux
- New logo

## 0.4.0 and earlier

- `/cc` connects a session to a local app where you follow and reply to it; app messages are signed and delivered when the turn ends
- Answer Claude's multiple-choice questions from the app (`/ai-chat-center:cc answers on`)
- Open the app in its own window (`/ai-chat-center:cc window on|off`)
- Rename sessions, a collapsible session list, and light, dark or system theme
- Branch, model and effort in the conversation header
