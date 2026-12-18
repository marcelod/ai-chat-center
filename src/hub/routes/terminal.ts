import type http from 'node:http';
import { assertSessionId } from '../../core/paths.js';
import { loadConfig } from '../../core/config.js';
import { getRegistration, isActive, isRemoved, listRegistrations, trustedKeys } from '../../core/registry.js';
import { loadSecret } from '../../core/secret.js';
import { TerminalManager, TooManyTerminalsError, MAX_COLS, MAX_ROWS, MIN_COLS, MIN_ROWS, type CloseReason } from '../terminal.js';
import { HttpError, readJsonBody, readRawBody, sendJson } from '../http.js';
import { claudeMissingHttp, type HubContext, type Route } from './context.js';
import { ClaudeMissingError } from '../../core/claudePath.js';
import { isBusy } from '../../core/busy.js';
import { toTarget } from '../../shared/permissionModes.js';
import { modeAnswer, modeLogLine, storeModeResult, switchMode, type ModeResult } from '../modeSwitch.js';

/** Terminal mode: how often an open terminal rechecks `/cc terminal off` and the keys to mask. */
const TERMINAL_WATCH_MS = 2000;

/** Terminal mode: the largest key input (a paste) and how many inputs a terminal takes per second. */
const MAX_TERMINAL_INPUT = 64 * 1024;
const MAX_TERMINAL_INPUTS_PER_S = 100;
const TERMINAL_RE = /^\/api\/sessions\/([^/]+)\/terminal(?:\/(stream|input|resize|mode))?$/;

/**
 * Terminal mode routes and state: the open `claude attach` terminals, the secrets masked on their screens, the
 * watch that closes them on `/cc terminal off`, and the input rate limit.
 */
export function createTerminalRoutes(ctx: HubContext): { route: Route; terminals: TerminalManager; stopWatch: () => void } {
  const { opts, token, log, now, bgPlatform, listLive, liveFailed, typing, fanOut } = ctx;
  const runSwitch = opts.bg?.switchMode ?? switchMode;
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
        if (e instanceof ClaudeMissingError) {
          log(`terminal for ${sid}: ${e.message}`);
          throw claudeMissingHttp();
        }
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
    if (sub === 'mode' && method === 'POST') {
      // Switches the permission mode from terminal mode (spec 2026-12-15-permission-mode): Shift+Tab written to this
      // open terminal, each press checked on its mirror. The ticket already lets this view send any key, so Bypass
      // permissions is allowed here, and only here.
      const body = (await readJsonBody(req)) as { mode?: unknown } | null;
      const target = toTarget(body && typeof body === 'object' && !Array.isArray(body) ? body.mode : undefined);
      if (!target) throw new HttpError(400, 'invalid mode', 'invalid-mode');
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, 'no such session');
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(409, 'not a background session', 'not-background');
      // Same rule as commands: only between turns (a dialog may be on screen during one).
      const turnOn = l.status === 'busy' ? await isBusy(sid) : l.status !== 'idle';
      if (turnOn || typing.has(sid) || typing.has(`bg:${l.bgId}`)) throw new HttpError(409, 'session is busy', 'busy');
      const ms = terminals.modeScreen(sid);
      if (!ms) throw new HttpError(409, 'session is busy', 'busy');
      let r: ModeResult;
      try {
        r = await runSwitch(ms.screen, target);
      } finally {
        ms.release();
      }
      log(modeLogLine(sid, target, r));
      await storeModeResult(sid, r, fanOut, log);
      const answer = modeAnswer(r);
      return sendJson(res, answer.status, answer.body);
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

  const route: Route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    const term = TERMINAL_RE.exec(p);
    if (term) return handleTerminal(req, res, url, term[1], term[2], method);
    return false;
  };
  return { route, terminals, stopWatch: stopTerminalWatch };
}
