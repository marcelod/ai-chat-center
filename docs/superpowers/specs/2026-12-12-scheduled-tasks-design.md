# Scheduled tasks in the app (backlog idea 15)

Date: 2026-12-12. Version: 0.10.0. Designs: screens 6 to 10 of the design canvas (Agendamentos, Agendamento,
NovoAgendamento, AgendamentoDialogos, AgendamentoClaude).

## Goal

The person describes a task (what to do, in which folder, how often, with which model, effort and permission mode)
and the app runs it on this computer at that time, as a new background session that gets the task as its first
message. Every run is kept in the schedule's history and opens as a normal conversation of the app.

## Decisions (from the author, 2026-12-12)

- A footer button "Schedules" next to the overview button; a page with one card per schedule; a card opens the
  schedule in the main area (full screen on a phone, like the overview panel).
- The hub stays up only near run times. The operating system's scheduler wakes it a little before each run:
  a systemd user timer or cron on Linux, launchd on macOS, Task Scheduler (`schtasks`) on Windows, marked
  "Experimental" in the app. The OS entry only starts the hub; the hub does the run.
- Two permission modes: "Ask everything" (`manual`) and "Automatic" (`auto`, the default). No other mode.
- A missed run is asked about (banner and dialog when the app opens) and recorded either way. Several missed runs of
  one schedule are one question.
- Run sessions show only under Schedules, never in the conversation list.
- History keeps 32 runs by default, up to 200. Older runs are removed, with `claude rm` of their sessions.

## Storage and security

`~/.ai-chat-center/schedules/` (`AI_CHAT_CENTER_HOME` respected), folder 0700, files 0600, written atomically:

- `schedules.json`: `{ schedules: Schedule[] }`. Each schedule carries `sig = HMAC-SHA256(install secret,
  "sched1|" + canonical JSON of every other field)`. The hub signs on every change it makes (create, edit, pause,
  resume). On read, a schedule whose signature is missing or wrong is never run nor registered with the OS: the
  app shows it as "Invalid signature" and offers only Delete. Creating a schedule means running code later, so a
  file merely written there (by another program or by Claude tricked into it) must not run.
- `runs/<id>.json`: `{ lastSlot, runs: Run[] }`, the run history, newest first, and the last slot handled. Not
  signed: it can only say what already happened; every run starts from a signed schedule.
- `schedules.lock`: every read-modify-write of these files runs under it (core/lock.ts), so two hubs (a swap, an
  upgrade) never fire the same slot twice.
- `bin/wake.sh` (`wake.cmd` on Windows), 0700: what the OS entries run. Written by every hub at start (and on each
  change), it sets the state folder, port and PATH of that hub and runs `<node> <dist>/wake.mjs <id>`. The OS
  entries never change when the plugin moves to a new version folder: only this file does.

The routes are behind the existing Host/Origin and token checks. Nothing about a schedule (prompt, folder) is
written to the logs; the run's errors go to the hub log through its usual masking. The OS entries hold no prompt,
no token and no key: only the wake script path and the schedule id.

Saving validates everything again in the hub: the name, the prompt (up to the app message limit), the folder (real
path inside the home folder, existing, and **not the home folder itself**: Claude Code never trusts it for
`claude --bg`), the frequency, the time, the model and effort (the "+" dialog rules), the mode (`auto` or
`manual`), the maximum duration (5 to 720 minutes) and the history size (1 to 200). The folder check also reads
whether Claude Code trusts the folder (`projects[<folder or a parent>].hasTrustDialogAccepted` in the
`.claude.json` of the folder's config dir): a hint for the form ("trusted" or "not trusted yet: run claude there
once"), never a refusal, because that file is Claude Code's own. The confirmation dialog (screen 9, A) is the
app's: the hub cannot tell a click from a script that holds the token, the same as for every other action.

## Time

Local time of day plus the IANA time zone of the hub when the schedule was saved (`Intl`). Slots are computed from
the wall clock in that zone on each check (no stored instant), so daylight saving time moves nothing: a time
skipped by the spring change runs an hour later that day; a repeated time runs once. Frequencies: every day, chosen
weekdays, or one day of the month (1 to 28, so every month has it).

## Firing (stateless)

The hub checks every 30 seconds. For each valid, active schedule it finds the latest slot at or before now that is
newer than `lastSlot` (a new schedule starts with `lastSlot` at its latest past slot; a resume or an edit of the
time also moves it to now, so a pause is never "missed").

- Slot at most 15 minutes old: under the lock, `lastSlot` and a run record (`starting`) are written **before**
  `claude --bg` runs. A hub that dies right after leaves a record, never a second start.
- Older: one `missed` record (with how many slots it stands for) and `lastSlot` moves on. If the schedule's "ask
  before running a missed run" is off, it runs at once instead (marked late).
- A schedule whose previous run is still going records `skipped` (one run at a time).

## A run

1. `claude --bg -n <name> [--model m] [--effort e] --permission-mode auto|manual "/ai-chat-center:cc"` in the
   folder (the "+" path, `startInBackground`, with the new `permissionMode`). The short id goes in the record.
2. Once `claude agents` lists that short id and the session's `/cc` registered it, the task prompt is queued in the
   signed inbox (`provider.send`, as an app message), under the lock and only if the record says it was not sent
   yet. Never typed (200 characters, one line, no Windows) and never on the command line (`ps`, and it would replace
   the `/cc`).
3. The hub then follows the session: `waiting` while it asks for a permission or a question, `done` once the
   delivered message has an assistant reply after it and the session is idle (the summary is the first line of
   that reply), `stopped` when the session ends first, `failed` when it never starts or never connects (3 minutes),
   `timed-out` when it works past the maximum duration (then `claude stop`; a run waiting for the person is not
   stopped).
4. The history is trimmed to the schedule's size: older records go, with `claude rm` of their sessions.

While a run is starting or working, or a slot is less than 15 minutes away, the hub does not idle-exit.
A hub that starts (a swap, a wake) picks up the runs left unfinished from their records.

Run sessions carry `scheduleId` in the session list; the app leaves them out of the list, the overview and the
general notifications, and opens them from the schedule's history (Back returns to the schedule).

## OS scheduler entries

One entry per active, validly signed schedule, at the run time minus 2 minutes (not before 00:00 of that day).
Every hub start makes the entries match the schedules (adds, rewrites, removes its own leftovers); pause and delete
remove the entry. All commands run without a shell, with injectable runners (the tests never touch the real
scheduler):

- Linux, `systemctl --user` available: `~/.config/systemd/user/ai-chat-center-schedule-<id>.{service,timer}`,
  `OnCalendar=` lines, `Persistent=true` (a run missed while off wakes the hub at boot, which then asks), then
  `daemon-reload` and `enable --now`. Runs only while the user's systemd instance is up (logged in, or lingering).
- Linux without systemd: `crontab -l` / `crontab -`, one line per schedule after a marker comment
  `# ai-chat-center-schedule <id>`.
- macOS: `~/Library/LaunchAgents/com.ai-chat-center.schedule.<id>.plist` with `StartCalendarInterval`, loaded with
  `launchctl bootstrap gui/<uid>` (`bootout` first).
- Windows (experimental): `schtasks /Create /F /TN "AI Chat Center\schedule-<id>" /TR "\"<wake.cmd>\" <id>"` with
  `/SC DAILY|WEEKLY|MONTHLY`. Shown as "Experimental" with a one-time notice.
- None found: schedules still run while the hub is up, and the app says the computer will not wake it.

The `wake.mjs` entry (`src/bin/wake.ts`) only runs `ensureHub` (starts the hub, or replaces an older one) and logs
one line to `logs/schedule.log`; the new hub's first check does the rest.

## App

- Footer: a clock button next to the overview button, with a red count of schedules whose last run failed or that
  have a missed run to decide.
- Schedules page (screen 6): title, summary ("3 active · 1 paused · 1 missed run · next: …"), "+ New schedule", the
  missed-run banner (Skip / Run now), the note about the OS scheduler, then cards: name, state chip (Active, Running,
  Waiting, Failed, Paused, Invalid signature), first line of the prompt, folder, chips (frequency and time, model and
  effort, mode), last and next run.
- One schedule (screen 7): Pause/Resume, Edit, Run now, ⋮ (Duplicate, Delete); the settings card and the runs list
  with "Open conversation".
- Form (screen 8): name, task, folder (recent folders and the folder browser, with the trust hint), repeat (every
  day, weekdays, monthly) and time, model and effort, the two permission cards, "More options" (maximum time, runs
  kept, switches: ask before a missed run, notification). "Save and activate" opens dialog A (what will run, where,
  in which mode, and the OS entry). The home folder is refused with message D.
- Dialogs (screen 9): A on save, B for missed runs when the app opens ("Decide later" keeps the banner), C once on
  Windows.
- Notifications: with the app's notifications on and the schedule's switch on, a run that finishes, fails, times
  out or waits for the person shows one system notification.

## Configure with Claude (screen 10)

A conversation on the page; the hub answers each message by running Claude Code in print mode, with no tools and no
saved session, and asking for a JSON draft:

`claude -p --tools "" --strict-mcp-config --disable-slash-commands --no-session-persistence --model sonnet
--output-format json --json-schema <schema> --system-prompt <fixed text>`, in an empty folder under
`~/.ai-chat-center/drafts`, with the conversation (at most 20 messages of 4000 characters) on stdin.

Why this: it is the simplest mechanism that cannot act. With no tools Claude can only answer text; the hub validates
every field of the draft with the same rules as the form and drops what fails; the draft only fills the form, and
activating goes through the form's confirmation. It needs no session in the list and no transcript. Its cost is one
short model call per message. The answer's shape (`structured_output`, else the `result` text read as JSON) is read
defensively: anything unreadable becomes "Claude's answer could not be read", never a half-filled draft.

## Left for later

Free cron expressions, postponing by the 5-hour usage, export and import, a schedule running with the app's own
notification when no app page is open (the notifications need an open page).
