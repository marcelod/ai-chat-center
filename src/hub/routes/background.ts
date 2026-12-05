import { isCcCommand } from '../../core/ccCommand.js';
import { assertSessionId } from '../../core/paths.js';
import { getRegistration, isActive, isRemoved, listRegistrations, markDisconnected, markRemoved, type Registration } from '../../core/registry.js';
import { isBusy } from '../../core/busy.js';
import { redactAppSecrets } from '../../shared/redact.js';
import { queryStoppedBackground } from '../status.js';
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
  startInBackground,
  typeCommand,
  type NewSession,
  type ResumeResult,
} from '../bgSessions.js';
import { configDirOf, sameFolder } from '../folders.js';
import { FolderError, resolveHomeFolder } from '../folderBrowse.js';
import { openTerminal, type OpenTerminalResult, type TerminalTarget } from '../openTerminal.js';
import type { TerminalManager } from '../terminal.js';
import { folderHttpError, HttpError, readJsonBody, sendJson } from '../http.js';
import type { HubContext, Route, SessionRoute } from './context.js';

/** `claude --bg` refused the folder: it was never trusted in Claude Code ("Workspace not trusted"). */
export const isUntrustedError = (error: string) => /not trusted|trust (this|the) folder|trust dialog/i.test(error);

/**
 * After a connect typed into a background session, how long another one for the same session is refused: the
 * session needs a few seconds to run /cc and register, and a second /cc typed meanwhile would only repeat it.
 */
export const CONNECT_COOLDOWN_MS = 15_000;

/**
 * Background sessions: a new one, the stopped ones (rm, respawn), Connect from the overview panel, and the
 * controls of a connected one (a typed command, stop, respawn, rm, the system terminal). `session` takes the
 * `/api/sessions/<id>/…` actions after the hub has checked the session id.
 */
export function createBackgroundRoutes(ctx: HubContext, terminals: TerminalManager): { route: Route; session: SessionRoute } {
  const { opts, provider, token, log, now, bgPlatform, listLive, liveFailed, isGit, folders, fanOut, typing } = ctx;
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
      log(`claude ${action} ${bgId} failed: ${redactAppSecrets(r.error, [token])}`);
      throw new HttpError(502, `claude ${action} failed`, 'claude-failed');
    }
  };
  /** Connect from the overview panel: background short id -> when it was last typed (see CONNECT_COOLDOWN_MS). */
  const connectTries = new Map<string, number>();

  const route: Route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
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
        log(`connect of ${id} failed: ${redactAppSecrets((e as Error).message, [token])}`);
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
    return false;
  };

  const session: SessionRoute = async ({ req, res, method, sid, m }) => {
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
    return false;
  };

  return { route, session };
}
