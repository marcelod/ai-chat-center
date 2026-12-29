import os from 'node:os';
import path from 'node:path';

export interface Paths {
  home: string;
  token: string;
  /** Per-install secret that signs inbox messages (see secret.ts). */
  secret: string;
  hubJson: string;
  config: string;
  sessionsDir: string;
  inboxDir: (sid: string) => string;
  waiterLock: (sid: string) => string;
  /** Short lock around read-modify-write of a registration. */
  sessionLock: (sid: string) => string;
  waitingFile: (sid: string) => string;
  /** Present while a turn is running (set on every prompt submit, cleared by the Stop waiter; see busy.ts). */
  busyFile: (sid: string) => string;
  /** Origin ('app' | 'terminal') of the running turn (see turn.ts). */
  turnFile: (sid: string) => string;
  /** Ids of the last messages delivered to a session (replay protection, see delivered.ts). */
  deliveredFile: (sid: string) => string;
  /** Pending AskUserQuestion questions and their answers (see questions.ts). */
  questionsDir: (sid: string) => string;
  /** Custom display name chosen in the app (see names.ts). */
  namesFile: (sid: string) => string;
  /** Marks a conversation pinned to the top of the app's list (see pins.ts). */
  pinsFile: (sid: string) => string;
  /** Per-session info recorded by the hooks: effort level (see meta.ts). */
  metaFile: (sid: string) => string;
  /** Claude Code's next-message suggestion, written by the plugin's hooks module (src/mod/suggestion.ts). */
  suggestionFile: (sid: string) => string;
  /** The session's side questions, `/btw` (see sideQuestions.ts). */
  sideQuestionsFile: (sid: string) => string;
  /** The skills and the agent of the session (see sessionSkills.ts). */
  skillsFile: (sid: string) => string;
  /** Where the SubagentStop hook leaves the answer of a side question under way (see sideQuestions.ts). */
  sideAnswersDir: (sid: string) => string;
  /** Per-session background settings and uploaded background images (see background.ts). */
  backgroundsDir: string;
  backgroundFile: (sid: string) => string;
  /** Written by the hub while an app tab is open (see presence.ts). */
  presenceFile: string;
  /** Files attached in the app, one folder per session (see attachments.ts). */
  attachmentsDir: string;
  /** The account's rate limits, written by the status line wrapper (see usage.ts). */
  usageFile: string;
  /** The status line the wrapper replaced, to call it and to restore it (see statusline.ts). */
  statuslineFile: string;
  /** A copy of dist/statusline.mjs at a path that survives plugin updates (settings.json points to it). */
  statuslineScript: string;
  logDir: string;
  terminalsFile: string;
}

const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/** Session ids end up in file paths: reject anything that could traverse directories. */
export function assertSessionId(sid: string): void {
  if (typeof sid !== 'string' || !SESSION_ID_RE.test(sid)) {
    throw new Error(`Invalid session id: ${JSON.stringify(sid)}`);
  }
}

/** The last paths() result and the folder setting it was built for (the hub calls paths() thousands of times a minute). */
let memo: { from: string; value: Paths } | null = null;

export function paths(): Paths {
  const raw = process.env.AI_CHAT_CENTER_HOME ?? path.join(os.homedir(), '.ai-chat-center');
  const from = path.isAbsolute(raw) ? raw : `${process.cwd()}\0${raw}`;
  if (memo?.from === from) return memo.value;
  const value = build(path.resolve(raw));
  memo = { from, value };
  return value;
}

function build(home: string): Paths {
  return {
    home,
    token: path.join(home, 'token'),
    secret: path.join(home, 'install-secret'),
    hubJson: path.join(home, 'hub.json'),
    config: path.join(home, 'config.json'),
    sessionsDir: path.join(home, 'sessions'),
    inboxDir: (sid) => (assertSessionId(sid), path.join(home, 'inbox', sid)),
    sessionLock: (sid) => (assertSessionId(sid), path.join(home, 'sessions', `${sid}.lock`)),
    waiterLock: (sid) => (assertSessionId(sid), path.join(home, 'waiters', `${sid}.lock`)),
    waitingFile: (sid) => (assertSessionId(sid), path.join(home, 'waiting', `${sid}.json`)),
    busyFile: (sid) => (assertSessionId(sid), path.join(home, 'busy', sid)),
    turnFile: (sid) => (assertSessionId(sid), path.join(home, 'turns', `${sid}.json`)),
    deliveredFile: (sid) => (assertSessionId(sid), path.join(home, 'delivered', `${sid}.json`)),
    questionsDir: (sid) => (assertSessionId(sid), path.join(home, 'questions', sid)),
    namesFile: (sid) => (assertSessionId(sid), path.join(home, 'names', `${sid}.json`)),
    pinsFile: (sid) => (assertSessionId(sid), path.join(home, 'pins', `${sid}.json`)),
    metaFile: (sid) => (assertSessionId(sid), path.join(home, 'meta', `${sid}.json`)),
    suggestionFile: (sid) => (assertSessionId(sid), path.join(home, 'suggestions', `${sid}.json`)),
    sideQuestionsFile: (sid) => (assertSessionId(sid), path.join(home, 'side-questions', `${sid}.json`)),
    skillsFile: (sid) => (assertSessionId(sid), path.join(home, 'skills', `${sid}.json`)),
    sideAnswersDir: (sid) => (assertSessionId(sid), path.join(home, 'side-answers', sid)),
    backgroundsDir: path.join(home, 'backgrounds'),
    backgroundFile: (sid) => (assertSessionId(sid), path.join(home, 'backgrounds', `${sid}.json`)),
    presenceFile: path.join(home, 'app-presence.json'),
    attachmentsDir: path.join(home, 'attachments'),
    usageFile: path.join(home, 'usage.json'),
    statuslineFile: path.join(home, 'statusline.json'),
    statuslineScript: path.join(home, 'bin', 'statusline.mjs'),
    logDir: path.join(home, 'logs'),
    /** Pids of the hub's open terminals (terminal mode), reaped by the next hub. */
    terminalsFile: path.join(home, 'terminals.json'),
  };
}
