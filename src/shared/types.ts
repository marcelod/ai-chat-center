// Shared contract between the hub (src/hub) and the web UI (ui/).
// Copied verbatim from the implementation plan (Tasks 5 and 7); change only together with both sides.

import type { ChatBackground } from './background.js';
import type { SessionRole, SkillUse } from './skills.js';
import type { SideSummary } from './sideQuestions.js';
import type { FolderBlock } from './updateCheck.js';

/** One line of a diff: unchanged, removed, added, or `~` (a gap between two edits of one file). */
export type DiffLine = { op: ' ' | '-' | '+' | '~'; text: string };
export type ToolDiff = {
  lines: DiffLine[];
  added: number;
  removed: number;
  /** The diff was cut for size (the lines shown are the first ones). */
  truncated?: true;
};

export type ToolAction = {
  toolUseId: string;
  name: string;
  summary: string;
  /** The output, with the app's secrets hidden; at most 2000 characters (the start, or the end of a failed action). */
  result?: string;
  isError?: boolean;
  /** A failed action's output was longer: `result` holds its last lines only. */
  resultTruncated?: true;
  /** Edit, MultiEdit and Write: what changed. */
  diff?: ToolDiff;
};

export type ChatEvent =
  | {
      kind: 'user';
      id: string;
      ts: string;
      text: string;
      origin: 'terminal' | 'app';
      appMessageId?: string;
      /** Number of images attached to the prompt (shown as a chip). */
      images?: number;
      /** Names of the files attached in the app (`[Attachment: <path>]` lines, taken out of `text`). */
      attachments?: string[];
      /** The full paths of those files, in the same order (the side panel opens images by path). */
      attachmentPaths?: string[];
      /** A `!` shell-mode command typed in the terminal (its output follows as an actions item). */
      shell?: true;
      /** Typed by taking Claude Code's next-message suggestion in the terminal (`promptSource: "suggestion_accepted"`). */
      fromSuggestion?: true;
    }
  | { kind: 'assistant'; id: string; ts: string; text: string }
  /** A message from a teammate or a subagent of the session (not typed by the user): who sent it and what it says. */
  | { kind: 'agent'; id: string; ts: string; from: string; text: string }
  /**
   * What Claude asked a subagent or sent a teammate (Agent, SendMessage): to whom, and the request. `blocked`:
   * the tool result was an error (auto mode or the user denied it), so the agent never ran or got the message;
   * `blockedReason` is the first line of that error, short and without paths.
   */
  | { kind: 'toAgent'; id: string; ts: string; to: string; text: string; blocked?: true; blockedReason?: string }
  /** The "while you were away" summary Claude Code writes (`away_summary`), without its settings hint. */
  | { kind: 'recap'; id: string; ts: string; text: string }
  | { kind: 'actions'; id: string; ts: string; items: ToolAction[] }
  | {
      kind: 'question';
      id: string;
      ts: string;
      toolUseId: string;
      questions: Question[];
      answers?: Record<string, string>;
      answerText?: string;
      /** The tool result was an error (interrupted, rejected): the question was not answered. */
      error?: true;
    }
  | { kind: 'notice'; id: string; ts: string; code: 'connected' | 'disconnected' | 'compacted' };

export type LiveSession = {
  pid: number;
  cwd: string;
  kind: 'interactive' | 'background';
  sessionId: string;
  name: string;
  status: 'busy' | 'idle' | 'waiting';
  /** Short id of a background session (`claude attach <id>`); only for kind background. */
  bgId?: string;
  /**
   * Claude Code's state of a background session (`claude agents --json`): `blocked` is its "Needs input"
   * (spec 2026-12-02-overview-panel). Absent for interactive sessions.
   */
  state?: 'done' | 'working' | 'blocked';
  /** As SessionView.projectRoot (set by the hub's session list). */
  projectRoot?: string;
  /** As SessionView.worktreeRoot. */
  worktreeRoot?: string;
  /** As SessionView.scheduleId. */
  scheduleId?: string;
};

/**
 * A background session Claude Code keeps stopped at "Needs input": `claude agents --json` lists it with
 * `state: 'blocked'` and no pid (no status either). No process runs; replying in Claude Code resumes it, so the
 * overview counts it as waiting (spec 2026-12-02-overview-panel, "Stopped at Needs input").
 */
export type ParkedSession = Omit<LiveSession, 'pid' | 'status' | 'state'> & { status: 'idle'; state: 'blocked'; stopped: true };

/** A session not connected to the app: running (with a process), or parked at "Needs input" without one. */
export type OtherSession = LiveSession | ParkedSession;

/**
 * A background session Claude Code still lists but that no longer runs (stopped, or finished): what the app
 * offers to remove with `claude rm` (spec 2026-11-26-stop-respawn-rm).
 */
export type StoppedBackground = {
  bgId: string;
  sessionId: string;
  cwd: string;
  name: string;
  /** Claude Code's own state word (`done`, `blocked`...), shown as is; absent when it gives none. */
  state?: string;
  /** Epoch milliseconds the session started; absent when unknown. */
  startedAt?: number;
};

export type SessionView = {
  sessionId: string;
  name: string;
  /** The name Claude Code gives the session; present only when a custom display name replaces it. */
  originalName?: string;
  cwd: string;
  /** The side questions (`/btw`) asked from the app; absent when there are none. Never part of the conversation. */
  sideQuestions?: SideSummary;
  /**
   * What defines the session's role: the agent it was started with, else the first skill the person called in this
   * conversation (spec 2026-12-29-session-skill-tag). Absent when neither is known for sure.
   */
  role?: SessionRole;
  /** The skills loaded in this conversation, by first use; absent when there are none. */
  skills?: SkillUse[];
  /** Git branch of the session folder (short hash when detached); absent outside a repository. */
  branch?: string;
  /**
   * The project the folder belongs to: the main checkout of its git repository, also for a linked worktree or a
   * subfolder (the app groups by it). Absent outside a repository: the folder is its own project.
   */
  projectRoot?: string;
  /** The top folder of the linked git worktree the folder sits in; absent in the main checkout. */
  worktreeRoot?: string;
  /** Short model name of the last assistant reply ("Opus 5.5"); absent before the first reply. */
  model?: string;
  /** Reasoning effort level: the latest `/effort`, else the last reply's, else the one recorded at the last prompt; absent when none is known. */
  effort?: string;
  /** Claude Code permission mode sent with the last hook (default, acceptEdits, plan, auto, ...). */
  mode?: string;
  /** Pinned to the top of the list in the app (see core/pins.ts). */
  pinned?: true;
  /** Background chosen for this conversation in the app (⋮ menu); absent when none. */
  background?: ChatBackground;
  state: 'busy' | 'idle' | 'waiting' | 'disconnected';
  waitingKind?: 'permission' | 'input' | 'question';
  /**
   * An idle background session that Claude Code marks `blocked` ("Needs input": its turn ended asking the
   * user something), or an ended one Claude Code keeps stopped at `blocked` (no process: Retomar resumes it).
   * Counted as waiting by the overview panel (spec 2026-12-02-overview-panel).
   */
  needsInput?: true;
  /**
   * Claude Code lists the session as busy (a shell or monitor still runs) though the hub's turn marker says the
   * turn ended: idle for the prompt, "Working" on the overview, as on the `claude agents` screen.
   */
  liveBusy?: true;
  /** While busy: when the running turn started (the hub's turn marker, whole seconds). */
  busySince?: string;
  /** An AskUserQuestion the app can answer; only for an active session. */
  pendingQuestion?: PendingQuestion;
  lastEvent?: ChatEvent;
  pendingAppMessageIds: string[];
  /**
   * The same queued messages with their text, so the app can show them after a reload or in another tab. `now`:
   * marked "send now" (spec 2026-12-02-send-now), delivered into the running turn at Claude's next step.
   */
  pendingAppMessages?: { id: string; text: string; createdAt: string; now?: true }[];
  /**
   * Queued messages taken out of delivery while the author edits them (spec 2026-12-01-queue-edit): held back
   * until sent again or put back. Absent when none.
   */
  editingAppMessages?: { id: string; text: string; createdAt: string }[];
  /** App messages are queued for this idle session and no waiter is running: a terminal prompt resumes delivery. */
  deliveryStalled?: boolean;
  /**
   * Claude Code is not writing this session's transcript: app messages still reach it, but the app cannot show
   * them or the replies. Typically a claude started in a terminal that inherited another session's variables.
   */
  transcriptMissing?: boolean;
  /**
   * The transcript gave nothing to show and has lines the hub cannot read: most likely a newer Claude Code
   * format. The app says so instead of showing an empty conversation.
   */
  transcriptUnrecognized?: boolean;
  /**
   * App messages that failed the signature check (sent through an older version's hub, typically) and were
   * kept aside, not delivered. The app says so.
   */
  undeliveredUnsigned?: number;
  /** Plugin version that last registered this session (absent for sessions from before 0.2.4 and for ended ones). */
  pluginVersion?: string;
  /** Claude Code version written in the session's transcript; absent when the transcript has none. */
  claudeVersion?: string;
  /** Runs as a Claude Code background session: its short id, for `claude attach <id>` and app commands. */
  bgId?: string;
  /** How full the context window is (active sessions, after the first reply). */
  context?: ContextUsage;
  /**
   * Subagents of this active session still working (not finished, wrote lately), e.g. launched in the
   * background after the turn ended; absent when none.
   */
  agentsWorking?: number;
  /**
   * Claude Code's next-message suggestion (the dim text in its prompt box after a turn), newer than the last
   * user message; only for an idle session with nothing queued (spec 2026-12-02-next-message-suggestion).
   * Untrusted display text.
   */
  suggestion?: string;
  /** The app asked to resume this ended session and it has not reconnected yet. */
  resuming?: true;
  /** Why the last resume from the app failed (output of `claude --bg`, or a timeout). */
  resumeError?: string;
  /**
   * What the failure means, when the hub recognises it: `home-folder`, Claude Code refused a background session in
   * the home folder ("trusted one session at a time"); the app explains it and shows `claude --resume <id>` instead of
   * `resumeError`.
   */
  resumeErrorCode?: 'home-folder';
  /**
   * A resume from the app continued this ended conversation in a copy (Claude Code made one because a live
   * process still held it): the copy's session id, set while the app lists the copy.
   */
  continuedAs?: string;
  /** This session is such a copy: the session id of the conversation it continues, while the app lists that one. */
  continuedFrom?: string;
  /** The latest command Claude Code rejected as unknown, so the app does not say that a typed one finished. */
  rejectedCommand?: RejectedCommand;
  /**
   * An ended or idle session whose prompt cache has gone cold: the next request (Resume, or a reply) writes about
   * this many tokens of context to the cache again. Only above 100k tokens (see shared/promptCache.ts).
   */
  coldCache?: { tokens: number };
  /**
   * The session is a run of this scheduled task (spec 2026-12-12-scheduled-tasks): the app shows it only under
   * Schedules, never in the conversation list.
   */
  scheduleId?: string;
};

/** A slash command that does not exist, as Claude Code reported it in the transcript. */
export type RejectedCommand = {
  cmd: string;
  /** The command Claude Code suggests instead ("Did you mean /effort?"). */
  suggestion?: string;
  at: string;
};

/** A session's context use (spec 2026-11-26-context-quick-replies). */
export type ContextUsage = {
  /** Tokens in the context at the last main-thread reply (input + cache read + cache creation), or left by the last compaction. */
  used: number;
  /** Window size in tokens. */
  size: number;
  /** The size came from Claude Code's status line (`/cc usage on`); otherwise deduced (see shared/context.ts). */
  exact?: true;
  /** When the last compaction (`/compact` or automatic) ran. */
  lastCompactAt?: string;
  /**
   * The auto-compact window the percentage is measured against, as in Claude Code's status line (400k on a 1M
   * model on `auto`); absent: `size`.
   */
  limit?: number;
  /** The limit came from Claude Code's status line; otherwise estimated (see shared/context.ts). */
  limitExact?: true;
};

export type QuestionOption ={ label: string; description?: string };
export type Question = { question: string; header?: string; options: QuestionOption[]; multiSelect?: boolean };
/** An AskUserQuestion waiting for an answer from the app (see core/questions.ts). */
/** `pid`: the hook process waiting for the answer; a question whose process is dead is stale (see getPending). */
export type PendingQuestion = { toolUseId: string; questions: Question[]; createdAt: string; pid?: number };

export type ProviderChange =
  | { type: 'events'; sessionId: string; events: ChatEvent[] }
  | { type: 'sessions' };

/** One rate-limit window of the account, as the status line reports it. */
export type UsageWindow = { usedPercentage: number; resetsAt: string };
/** The account's usage of its rate-limit windows, recorded by the status line wrapper. */
export type Usage = {
  fiveHour?: UsageWindow;
  sevenDay?: UsageWindow;
  updatedAt: string;
  /** settings.json no longer runs the wrapper (something replaced the status line): the record stopped updating. */
  detached?: boolean;
};

/**
 * Whether the 5-hour usage reaches the app (`/cc usage on`): `on` only when settings.json runs the wrapper and the
 * signed record of `usage on` is there; `unknown` when the hub cannot tell (see src/hub/pluginOptions.ts).
 */
export type UsageState = 'on' | 'off' | 'unknown';

/**
 * The `/ai-chat-center:cc` options in Settings → Plugin (GET /api/config). Only `window` and `updates` can be changed
 * by the app; `answers`, `terminal` and `usage` give it more power, so only a command typed in a session changes them.
 */
export type PluginOptions = {
  answers: boolean;
  window: boolean;
  terminal: boolean;
  usage: UsageState;
  /** The check that runs: off when the config says so or when AI_CHAT_CENTER_NO_UPDATE_CHECK is set. */
  updates: boolean;
  /** AI_CHAT_CENTER_NO_UPDATE_CHECK is set where the hub runs: `updates` is off and the app cannot change it. */
  updatesLocked: boolean;
};

/** `hubVersion`: the AI Chat Center version the hub (and so the app) runs. */
export type SessionsResponse = {
  connected: SessionView[];
  /**
   * Sessions not connected to the app, from `claude agents`: running ones (interactive and background) and
   * background ones stopped at "Needs input" (no process).
   */
  others: OtherSession[];
  usage?: Usage;
  hubVersion?: string;
  /** The hub could not find the `claude` command: no session status, no background sessions. */
  claudeMissing?: true;
  /**
   * A newer AI Chat Center than the one installed, found by the hub's update check (spec
   * 2026-12-10-new-version-notice), with how the hub's plugin is installed. Absent: none, unknown, or the check off.
   */
  newVersion?: NewVersion;
};

/** A newer version of the plugin the hub runs from: a GitHub (marketplace) install or a plugin folder. */
export type NewVersion = { version: string; kind: 'marketplace' | 'folder' };

/** A subagent of a session, for the side panel (spec 2026-11-26-side-panel). */
export type SubagentInfo = {
  /** The id in `agent-<id>.jsonl`. */
  id: string;
  description: string;
  agentType: string;
  /** Short model name ("Opus 5.5"), when the meta names one. */
  model?: string;
  /** Launched in the background (the session's turn may end while it works). */
  background: boolean;
  /**
   * finished: the meta says so; stale: not finished but no news for a while (never counted as working);
   * waiting: the meta says finished, but a background task it launched has not reported back yet (it comes
   * back then; counted as working, spec 2026-11-27-subagent-background-task).
   */
  status: 'running' | 'finished' | 'stale' | 'waiting';
  startedAt?: string;
  lastActivityAt?: string;
  /** The name of the last tool it called. */
  lastTool?: string;
};

/**
 * What the app's Update button got (backlog idea 29): `updated` from one version to another, `up-to-date`, `folder`
 * (the plugin is read from a folder on this computer: update that folder), `failed` with the first lines of
 * claude's message, or `blocked`: a plugin folder the hub would not fast-forward, with a fixed reason (never git's
 * output, a path or a URL).
 */
export type PluginUpdateResult =
  | { outcome: 'updated'; from?: string; to?: string }
  | { outcome: 'up-to-date'; version?: string }
  | { outcome: 'folder' }
  | { outcome: 'failed'; error: string }
  | { outcome: 'blocked'; reason: Exclude<FolderBlock, 'up-to-date'> };

/**
 * The answer of `POST /api/sessions/<id>/plugin-update` and `POST /api/plugin-update`: the update, then the
 * sessions on an older plugin version in the same Claude config dir. `reloaded`: background sessions the hub typed
 * /reload-plugins into; `manual`: sessions where it must be typed by hand (a terminal window, a busy session, a
 * terminal open in the app, Windows). `hubSwap`: a plugin folder was fast-forwarded and the hub is being replaced
 * by the new version (the page reconnects in a few seconds).
 */
export type PluginUpdateResponse = PluginUpdateResult & { reloaded: string[]; manual: string[]; hubSwap?: true };

/** What a new session can start as (backlog idea 32): a Claude Code skill, typed after /cc, or an agent (`--agent`). */
export type StartTemplateKind = 'skill' | 'agent';
/**
 * A start template: only its name, description, scope and plugin ever reach the app, never the file. A plugin's is
 * named as Claude Code takes it, `plugin:name`.
 */
export type StartTemplate = { kind: StartTemplateKind; name: string; description?: string; scope: 'user' | 'project' | 'plugin'; plugin?: string };
/**
 * `skillsUnavailable`: the hub runs on Windows, where it cannot type a skill into a session yet. `pluginsFailed`: the
 * enabled plugins could not be told, so only the user's and the folder's templates are listed.
 */
export type StartTemplatesResponse = { templates: StartTemplate[]; skillsUnavailable?: boolean; pluginsFailed?: boolean };
