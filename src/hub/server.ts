import http from 'node:http';
import { isCcCommand } from '../core/ccCommand.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import { redactAppSecrets } from '../shared/redact.js';
import type { Provider } from './provider.js';
import { SessionDisconnectedError, SessionProtocolError, assertSameProtocol } from './provider.js';
import type { ProviderChange } from '../shared/types.js';
import { assertSessionId } from '../core/paths.js';
import { isMessageId } from '../core/inbox.js';
import { loadConfig, saveConfig, type Lang } from '../core/config.js';
import { normalizeWindowSize } from '../shared/windowSize.js';
import { parseChangelog } from '../shared/changelog.js';
import { writePresence } from '../core/presence.js';
import { assertToolUseId, getPending, validAnswers, writeAnswer, type AnswerFile } from '../core/questions.js';
import { setDisplayName, validDisplayName } from '../core/names.js';
import { setPinned } from '../core/pins.js';
import { readBackgroundImage, saveBackgroundImage, setBackground, validBackgroundPreset } from '../core/background.js';
import { BACKGROUND_IMAGE_MAX } from '../shared/background.js';
import { getRegistration, isActive, listRegistrations, isRemoved, markDisconnected, markRemoved, trustedKeys, type Registration } from '../core/registry.js';
import { VERSION } from '../core/version.js';
import { isBusy } from '../core/busy.js';
import { CHALLENGE_RE, healthProof } from '../core/healthProof.js';
import { createPairing } from './pairing.js';
import { AttachmentTooLargeError, storeAttachment } from '../core/attachments.js';
import { MAX_ATTACHMENT_BYTES } from '../shared/attachments.js';
import { queryLiveSessions, queryStoppedBackground, type LiveList } from './status.js';
import type { StoppedBackground } from '../shared/types.js';
import {
  CommandUnsupportedError,
  isBgId,
  isEffort,
  isModel,
  manageBackground,
  type BgAction,
  isSessionName,
  isWorktreeName,
  isValidCommand,
  RESUME_PROMPT,
  resumeInBackground,
  startInBackground,
  typeCommand,
  type NewSession,
  type ResumeResult,
  type StartResult,
} from './bgSessions.js';
import { configDirOf, isGitFolder, knownFolders, sameFolder } from './folders.js';
import { browseFolder, FolderError, resolveHomeFolder } from './folderBrowse.js';
import { searchAll } from './search.js';
import { MAX_QUERY, MIN_QUERY } from '../shared/search.js';
import { failResume, isResuming, startResume } from './resumeState.js';
import { openTerminal, type OpenTerminalResult, type TerminalTarget } from './openTerminal.js';
import { existingSessionFiles, listSessionFolder, readSessionFile, SessionFileError, type FileRoots } from './sessionFiles.js';
import { isAgentId, listSubagents, subagentEvents, subagentsDir } from './subagents.js';
import { readScreen, screenText } from './sessionScreen.js';
import { TerminalManager, TooManyTerminalsError, MAX_COLS, MAX_ROWS, MIN_COLS, MIN_ROWS, type CloseReason } from './terminal.js';
import { loadSecret } from '../core/secret.js';
import { sessionAttachmentsDir } from '../core/attachments.js';
import { claudeConfigDir } from '../core/registry.js';
import { createSuggestionCache, suggestReplies } from './suggestions.js';
import { repeatFilter } from '../core/logFile.js';
import { MAX_MESSAGE_BODY, MAX_MESSAGE_TEXT } from '../shared/limits.js';

export interface HubOptions {
  provider: Provider;
  token: string;
  port: number;
  staticDir: string;
  /**
   * The CHANGELOG.md shipped with the hub (plugin/dist/CHANGELOG.md, next to the bundle), served to the app's
   * "What's new". Absent: no entries.
   */
  changelogFile?: string;
  pollMs?: number;
  /** For tests: how long a poll may take before the stream moves on (default 10 s). */
  pollTimeoutMs?: number;
  log?: (msg: string) => void;
  /** For tests: the clock of the window pings. */
  now?: () => number;
  /** For tests: background sessions (spec 2026-11-24-background-sessions). Defaults: the real commands. */
  bg?: {
    listLive?: () => Promise<LiveList | null>;
    resume?: (reg: Registration) => Promise<ResumeResult>;
    type?: (id: string, text: string) => Promise<void>;
    start?: (s: NewSession) => Promise<StartResult>;
    /** Background sessions that no longer run (default: `claude agents --json --all`). */
    listStopped?: () => Promise<StoppedBackground[] | null>;
    /** Runs `claude stop|respawn|rm <bgId>` (default: manageBackground). */
    manage?: (action: BgAction, bgId: string, configDir: string | undefined) => Promise<ResumeResult>;
    /** Opens the system terminal running `claude attach <bgId>` (default: openTerminal). */
    openTerminal?: (t: TerminalTarget) => Promise<OpenTerminalResult>;
    /** Whether a folder exists (default: stat). */
    folderExists?: (p: string) => Promise<boolean>;
    /** Whether a folder is in a git repository (default: isGitFolder, files only). */
    isGitFolder?: (p: string) => Promise<boolean>;
    platform?: NodeJS.Platform;
    /** The home folder the folder browser and a new session are limited to (default: os.homedir()). */
    home?: string;
    /** The raw screen of a background session, `claude logs <bgId>` (default: readScreen). */
    screen?: (bgId: string, configDir?: string) => Promise<string>;
    /**
     * Terminal mode (spec 2026-12-03-terminal-mode): the open `claude attach` terminals, or a factory given the
     * secrets to mask (default: a TerminalManager).
     */
    terminals?: TerminalManager | ((secrets: () => string[]) => TerminalManager);
    /** How often an open terminal rechecks terminal mode and the secrets to mask (default: TERMINAL_WATCH_MS). */
    terminalWatchMs?: number;
  };
}

/** Terminal mode: how often an open terminal rechecks `/cc terminal off` and the keys to mask. */
const TERMINAL_WATCH_MS = 2000;

/** Every JSON body but a message's (MAX_MESSAGE_BODY, sized for the longest text in its worst encoding). */
const MAX_BODY = 64 * 1024;
const HEARTBEAT_MS = 15_000;
/** Terminal mode: the largest key input (a paste) and how many inputs a terminal takes per second. */
const MAX_TERMINAL_INPUT = 64 * 1024;
const MAX_TERMINAL_INPUTS_PER_S = 100;
const TERMINAL_RE = /^\/api\/sessions\/([^/]+)\/terminal(?:\/(stream|input|resize))?$/;
/**
 * An app page pings `/api/window` every WINDOW_PING_MS, hidden or not (a hidden page closes its stream).
 * Chrome throttles the timers of a hidden page to about once a minute, so a page counts as open while
 * its last ping is younger than WINDOW_FRESH_MS. A page that closes says so (keepalive POST on pagehide).
 */
export const WINDOW_FRESH_MS = 150_000;
const MAX_WINDOWS = 20;
const WINDOW_ID_RE = /^[0-9a-f]{32}$/;
const LANGS: Lang[] = ['en', 'pt-BR'];

const CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src blob:; object-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const FALLBACK_PAGE =
  '<!doctype html><html><head><meta charset="utf-8"><title>AI Chat Center</title></head><body><h1>UI not built</h1><p>Run the build to generate the web UI.</p></body></html>';

class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** A FolderError as an HTTP error (its message never carries a path). */
const FOLDER_STATUS = { invalid: 400, outside: 403, 'not-found': 404, denied: 403 } as const;
const folderHttpError = (e: FolderError, status: number = FOLDER_STATUS[e.code]) => new HttpError(status, e.message, `folder-${e.code}`);

/** A SessionFileError as an HTTP error (its message never carries a path). */
const FILE_STATUS = { invalid: 400, type: 415, outside: 403, 'not-found': 404, 'too-large': 413, denied: 403, private: 403 } as const;
const fileHttpError = (e: SessionFileError) => new HttpError(FILE_STATUS[e.code], e.message, `file-${e.code}`);

/** `claude --bg` refused the folder: it was never trusted in Claude Code ("Workspace not trusted"). */
export const isUntrustedError = (error: string) => /not trusted|trust (this|the) folder|trust dialog/i.test(error);

function tokenOk(given: string | null | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Reads at most `max` bytes: over that (declared or while streaming) the rest is discarded and it fails with 413. */
function readRawBody(req: http.IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > max) {
      req.resume();
      return reject(new HttpError(413, 'body too large'));
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c: Buffer) => {
      if (tooBig) return;
      size += c.length;
      if (size > max) {
        tooBig = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => (tooBig ? reject(new HttpError(413, 'body too large')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

async function readBody(req: http.IncomingMessage, max: number): Promise<string> {
  return (await readRawBody(req, max)).toString('utf8');
}

async function readJsonBody(req: http.IncomingMessage, max = MAX_BODY): Promise<unknown> {
  const ct = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') {
    req.resume();
    throw new HttpError(415, 'content-type must be application/json');
  }
  const raw = await readBody(req, max);
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}

/**
 * After a connect typed into a background session, how long another one for the same session is refused: the
 * session needs a few seconds to run /cc and register, and a second /cc typed meanwhile would only repeat it.
 */
export const CONNECT_COOLDOWN_MS = 15_000;

export async function createHub(
  opts: HubOptions,
): Promise<{ url: string; clients(): number; windows(): number; close(): Promise<void>; server: http.Server }> {
  const { provider, token, staticDir } = opts;
  const pollMs = opts.pollMs ?? 500;
  const log = opts.log ?? (() => {});
  let port = opts.port;

  const pairing = createPairing();
  // Quick reply suggestions (spec 2026-11-27-suggested-quick-replies): the transcripts of the sessions in the list.
  const suggestions = createSuggestionCache(async () =>
    suggestReplies(
      (await listRegistrations())
        .filter((r) => !isRemoved(r))
        .map((r) => ({ path: r.transcriptPath, keys: trustedKeys(r), projects: path.join(r.configDir ? path.resolve(r.configDir) : claudeConfigDir(), 'projects') })),
    ),
  );
  const listLive = opts.bg?.listLive ?? (() => queryLiveSessions());
  /** A failed `claude agents` lookup; `claude-missing` when the hub cannot find the command (the app says so). */
  const liveFailed = () =>
    (listLive as Partial<{ claudeMissing(): boolean }>).claudeMissing?.()
      ? new HttpError(503, 'claude not found on the PATH', 'claude-missing')
      : new HttpError(503, 'could not list running sessions');
  const resume = opts.bg?.resume ?? ((reg: Registration) => resumeInBackground(reg));
  const type = opts.bg?.type ?? ((id: string, text: string) => typeCommand(id, text));
  const start = opts.bg?.start ?? ((s: NewSession) => startInBackground(s));
  const openTerm = opts.bg?.openTerminal ?? ((t: TerminalTarget) => openTerminal(t));
  const listStopped = opts.bg?.listStopped ?? (() => queryStoppedBackground());
  const manage = opts.bg?.manage ?? ((a: BgAction, id: string, configDir: string | undefined) => manageBackground(a, id, configDir));
  /**
   * Background short ids with a stop, respawn or rm under way: one at a time each, whichever route asked (the
   * ⋮ menu of a session and the clean-up of stopped ones may name the same session).
   */
  const managing = new Set<string>();
  /**
   * Runs one `claude stop|respawn|rm`. A refusal becomes a 502 with a fixed message: claude's output may hold
   * paths of the home or the config, so it goes only to the hub log (security audit B4).
   */
  const runManage = async (action: BgAction, bgId: string, configDir: string | undefined) => {
    const key = `bg:${bgId}`;
    if (managing.has(key)) throw new HttpError(409, 'another action is under way', 'busy');
    managing.add(key);
    let r: ResumeResult;
    try {
      r = await manage(action, bgId, configDir);
    } catch (e) {
      r = { ok: false, error: (e as Error).message };
    } finally {
      managing.delete(key);
    }
    if (!r.ok) {
      log(`claude ${action} ${bgId} failed: ${redactAppSecrets(r.error)}`);
      throw new HttpError(502, `claude ${action} failed`, 'claude-failed');
    }
  };
  const isGit = opts.bg?.isGitFolder ?? isGitFolder;
  const bgPlatform = opts.bg?.platform ?? process.platform;
  const folders = async () => knownFolders(await listRegistrations(), await listLive(), opts.bg?.folderExists, isGit, bgPlatform);
  const screenOf = opts.bg?.screen ?? ((bgId: string, configDir?: string) => readScreen(bgId, { configDir, platform: bgPlatform }));
  // Terminal mode: the secrets masked on its screens, refreshed when a terminal opens and while one is open (a
  // key minted later, by any session, is masked as well).
  let terminalSecrets: string[] = [token];
  const refreshTerminalSecrets = async () => {
    const secret = await loadSecret({ tries: 1 });
    const keys = (await listRegistrations()).flatMap((r) => trustedKeys(r));
    const next = [token, ...keys, ...(secret.ok ? [secret.secret] : [])];
    if (next.join('\0') !== terminalSecrets.join('\0')) terminalSecrets = next;
  };
  const terminalsOpt = opts.bg?.terminals;
  const terminals =
    typeof terminalsOpt === 'function'
      ? terminalsOpt(() => terminalSecrets)
      : (terminalsOpt ?? new TerminalManager({ platform: bgPlatform, secrets: () => terminalSecrets, log }));
  /** While a terminal is open: `/cc terminal off` closes it, and new keys join the masked secrets. */
  let terminalWatch: ReturnType<typeof setInterval> | null = null;
  const stopTerminalWatch = () => {
    if (terminalWatch) clearInterval(terminalWatch);
    terminalWatch = null;
  };
  let watching = false;
  const watchTerminals = async () => {
    if (watching) return;
    watching = true;
    try {
      const open = terminals.openSessions();
      if (open.length === 0) return stopTerminalWatch();
      if (!(await loadConfig()).terminalMode) {
        for (const sid of open) terminals.close(sid, 'disabled');
        return stopTerminalWatch();
      }
      await refreshTerminalSecrets();
    } catch (e) {
      log(`terminal watch failed: ${(e as Error).message}`);
    } finally {
      watching = false;
    }
  };
  const startTerminalWatch = () => {
    if (terminalWatch) return;
    terminalWatch = setInterval(() => void watchTerminals(), opts.bg?.terminalWatchMs ?? TERMINAL_WATCH_MS);
    terminalWatch.unref?.();
  };
  /** Terminal inputs in the current second, per session (rate limit). */
  const terminalInputs = new Map<string, { at: number; n: number }>();
  /** Sessions with a command being typed: one at a time each. */
  const typing = new Set<string>();
  const now = opts.now ?? Date.now;
  /** Connect from the overview panel: background short id -> when it was last typed (see CONNECT_COOLDOWN_MS). */
  const connectTries = new Map<string, number>();
  /** App pages alive: page id -> last ping. Map keeps insertion order (oldest first). */
  const windows = new Map<string, number>();
  /** The last "show this session" request from /cc, for the open pages to pick up on their next ping. */
  let focus: { seq: number; sessionId: string } | null = null;
  const liveWindows = () => {
    const t = now();
    for (const [id, at] of windows) if (t - at >= WINDOW_FRESH_MS) windows.delete(id);
    return windows.size;
  };
  const clients = new Set<http.ServerResponse>();
  let pollTimer: NodeJS.Timeout | null = null;
  let heartbeat: NodeJS.Timeout | null = null;
  let closed = false;

  const publishPresence = () => {
    writePresence(clients.size).catch((e) => log(`presence write failed: ${(e as Error).message}`));
  };
  const fanOut = (c: ProviderChange) => {
    const frame = `event: ${c.type}\ndata: ${JSON.stringify(c)}\n\n`;
    for (const r of clients) r.write(frame);
  };
  let pollGen = 0;
  let inFlight: Promise<void> | null = null;
  const pollTimeoutMs = opts.pollTimeoutMs ?? 10_000;
  // A failing poll fails again twice a second: the same line is written once, then counted (logFile.ts).
  const pollLog = repeatFilter(log);
  const schedulePoll = (gen: number) => {
    pollTimer = setTimeout(async () => {
      if (gen !== pollGen) return;
      // Never overlap polls, even across generations: wait for any in-flight poll first.
      while (inFlight) {
        await inFlight;
        if (gen !== pollGen) return;
      }
      let changes: ProviderChange[] = [];
      let timer: NodeJS.Timeout | undefined;
      // One source of truth: the timeout wins only while the poll has not settled; then its result is late.
      let settled = false;
      let timedOut = false;
      try {
        const real = Promise.resolve().then(() => provider.poll());
        // A poll that outlives the timeout has already taken its changes from the provider: they are sent
        // when it ends (once: the timed-out path sends nothing). The next poll waits for this one (inFlight).
        const tracked: Promise<void> = real.then(
          (late) => {
            settled = true;
            if (!timedOut || closed || gen !== pollGen) return;
            pollLog(`late poll ended with ${late.length} change(s)`);
            for (const c of late) fanOut(c);
          },
          (e) => {
            settled = true;
            if (timedOut) pollLog(`late poll failed: ${(e as Error).message}`);
          },
        ).finally(() => {
          if (inFlight === tracked) inFlight = null;
        });
        inFlight = tracked;
        const timeout = new Promise<null>((resolve) => {
          timer = setTimeout(() => {
            if (settled) return;
            timedOut = true;
            resolve(null);
          }, pollTimeoutMs);
        });
        const r = await Promise.race([real, timeout]);
        if (timedOut) pollLog('poll timed out');
        else if (r) changes = r;
      } catch (e) {
        pollLog(`poll failed: ${(e as Error).message}`);
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (gen !== pollGen) return;
      for (const c of changes) fanOut(c);
      if (clients.size > 0 && !closed) schedulePoll(gen);
      else pollTimer = null;
    }, pollMs);
  };
  const startTimers = () => {
    if (pollTimer || heartbeat) return;
    schedulePoll(++pollGen);
    heartbeat = setInterval(() => {
      for (const r of clients) r.write(': heartbeat\n\n');
      publishPresence();
    }, HEARTBEAT_MS);
  };
  const stopTimers = () => {
    pollGen++;
    if (pollTimer) clearTimeout(pollTimer);
    if (heartbeat) clearInterval(heartbeat);
    pollTimer = heartbeat = null;
  };

  const sendJson = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  const serveStatic = async (req: http.IncomingMessage, res: http.ServerResponse, pathname: string) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 404, { error: 'not found' });
    let rel: string;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      return sendJson(res, 404, { error: 'not found' });
    }
    if (rel.includes('\0')) return sendJson(res, 404, { error: 'not found' });
    const root = path.resolve(staticDir);
    const target = path.resolve(root, '.' + path.sep + rel);
    if (target !== root && !target.startsWith(root + path.sep)) return sendJson(res, 404, { error: 'not found' });

    const send = async (file: string): Promise<boolean> => {
      try {
        const st = await fs.stat(file);
        if (!st.isFile()) return false;
        const data = await fs.readFile(file);
        const ext = path.extname(file).toLowerCase();
        const type = MIME[ext] ?? 'application/octet-stream';
        const headers: Record<string, string | number> = { 'Content-Type': type, 'Content-Length': data.length };
        if (ext === '.html') headers['Content-Security-Policy'] = CSP;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : data);
        return true;
      } catch {
        return false;
      }
    };

    let rootExists = true;
    try {
      rootExists = (await fs.stat(root)).isDirectory();
    } catch {
      rootExists = false;
    }
    const accepts = String(req.headers.accept ?? '').includes('text/html');
    const spaEligible = req.method === 'GET' && accepts && path.extname(pathname) === '';
    const isRoot = pathname === '/';
    if (!rootExists) {
      if (isRoot || spaEligible) {
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Security-Policy': CSP });
        return void res.end(FALLBACK_PAGE);
      }
      return sendJson(res, 404, { error: 'not found' });
    }
    if (target !== root && (await send(target))) return;
    if (isRoot || spaEligible) {
      if (await send(path.join(root, 'index.html'))) return;
    }
    sendJson(res, 404, { error: 'not found' });
  };

  const handleApi = async (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    if (p === '/api/health' && method === 'GET') {
      // Unauthenticated: reveals nothing but the version. With a challenge it proves knowledge of the
      // token, so ensureHub never hands the token URL to an impostor on this port. The proof binds the
      // port this server listens on: relayed through another port, it no longer verifies.
      const challenge = url.searchParams.get('challenge');
      if (challenge === null) return sendJson(res, 200, { ok: true, version: VERSION });
      if (!CHALLENGE_RE.test(challenge)) throw new HttpError(400, 'invalid challenge');
      const proof = healthProof(token, challenge, port, process.pid, VERSION);
      return sendJson(res, 200, { ok: true, version: VERSION, pid: process.pid, proof });
    }

    if (p === '/api/pair' && method === 'POST') {
      // Unauthenticated, like health, but behind the same Origin/Host check and body limit as every route:
      // trades a one-time code from /api/pair-code for the token (a window opened at #pair=<code>).
      const body = (await readJsonBody(req)) as { code?: unknown } | null;
      const code = body && typeof body === 'object' && !Array.isArray(body) ? body.code : undefined;
      if (typeof code !== 'string' || !pairing.redeem(code)) throw new HttpError(400, 'invalid code');
      return sendJson(res, 200, { token });
    }

    const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1];
    // EventSource cannot send headers: the two streams take the token from the query.
    const streamPath = p === '/api/stream' || /^\/api\/sessions\/[^/]+\/terminal\/stream$/.test(p);
    const given = streamPath ? (bearer ?? url.searchParams.get('token')) : bearer;
    if (!tokenOk(given, token)) return sendJson(res, 401, { error: 'unauthorized' });

    if (p === '/api/stream' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      clients.add(res);
      startTimers();
      publishPresence();
      res.on('close', () => {
        clients.delete(res);
        if (!closed) publishPresence();
        if (clients.size === 0) stopTimers();
      });
      return;
    }
    if (p === '/api/pair-code' && method === 'POST') {
      // /cc asks this before opening a window. With an app page already open, no window is needed: that
      // page is asked to show the session instead (`{live: true}`, no code), so only one window stays open.
      // The body is optional (older hooks send none).
      const json = String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json');
      const body = (json ? await readJsonBody(req) : (req.resume(), null)) as { sessionId?: unknown } | null;
      const sid = body && typeof body === 'object' && !Array.isArray(body) ? body.sessionId : undefined;
      if (liveWindows() > 0) {
        if (typeof sid === 'string') {
          try {
            assertSessionId(sid);
            focus = { seq: (focus?.seq ?? 0) + 1, sessionId: sid };
            // A visible page holds a stream: tell it now instead of at its next ping (up to 20 s later).
            for (const r of clients) r.write('event: focus\ndata: {}\n\n');
          } catch {
            /* no valid session to show: the open page stays as it is */
          }
        }
        return sendJson(res, 200, { live: true });
      }
      return sendJson(res, 200, { code: pairing.issue() });
    }
    if (p === '/api/window' && method === 'POST') {
      const body = (await readJsonBody(req)) as { id?: unknown; closing?: unknown } | null;
      const id = body && typeof body === 'object' && !Array.isArray(body) ? body.id : undefined;
      if (typeof id !== 'string' || !WINDOW_ID_RE.test(id)) throw new HttpError(400, 'invalid window id');
      windows.delete(id);
      if (body!.closing !== true) {
        liveWindows();
        while (windows.size >= MAX_WINDOWS) windows.delete(windows.keys().next().value as string);
        windows.set(id, now());
      }
      return sendJson(res, 200, { focus });
    }
    // Usually the list the last poll built: the app asks for it right after a poll said it changed.
    if (p === '/api/sessions' && method === 'GET') return sendJson(res, 200, await (provider.currentSessions ?? provider.listSessions).call(provider));
    if (p === '/api/folders' && method === 'GET') return sendJson(res, 200, { folders: await folders() });
    if (p === '/api/changelog' && method === 'GET') {
      // "What's new": the hub's own CHANGELOG.md (never the repo's). Missing: no entries; unreadable: a fixed error.
      if (!opts.changelogFile) return sendJson(res, 200, []);
      let text: string;
      try {
        text = await fs.readFile(opts.changelogFile, 'utf8');
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return sendJson(res, 200, []);
        log(`reading the changelog failed: ${(e as NodeJS.ErrnoException).code ?? 'error'}`);
        throw new HttpError(500, 'could not read the changelog', 'changelog-unreadable');
      }
      return sendJson(res, 200, parseChangelog(text));
    }
    if (p === '/api/folders/browse' && method === 'GET') {
      // The folder browser of the "+" dialog (spec 2026-11-25-any-folder): subfolders only, inside the home folder.
      const at = url.searchParams.get('path');
      try {
        return sendJson(res, 200, await browseFolder(at === null || at === '' ? undefined : at, { home: opts.bg?.home, hidden: url.searchParams.get('hidden') === '1' }));
      } catch (e) {
        if (e instanceof FolderError) throw folderHttpError(e);
        throw e;
      }
    }
    if (p === '/api/search' && method === 'GET') {
      const q = (url.searchParams.get('q') ?? '').trim();
      if (q.length < MIN_QUERY || q.length > MAX_QUERY) throw new HttpError(400, 'invalid query');
      return sendJson(res, 200, { hits: await searchAll(provider, q) });
    }
    if (p === '/api/quick-replies/suggestions' && method === 'GET') return sendJson(res, 200, { suggestions: await suggestions.get() });
    if (p === '/api/sessions' && method === 'POST') {
      // A new background session that connects at once (spec 2026-11-25-app-batch): in a known folder, or in
      // any folder inside the home folder (spec 2026-11-25-any-folder).
      const body = (await readJsonBody(req)) as Record<string, unknown> | null;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid body');
      const { cwd, name, model, effort, worktree } = body;
      const opt = (v: unknown) => v === undefined || v === null || v === '';
      if (typeof cwd !== 'string') throw new HttpError(400, 'invalid folder');
      if (!opt(name) && !isSessionName(name)) throw new HttpError(400, 'invalid name');
      if (!opt(model) && !isModel(model)) throw new HttpError(400, 'invalid model');
      if (!opt(effort) && !isEffort(effort)) throw new HttpError(400, 'invalid effort');
      if (!opt(worktree) && !isWorktreeName(worktree)) throw new HttpError(400, 'invalid worktree name');
      let dir = cwd;
      if (!(await folders()).some((f) => sameFolder(f.cwd, cwd, bgPlatform))) {
        try {
          dir = await resolveHomeFolder(cwd, opts.bg?.home);
        } catch (e) {
          if (e instanceof FolderError) throw folderHttpError(e, 400);
          throw e;
        }
      }
      // An isolated session (idea 8): `claude --worktree` needs a git repository.
      if (!opt(worktree) && !(await isGit(dir).catch(() => false))) throw new HttpError(400, 'not a git folder', 'not-git');
      const r = await start({
        cwd: dir,
        name: opt(name) ? undefined : (name as string),
        ...(opt(worktree) ? {} : { worktree: worktree as string }),
        model: opt(model) ? undefined : (model as string),
        effort: opt(effort) ? undefined : (effort as NewSession['effort']),
        // A folder with no earlier session gets undefined: the default config dir, never passed explicitly
        // (see configDirFor, fix 291854c).
        configDir: configDirOf(await listRegistrations(), dir, bgPlatform),
      });
      if (!r.ok) {
        log(`new session in ${dir} failed: ${r.error}`);
        return sendJson(res, 502, isUntrustedError(r.error) ? { error: r.error, code: 'untrusted' } : { error: r.error });
      }
      fanOut({ type: 'sessions' });
      return sendJson(res, 201, { ok: true, bgId: r.bgId });
    }
    if (p === '/api/config' && method === 'GET') {
      // `terminal`: whether the app may offer terminal mode (spec 2026-12-03-terminal-mode): on and not Windows.
      // `platform`: the app hides the session screen, the commands and "Connect", which Windows does not have yet.
      const c = await loadConfig();
      return sendJson(res, 200, { ...c, terminal: c.terminalMode && bgPlatform !== 'win32', platform: bgPlatform });
    }
    if (p === '/api/config' && method === 'PUT') {
      const body = (await readJsonBody(req)) as { language?: unknown } | null;
      if (!body || typeof body !== 'object' || !LANGS.includes(body.language as Lang)) throw new HttpError(400, 'invalid language');
      await saveConfig({ language: body.language as Lang });
      return sendJson(res, 200, { language: body.language });
    }
    if (p === '/api/window-size' && method === 'PUT') {
      // The app window reports its size after a resize (spec 2026-11-26-window-size); the next window opens with it.
      const windowSize = normalizeWindowSize(await readJsonBody(req));
      if (!windowSize) throw new HttpError(400, 'invalid window size');
      await saveConfig({ windowSize });
      return sendJson(res, 200, { windowSize });
    }
    if (p === '/api/background/stopped' && method === 'GET') {
      // Background sessions Claude Code lists that no longer run: the app offers to remove them (claude rm).
      const list = await listStopped();
      if (list === null) throw new HttpError(503, 'could not list background sessions');
      return sendJson(res, 200, { sessions: list });
    }
    const bgConnect = /^\/api\/background\/([^/]+)\/connect$/.exec(p);
    if (bgConnect && method === 'POST') {
      // Connects a running background session that never ran /cc (spec 2026-12-02-overview-panel): types the
      // fixed RESUME_PROMPT (a bare /cc, never text from the request) through `claude attach`.
      req.resume();
      const id = bgConnect[1];
      if (!isBgId(id)) throw new HttpError(400, 'invalid background session id');
      if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet');
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.kind === 'background' && x.bgId === id);
      if (!l) throw new HttpError(404, 'no such background session');
      try {
        assertSessionId(l.sessionId);
      } catch {
        throw new HttpError(404, 'no such background session');
      }
      const reg = await getRegistration(l.sessionId);
      if (reg && isActive(reg)) throw new HttpError(409, 'already connected', 'already-connected');
      // Typed through a second attach, /cc would land in whatever is half-typed in the open terminal.
      if (terminals.isOpen(id)) throw new HttpError(409, 'a terminal is open', 'terminal-open');
      // Only at a free prompt: not mid-turn and not on a permission or question dialog (typed text would answer
      // it). `blocked` with status idle is a turn that ended asking something: the prompt is free.
      if (l.status !== 'idle') throw new HttpError(409, 'session is busy', 'busy');
      const key = `bg:${id}`;
      const last = connectTries.get(id);
      if (typing.has(key) || (last !== undefined && now() - last < CONNECT_COOLDOWN_MS)) throw new HttpError(429, 'connect already under way', 'connecting');
      for (const [k, at] of connectTries) if (now() - at >= CONNECT_COOLDOWN_MS) connectTries.delete(k);
      typing.add(key);
      connectTries.set(id, now());
      try {
        await type(id, RESUME_PROMPT);
      } catch (e) {
        connectTries.delete(id);
        if (e instanceof CommandUnsupportedError) throw new HttpError(501, 'not available on Windows yet');
        log(`connect of ${id} failed: ${redactAppSecrets((e as Error).message)}`);
        throw new HttpError(502, 'could not type the command', 'type-failed');
      } finally {
        typing.delete(key);
      }
      return sendJson(res, 200, { ok: true });
    }
    const bgRm = /^\/api\/background\/([^/]+)\/rm$/.exec(p);
    if (bgRm && method === 'POST') {
      req.resume();
      const id = bgRm[1];
      if (!isBgId(id)) throw new HttpError(400, 'invalid background session id');
      // Only a session that no longer runs: a running one is removed from its own ⋮ menu, after a confirmation.
      const list = await listStopped();
      if (list === null) throw new HttpError(503, 'could not list background sessions');
      const s = list.find((x) => x.bgId === id);
      if (!s) throw new HttpError(409, 'not a stopped background session', 'not-stopped');
      await runManage('rm', id, undefined);
      let reg: Registration | null = null;
      try {
        assertSessionId(s.sessionId);
        reg = await getRegistration(s.sessionId);
      } catch {
        reg = null;
      }
      // A conversation that runs again with the same session id (resumed) keeps its registration: only the
      // stopped entry of Claude Code was removed.
      if (reg && !isRemoved(reg) && !isActive(reg)) await markRemoved(s.sessionId);
      fanOut({ type: 'sessions' });
      return sendJson(res, 200, { ok: true });
    }
    const bgRespawn = /^\/api\/background\/([^/]+)\/respawn$/.exec(p);
    if (bgRespawn && method === 'POST') {
      // Brings back a background session Claude Code keeps stopped at "Needs input" (no process): `claude
      // respawn` restarts it on the same conversation, at its free prompt, where Connect can type /cc. Only that
      // state: the app never restarts a session that finished or was stopped.
      req.resume();
      const id = bgRespawn[1];
      if (!isBgId(id)) throw new HttpError(400, 'invalid background session id');
      const list = await listStopped();
      if (list === null) throw new HttpError(503, 'could not list background sessions');
      if (!list.some((x) => x.bgId === id && x.state === 'blocked')) {
        throw new HttpError(409, 'not a background session stopped at Needs input', 'not-parked');
      }
      await runManage('respawn', id, undefined);
      // The restarted process shows up in `claude agents` a few seconds later: look for it often till then.
      provider.expectLiveChange?.();
      fanOut({ type: 'sessions' });
      return sendJson(res, 200, { ok: true });
    }
    const term = TERMINAL_RE.exec(p);
    if (term) return handleTerminal(req, res, url, term[1], term[2], method);
    // The side panel (spec 2026-11-26-side-panel): read-only views of a session's files, subagents and screen.
    const sp = /^\/api\/sessions\/([^/]+)\/(file|files\/exists|files\/list|subagents|subagents\/([^/]+)\/events|screen)$/.exec(p);
    if (sp) {
      let sid: string;
      try {
        sid = decodeURIComponent(sp[1]);
        assertSessionId(sid);
      } catch {
        req.resume();
        throw new HttpError(404, 'not found');
      }
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) {
        req.resume();
        throw new HttpError(404, 'no such session');
      }
      // A session in `~` must not open the home's dot folders (credentials, the app's keys); the app's own
      // attachments are exempt from that rule.
      const attachments = sessionAttachmentsDir(sid);
      const roots: FileRoots = { base: reg.cwd, roots: [reg.cwd, attachments], home: opts.bg?.home ?? os.homedir(), open: [attachments] };
      if (sp[2] === 'file' && method === 'GET') {
        try {
          const f = await readSessionFile(url.searchParams.get('path') ?? '', roots);
          res.writeHead(200, {
            'Content-Type': f.type,
            'Content-Length': f.data.length,
            'Content-Security-Policy': "default-src 'none'; sandbox",
          });
          return void res.end(f.data);
        } catch (e) {
          if (e instanceof SessionFileError) throw fileHttpError(e);
          throw e;
        }
      }
      if (sp[2] === 'files/list' && method === 'GET') {
        // The file explorer: one folder of the session folder (never the attachments), same rules as `file`.
        try {
          return sendJson(res, 200, await listSessionFolder(url.searchParams.get('path') ?? '', roots));
        } catch (e) {
          if (e instanceof SessionFileError) throw fileHttpError(e);
          throw e;
        }
      }
      if (sp[2] === 'files/exists' && method === 'POST') {
        const body = (await readJsonBody(req)) as { paths?: unknown } | null;
        if (!body || typeof body !== 'object' || !Array.isArray(body.paths)) throw new HttpError(400, 'invalid body');
        return sendJson(res, 200, { exists: await existingSessionFiles(body.paths, roots) });
      }
      if (sp[2] === 'screen' && method === 'GET') {
        // The terminal screen of a background session, cleaned of the app link, the token and the keys.
        if (!isActive(reg)) throw new HttpError(409, 'session is disconnected', 'session-disconnected');
        if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet');
        const live = await listLive();
        if (live === null) throw liveFailed();
        const l = live.find((x) => x.sessionId === sid);
        if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(409, 'not a background session', 'not-background');
        let raw: string;
        try {
          raw = await screenOf(l.bgId, reg.configDir);
        } catch (e) {
          log(`screen of ${sid} failed: ${(e as Error).message}`);
          throw new HttpError(502, 'could not read the session screen');
        }
        const secret = await loadSecret({ tries: 1 });
        const secrets = [token, ...trustedKeys(reg), ...(secret.ok ? [secret.secret] : [])];
        return sendJson(res, 200, { text: await screenText(raw, secrets) });
      }
      if (sp[2] === 'subagents' && method === 'GET') {
        return sendJson(res, 200, { subagents: await listSubagents(subagentsDir(reg.transcriptPath, sid), { now }) });
      }
      if (sp[3] !== undefined && method === 'GET') {
        let id: string;
        try {
          id = decodeURIComponent(sp[3]);
        } catch {
          throw new HttpError(404, 'not found');
        }
        if (!isAgentId(id)) throw new HttpError(404, 'not found');
        const events = await subagentEvents(subagentsDir(reg.transcriptPath, sid), id);
        if (!events) throw new HttpError(404, 'no such subagent');
        return sendJson(res, 200, events);
      }
      req.resume();
      throw new HttpError(404, 'not found');
    }
    // A queued app message (spec 2026-12-01-queue-edit): POST edit|cancel|restore, PUT the edited text; POST now
    // (spec 2026-12-02-send-now).
    const qm = /^\/api\/sessions\/([^/]+)\/messages\/([^/]+?)(?:\/(edit|cancel|restore|now))?$/.exec(p);
    if (qm) {
      let sid: string;
      let id: string;
      try {
        sid = decodeURIComponent(qm[1]);
        id = decodeURIComponent(qm[2]);
        assertSessionId(sid);
      } catch {
        req.resume();
        throw new HttpError(404, 'not found');
      }
      if (!isMessageId(id)) {
        req.resume();
        throw new HttpError(404, 'not found');
      }
      const action = qm[3];
      const gone = (r: { ok: true } | { ok: false; reason: string }, code: string) => {
        if (r.ok) return;
        if (r.reason === 'editing') throw new HttpError(409, 'in edit', 'editing');
        throw new HttpError(409, code === 'already-delivered' ? 'already delivered' : 'not in edit', code);
      };
      if (action !== undefined && method === 'POST') {
        req.resume();
        if (action === 'edit' && provider.editQueued) {
          const r = await provider.editQueued(sid, id);
          gone(r, 'already-delivered');
          return sendJson(res, 200, r.ok ? { id, text: r.value.text, createdAt: r.value.createdAt } : {});
        }
        if (action === 'cancel' && provider.cancelQueued) {
          gone(await provider.cancelQueued(sid, id), 'already-delivered');
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'restore' && provider.restoreQueued) {
          gone(await provider.restoreQueued(sid, id), 'not-editing');
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'now' && provider.sendQueuedNow) {
          gone(await provider.sendQueuedNow(sid, id), 'already-delivered');
          return sendJson(res, 200, { ok: true });
        }
      }
      if (action === undefined && method === 'PUT' && provider.resendQueued) {
        const body = (await readJsonBody(req, MAX_MESSAGE_BODY)) as { text?: unknown; now?: unknown } | null;
        const text = body && typeof body === 'object' ? body.text : undefined;
        if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_MESSAGE_TEXT) throw new HttpError(400, 'invalid text');
        const now = Boolean(body && typeof body === 'object' && body.now === true);
        gone(await (now ? provider.resendQueued(sid, id, text, { now }) : provider.resendQueued(sid, id, text)), 'not-editing');
        return sendJson(res, 202, { id });
      }
      req.resume();
      throw new HttpError(404, 'not found');
    }
    const m = /^\/api\/sessions\/([^/]+)\/(events|messages|name|pin|disconnect|remove|resume|command|open-terminal|stop|respawn|rm|background|background-image|attachments|questions\/([^/]+))$/.exec(p);
    if (m) {
      let sid: string;
      try {
        sid = decodeURIComponent(m[1]);
      } catch {
        throw new HttpError(404, 'not found');
      }
      try {
        assertSessionId(sid);
      } catch {
        throw new HttpError(404, 'not found');
      }
      if (m[3] !== undefined && method === 'POST') {
        let toolUseId: string;
        try {
          toolUseId = decodeURIComponent(m[3]);
          assertToolUseId(toolUseId);
        } catch {
          req.resume();
          throw new HttpError(400, 'invalid tool use id');
        }
        if (!(await loadConfig()).answersFromApp) {
          req.resume();
          throw new HttpError(403, 'answers from the app are off');
        }
        const body = (await readJsonBody(req)) as { answers?: unknown; release?: unknown } | null;
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid body');
        const hasRelease = Object.hasOwn(body, 'release');
        const hasAnswers = Object.hasOwn(body, 'answers');
        if (hasRelease === hasAnswers) throw new HttpError(400, 'invalid body');
        // A pending question of a session that is no longer connected is stale: nothing will read the answer.
        const reg = await getRegistration(sid);
        if (!reg || !isActive(reg)) throw new HttpError(404, 'no such pending question');
        const pending = await getPending(sid);
        let answer: AnswerFile;
        if (hasRelease) {
          if (body.release !== true) throw new HttpError(400, 'invalid body');
          if (!pending || pending.toolUseId !== toolUseId) throw new HttpError(404, 'no such pending question');
          answer = { release: true };
        } else {
          if (!pending || pending.toolUseId !== toolUseId) throw new HttpError(404, 'no such pending question');
          const answers = validAnswers(pending.questions, body.answers);
          if (!answers) throw new HttpError(400, 'invalid answers');
          answer = { answers };
        }
        const r = await writeAnswer(sid, toolUseId, answer);
        if (r === 'not-found') throw new HttpError(404, 'no such pending question');
        if (r === 'conflict') throw new HttpError(409, 'already answered');
        return sendJson(res, 202, { ok: true });
      }
      if (m[2] === 'name' && method === 'PUT') {
        const body = (await readJsonBody(req)) as { name?: unknown } | null;
        const name = body && typeof body === 'object' && !Array.isArray(body) ? validDisplayName(body.name) : null;
        if (name === null) throw new HttpError(400, 'invalid name');
        const reg = await getRegistration(sid);
        if (!reg) throw new HttpError(404, 'no such session');
        await setDisplayName(sid, name);
        let shown = name;
        if (!shown) shown = (await provider.listSessions()).connected.find((s) => s.sessionId === sid)?.name ?? path.basename(reg.cwd);
        return sendJson(res, 200, { name: shown });
      }
      if (m[2] === 'pin' && method === 'PUT') {
        const body = (await readJsonBody(req)) as { pinned?: unknown } | null;
        if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.pinned !== 'boolean') throw new HttpError(400, 'invalid body');
        if (!(await getRegistration(sid))) throw new HttpError(404, 'no such session');
        await setPinned(sid, body.pinned);
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { pinned: body.pinned });
      }
      if (m[2] === 'disconnect' && method === 'POST') {
        // Like /cc off, from the app: the session keeps running in the terminal and stays in the list.
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg) throw new HttpError(404, 'no such session');
        if (!isActive(reg)) throw new HttpError(409, 'already disconnected');
        await markDisconnected(sid, 'off');
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === 'remove' && method === 'POST') {
        // Takes the session out of the app (spec 2026-11-24-chat-menu-remove): an active one is disconnected.
        req.resume();
        if (!(await markRemoved(sid))) throw new HttpError(404, 'no such session');
        // Every open page drops it now, not at the next poll.
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === 'resume' && method === 'POST') {
        // Resumes an ended session in the background, reconnected by a /cc (spec 2026-11-24-background-sessions).
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
        if (isActive(reg)) throw new HttpError(409, 'session is connected');
        if (isResuming(sid)) throw new HttpError(409, 'already resuming');
        // A session left with /cc off (or replaced by /clear) may still run in its terminal: two copies of
        // one conversation must never run. A failed lookup refuses rather than guess.
        const live = await listLive();
        if (live === null) throw liveFailed();
        if (live.some((l) => l.sessionId === sid)) throw new HttpError(409, 'session is still running');
        startResume(sid, now());
        fanOut({ type: 'sessions' });
        void resume(reg)
          .then((r) => {
            if (!r.ok) {
              log(`resume of ${sid} failed: ${r.error}`);
              failResume(sid, r.error, now());
              fanOut({ type: 'sessions' });
            }
          })
          .catch((e) => {
            failResume(sid, (e as Error).message, now());
            fanOut({ type: 'sessions' });
          });
        return sendJson(res, 202, { ok: true });
      }
      if (m[2] === 'command' && method === 'POST') {
        // Types a slash command into a background session through `claude attach` (same spec).
        const body = (await readJsonBody(req)) as { text?: unknown } | null;
        const text = body && typeof body === 'object' && !Array.isArray(body) ? body.text : undefined;
        if (!isValidCommand(text)) throw new HttpError(400, 'invalid command');
        // The /cc settings (answers, window, usage) and /cc off change only from a command typed in the terminal:
        // typed by the app through `claude attach`, `answers on` would let the app grant itself the right to
        // answer confirmations. A bare /cc (reconnect) is fine.
        const cc = isCcCommand(text);
        if (cc !== null && cc !== 'on') throw new HttpError(403, '/cc settings change only in the terminal');
        const reg = await getRegistration(sid);
        if (!reg || !isActive(reg)) throw new HttpError(404, 'no such session');
        if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet');
        const live = await listLive();
        if (live === null) throw liveFailed();
        const l = live.find((x) => x.sessionId === sid);
        if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(404, 'not a background session');
        if (terminals.isOpen(l.bgId)) throw new HttpError(409, 'a terminal is open', 'terminal-open');
        // Same rule as the session list (provider): `claude agents` says busy while a background task runs
        // after the turn ended; only the hub's turn marker makes it a running turn. Waiting stays busy.
        const turnOn = l.status === 'busy' ? await isBusy(sid) : l.status !== 'idle';
        if (turnOn || typing.has(sid)) throw new HttpError(409, 'session is busy');
        typing.add(sid);
        try {
          await type(l.bgId, text);
        } catch (e) {
          if (e instanceof CommandUnsupportedError) throw new HttpError(501, 'not available on Windows yet');
          log(`command for ${sid} failed: ${(e as Error).message}`);
          throw new HttpError(502, 'could not type the command');
        } finally {
          typing.delete(sid);
        }
        return sendJson(res, 200, { ok: true });
      }
      if ((m[2] === 'stop' || m[2] === 'respawn' || m[2] === 'rm') && method === 'POST') {
        // claude stop | respawn | rm on a background session (spec 2026-11-26-stop-respawn-rm). The app asks
        // to confirm stop and rm first.
        req.resume();
        const action: BgAction = m[2];
        const reg = await getRegistration(sid);
        if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
        let bgId: string | undefined;
        if (isActive(reg)) {
          const live = await listLive();
          if (live === null) throw liveFailed();
          const l = live.find((x) => x.sessionId === sid);
          if (l && l.kind === 'background' && l.bgId) bgId = l.bgId;
          else if (action !== 'rm' || l) throw new HttpError(409, 'not a background session', 'not-background');
        } else if (action !== 'rm') throw new HttpError(409, 'session is disconnected', 'session-disconnected');
        if (!bgId) {
          // rm also takes an ended session, while Claude Code still lists it (stopped or finished).
          const stopped = await listStopped();
          if (stopped === null) throw new HttpError(503, 'could not list background sessions');
          bgId = stopped.find((x) => x.sessionId === sid)?.bgId;
          if (!bgId) throw new HttpError(409, 'not a background session', 'not-background');
        }
        await runManage(action, bgId, reg.configDir);
        if (action === 'stop') await markDisconnected(sid, 'exited');
        else if (action === 'rm') await markRemoved(sid);
        // The restarted process comes back with the same session id: its waiter re-registers the new pid.
        else provider.expectRestart?.(sid);
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === 'open-terminal' && method === 'POST') {
        // Opens the system terminal on a background session: `claude attach <bgId>` in its folder.
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
        if (!isActive(reg)) throw new HttpError(409, 'session is disconnected', 'session-disconnected');
        const live = await listLive();
        if (live === null) throw liveFailed();
        const l = live.find((x) => x.sessionId === sid);
        if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(409, 'not a background session', 'not-background');
        let r: OpenTerminalResult;
        try {
          r = await openTerm({ bgId: l.bgId, cwd: reg.cwd, configDir: reg.configDir });
        } catch (e) {
          r = { ok: false, code: 'spawn-failed', error: (e as Error).message };
        }
        if (!r.ok) {
          log(`open terminal for ${sid} failed: ${r.error}`);
          if (r.code === 'folder-missing') throw new HttpError(409, 'the session folder no longer exists', 'folder-missing');
          throw new HttpError(502, r.code === 'no-terminal' ? 'no terminal program found' : 'could not open a terminal', r.code);
        }
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === 'background' && method === 'PUT') {
        // Preset ids only (never CSS from the client); null clears. Images come by the upload route below.
        const v = validBackgroundPreset(await readJsonBody(req));
        if (!v.ok) throw new HttpError(400, 'invalid background');
        if (!(await getRegistration(sid))) throw new HttpError(404, 'no such session');
        await setBackground(sid, v.value);
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { background: v.value });
      }
      if (m[2] === 'background-image' && method === 'POST') {
        if (!(await getRegistration(sid))) {
          req.resume();
          throw new HttpError(404, 'no such session');
        }
        const data = await readRawBody(req, BACKGROUND_IMAGE_MAX);
        const background = await saveBackgroundImage(sid, data); // the format comes from the bytes, not the headers
        if (!background) throw new HttpError(415, 'png, jpeg, webp or gif only');
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { background });
      }
      if (m[2] === 'background-image' && method === 'GET') {
        const img = await readBackgroundImage(sid);
        if (!img) throw new HttpError(404, 'no background image');
        res.writeHead(200, { 'Content-Type': img.type, 'Content-Length': img.data.length });
        return void res.end(img.data);
      }
      if (m[2] === 'attachments' && method === 'POST') {
        // Raw body (any Content-Type), file name URI-encoded in X-File-Name. Only for a connected session:
        // the file is meant for its next message. Never logs the content.
        const reg = await getRegistration(sid);
        if (!reg) {
          req.resume();
          throw new HttpError(404, 'no such session');
        }
        if (!isActive(reg)) {
          req.resume();
          throw new SessionDisconnectedError(sid);
        }
        try {
          assertSameProtocol(reg); // a send to it would be refused: do not leave the file behind
        } catch (e) {
          req.resume();
          throw e;
        }
        const rawName = req.headers['x-file-name'];
        let name: string;
        try {
          if (typeof rawName !== 'string' || rawName === '') throw new Error('missing');
          name = decodeURIComponent(rawName);
        } catch {
          req.resume();
          throw new HttpError(400, 'invalid file name');
        }
        const declared = Number(req.headers['content-length']);
        if (Number.isFinite(declared) && declared > MAX_ATTACHMENT_BYTES) {
          req.resume();
          throw new HttpError(413, 'file too large');
        }
        try {
          const stored = await storeAttachment(sid, name, req, MAX_ATTACHMENT_BYTES);
          return sendJson(res, 200, { path: stored });
        } catch (e) {
          if (e instanceof AttachmentTooLargeError) throw new HttpError(413, 'file too large');
          throw e;
        }
      }
      if (m[2] === 'events' && method === 'GET') return sendJson(res, 200, await provider.events(sid));
      if (m[2] === 'messages' && method === 'POST') {
        const body = (await readJsonBody(req, MAX_MESSAGE_BODY)) as { text?: unknown; now?: unknown } | null;
        const text = body && typeof body === 'object' ? body.text : undefined;
        if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_MESSAGE_TEXT) throw new HttpError(400, 'invalid text');
        // `now: true` (spec 2026-12-02-send-now): delivered into the running turn, not at its end.
        const now = Boolean(body && typeof body === 'object' && body.now === true);
        const { id } = await (now ? provider.send(sid, text, { now }) : provider.send(sid, text));
        return sendJson(res, 202, { id });
      }
    }
    sendJson(res, 404, { error: 'not found' });
  };

  /**
   * Terminal mode (spec 2026-12-03-terminal-mode). Opening needs terminal mode on (set only by /cc terminal on),
   * not Windows, a connected session that runs in the background. Everything after that needs the ticket the
   * open returned, bound to the session and to this hub run, on top of the token.
   */
  const handleTerminal = async (req: http.IncomingMessage, res: http.ServerResponse, url: URL, rawSid: string, sub: string | undefined, method: string) => {
    let sid: string;
    try {
      sid = decodeURIComponent(rawSid);
      assertSessionId(sid);
    } catch {
      req.resume();
      throw new HttpError(404, 'not found');
    }
    const noContent = () => {
      res.writeHead(204);
      res.end();
    };
    if (sub === undefined && method === 'POST') {
      const body = (await readJsonBody(req)) as { cols?: unknown; rows?: unknown } | null;
      const cols = body && typeof body === 'object' ? body.cols : undefined;
      const rows = body && typeof body === 'object' ? body.rows : undefined;
      if (!Number.isInteger(cols) || !Number.isInteger(rows)) throw new HttpError(400, 'invalid size');
      if (!(await loadConfig()).terminalMode) throw new HttpError(403, 'terminal mode is off', 'terminal-off');
      if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet');
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
      if (!isActive(reg)) throw new HttpError(409, 'session is disconnected', 'session-disconnected');
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(409, 'not a background session', 'not-background');
      await refreshTerminalSecrets();
      // The app is typing a command (or Connect's /cc) through its own attach: keys from the terminal would land
      // in the middle of it. Checked right before the open, with no await in between.
      if (typing.has(sid) || typing.has(`bg:${l.bgId}`)) throw new HttpError(409, 'a command is being typed', 'command-typing');
      try {
        const opened = terminals.open(sid, l.bgId, cols as number, rows as number, reg.configDir);
        startTerminalWatch();
        return sendJson(res, 200, opened);
      } catch (e) {
        if (e instanceof TooManyTerminalsError) throw new HttpError(429, 'too many open terminals', 'too-many-terminals');
        throw e;
      }
    }
    const ticket = sub === 'stream' ? url.searchParams.get('ticket') : req.headers['x-terminal-ticket'];
    if (typeof ticket !== 'string' || !terminals.ticketOk(sid, ticket)) {
      req.resume();
      throw new HttpError(403, 'invalid terminal ticket');
    }
    if (sub === 'stream' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      const send = (event: string, data: unknown) => {
        if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const lease = url.searchParams.get('lease') ?? undefined;
      const off = terminals.subscribe(sid, {
        frame: (d) => send('frame', d),
        notice: (code) => send('notice', { code }),
        closed: (reason: CloseReason) => {
          send('closed', { reason });
          res.end();
        },
      }, lease);
      res.on('close', off);
      return;
    }
    if (sub === 'input' && method === 'POST') {
      const t = now();
      const rate = terminalInputs.get(sid);
      if (rate && t - rate.at < 1000) {
        if (++rate.n > MAX_TERMINAL_INPUTS_PER_S) {
          req.resume();
          throw new HttpError(429, 'too many inputs');
        }
      } else terminalInputs.set(sid, { at: t, n: 1 });
      const data = (await readRawBody(req, MAX_TERMINAL_INPUT)).toString('utf8');
      // The attach is not reading fast enough (its pipe is full): refused whole, the app sends the same keys again.
      if (!terminals.input(sid, data)) throw new HttpError(429, 'the terminal is not keeping up', 'terminal-busy');
      return noContent();
    }
    if (sub === 'resize' && method === 'POST') {
      const body = (await readJsonBody(req)) as { cols?: unknown; rows?: unknown } | null;
      const cols = body && typeof body === 'object' ? body.cols : undefined;
      const rows = body && typeof body === 'object' ? body.rows : undefined;
      if (!Number.isInteger(cols) || !Number.isInteger(rows)) throw new HttpError(400, 'invalid size');
      terminals.resize(sid, Math.min(MAX_COLS, Math.max(MIN_COLS, cols as number)), Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows as number)));
      return noContent();
    }
    if (sub === undefined && method === 'DELETE') {
      req.resume();
      // Releases only this view's lease: another view (tab, or the one that just replaced it) keeps the terminal.
      const lease = req.headers['x-terminal-lease'];
      if (typeof lease !== 'string' || !/^[0-9a-f]{32}$/.test(lease)) throw new HttpError(400, 'invalid lease');
      terminals.leave(sid, lease);
      return noContent();
    }
    req.resume();
    throw new HttpError(404, 'not found');
  };

  const server = http.createServer(async (req, res) => {
    const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const allowedOrigins = allowedHosts.map((h) => `http://${h}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const rawUrl = req.url ?? '';
      let url: URL;
      try {
        if (!rawUrl.startsWith('/')) throw new Error('bad url');
        url = new URL(rawUrl, `http://127.0.0.1:${port}`);
      } catch {
        return sendJson(res, 400, { error: 'bad request' });
      }
      const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
      if (isApi) res.setHeader('Cache-Control', 'no-store');

      const origin = req.headers.origin;
      if (!allowedHosts.includes(String(req.headers.host ?? '')) || (origin !== undefined && !allowedOrigins.includes(origin))) {
        return sendJson(res, 403, { error: 'forbidden' });
      }
      if (isApi) {
        // A request that may change something (rename, pin, send, resume...): the next GET /api/sessions
        // builds the list anew, after the change, instead of answering with the last poll's.
        const changes = req.method !== 'GET' && req.method !== 'HEAD';
        if (changes) provider.invalidateSessions?.();
        try {
          await handleApi(req, res, url);
        } finally {
          if (changes) provider.invalidateSessions?.();
        }
      } else await serveStatic(req, res, url.pathname);
    } catch (e) {
      if (res.headersSent) return void res.end();
      if (e instanceof HttpError) return sendJson(res, e.status, e.code ? { error: e.message, code: e.code } : { error: e.message });
      if (e instanceof SessionDisconnectedError) return sendJson(res, 409, { error: 'session disconnected', code: 'session-disconnected' });
      if (e instanceof SessionProtocolError) {
        return sendJson(res, 409, { error: `session runs ${e.direction === 'older' ? 'an older' : 'a newer'} version`, code: `session-${e.direction}-version` });
      }
      log(`request failed: ${(e as Error).stack ?? (e as Error).message}`.split(token).join('[redacted]'));
      sendJson(res, 500, { error: 'internal error' });
    }
  });

  // Node 18.0–18.1 have no server.closeAllConnections (added in 18.2): close() keeps the open keep-alive and
  // event-stream sockets ourselves, so stopping the hub never waits on them.
  const sockets = new Set<import('node:net').Socket>();
  server.on('connection', (s) => {
    sockets.add(s);
    s.once('close', () => sockets.delete(s));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  port = (server.address() as AddressInfo).port;
  // After listen, an error emitted on the server (EMFILE on accept, say) must not crash the hub: log it
  // and keep serving.
  server.on('error', (e: NodeJS.ErrnoException) => log(`server error: ${e.code ?? ''} ${e.message}`));

  return {
    url: `http://127.0.0.1:${port}`,
    clients: () => clients.size,
    windows: () => liveWindows(),
    server,
    close: () =>
      new Promise<void>((resolve) => {
        closed = true;
        stopTimers();
        stopTerminalWatch();
        void terminals.closeAll();
        // The open pages learn that this hub is going away (stopped, or replaced by a newer version): the
        // window /cc opened closes itself, a tab says it can be closed (spec 2026-11-27-old-window-after-update).
        for (const r of clients) r.end('event: bye\ndata: {"reason":"stopped"}\n\n');
        clients.clear();
        writePresence(0).catch(() => {}).finally(() => {
          server.close(() => resolve());
          closeAllConnections(server, sockets);
        });
      }),
  };
}

/** `server.closeAllConnections()` where Node has it (18.2+), else destroys the sockets tracked since listen. */
export function closeAllConnections(server: http.Server, sockets: Iterable<{ destroy(): unknown }>): void {
  const native = (server as Partial<Pick<http.Server, 'closeAllConnections'>>).closeAllConnections;
  if (typeof native === 'function') native.call(server);
  else for (const s of sockets) s.destroy();
}
