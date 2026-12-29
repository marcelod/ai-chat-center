import os from 'node:os';
import path from 'node:path';
import { isCcCommand } from '../../core/ccCommand.js';
import { VERSION } from '../../core/version.js';
import { compareVersions } from '../../shared/version.js';
import { sideQuestionOf } from '../../shared/sideQuestions.js';
import { redactAppSecrets } from '../../shared/redact.js';
import type { LiveSession, PluginUpdateResponse, PluginUpdateResult, StartTemplate, StartTemplatesResponse } from '../../shared/types.js';
import { isTemplateKind, isTemplateName, listTemplates, typeWhenReady } from '../startTemplates.js';
import { createPluginLookup, listPluginTemplates } from '../pluginTemplates.js';
import { updatePlugin } from '../pluginUpdate.js';
import { forLog, isPlainVersion } from '../updateCheck/index.js';
import { FOLDER_BLOCKS, type FolderInstall, type FolderUpdateResult } from '../../shared/updateCheck.js';
import { assertSessionId } from '../../core/paths.js';
import { getRegistration, isActive, isRemoved, listRegistrations, markDisconnected, markRemoved, type Registration } from '../../core/registry.js';
import { isBusy } from '../../core/busy.js';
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
  RELOAD_PLUGINS,
  RESUME_PROMPT,
  startInBackground,
  typeCommand,
  type NewSession,
  type ResumeResult,
} from '../bgSessions.js';
import { configDirOf, sameFolder } from '../folders.js';
import { modeAnswer, modeLogLine, openAttachScreen, storeModeResult, switchMode, type ModeResult, type ModeScreen } from '../modeSwitch.js';
import { toNewSessionMode, toTarget } from '../../shared/permissionModes.js';
import { FolderError, resolveHomeFolder } from '../folderBrowse.js';
import { openTerminal, type OpenTerminalResult, type TerminalTarget } from '../openTerminal.js';
import type { TerminalManager } from '../terminal.js';
import { folderHttpError, HttpError, readJsonBody, sendJson } from '../http.js';
import { claudeMissingHttp, type HubContext, type Route, type SessionRoute } from './context.js';
import { ClaudeMissingError } from '../../core/claudePath.js';


/** `claude --bg` refused the folder: it was never trusted in Claude Code ("Workspace not trusted"). */
export const isUntrustedError = (error: string) => /not trusted|trust (this|the) folder|trust dialog/i.test(error);

/**
 * `claude --bg` refused the home folder: some Claude Code versions trust it one interactive session at a time ("The
 * home directory is trusted one session at a time"), so accepting the trust dialog there does not help. Only this
 * answer counts: the hub never refuses the home folder by itself (2.1.347 runs background sessions there). Checked
 * first: the same message also says "not trusted".
 */
export const isHomeTrustError = (error: string) => /home (directory|folder) is trusted one session at a time/i.test(error);

/** The code the app gets for a refused `claude --bg`: the home folder, a folder never trusted, or none. */
export const bgRefusalCode = (error: string): 'home-folder' | 'untrusted' | undefined =>
  isHomeTrustError(error) ? 'home-folder' : isUntrustedError(error) ? 'untrusted' : undefined;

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
export function createBackgroundRoutes(ctx: HubContext, terminals: TerminalManager): { route: Route; session: SessionRoute; stop: () => void } {
  const { opts, provider, log, now, bgPlatform, listLive, liveFailed, requireClaude, isGit, folders, fanOut, typing } = ctx;
  const type = opts.bg?.type ?? ((id: string, text: string) => typeCommand(id, text));
  const start = opts.bg?.start ?? ((s: NewSession) => startInBackground(s));
  const openTerm = opts.bg?.openTerminal ?? ((t: TerminalTarget) => openTerminal(t));
  const listStopped = opts.bg?.listStopped ?? (() => queryStoppedBackground());
  const manage = opts.bg?.manage ?? ((a: BgAction, id: string, configDir: string | undefined) => manageBackground(a, id, configDir));
  const update = opts.bg?.updatePlugin ?? ((configDir: string | undefined) => updatePlugin(configDir));
  const home = opts.bg?.home ?? os.homedir();
  const attachScreen = opts.bg?.modeScreen ?? ((id: string) => openAttachScreen(id));
  const runSwitch = opts.bg?.switchMode ?? ((screen: ModeScreen, target: Parameters<typeof switchMode>[1]) => switchMode(screen, target));
  /** The Update button runs one update at a time, whichever session asked. */
  let updating = false;
  /**
   * Why a command cannot be typed into the background session `l` (session `sid`) now, or null. Only at a free
   * prompt: a second attach would type into whatever is half-typed in a terminal open in the app, and typed text
   * would answer a permission or question dialog. `claude agents` says busy while a background task runs after
   * the turn ended: only the hub's turn marker makes it a running turn. Waiting stays busy.
   */
  const typeBlocked = async (sid: string, l: LiveSession & { bgId: string }): Promise<'terminal-open' | 'busy' | null> => {
    if (terminals.isOpen(l.bgId)) return 'terminal-open';
    const turnOn = l.status === 'busy' ? await isBusy(sid) : l.status !== 'idle';
    return turnOn || typing.has(sid) ? 'busy' : null;
  };
  /**
   * After an update, the sessions of the config dir `configDir` still on a plugin older than `target`: the idle
   * background ones get /reload-plugins typed (one at a time), the others are listed for the app to say "run
   * /reload-plugins in the terminal". Claude Code loads an updated plugin only at session start or /reload-plugins.
   */
  const reloadSessions = async (configDir: string | undefined, target: string): Promise<{ reloaded: string[]; manual: string[] }> => {
    const dirOf = (d: string | undefined) => path.resolve(d ?? path.join(home, '.claude'));
    const stale = (await listRegistrations()).filter(
      (r) =>
        isActive(r) &&
        !isRemoved(r) &&
        sameFolder(dirOf(r.configDir), dirOf(configDir), bgPlatform) &&
        typeof r.version === 'string' &&
        compareVersions(r.version, target) < 0,
    );
    const reloaded: string[] = [];
    const manual: string[] = [];
    if (stale.length === 0) return { reloaded, manual };
    const live = bgPlatform === 'win32' ? null : await listLive();
    for (const r of stale) {
      const l = live?.find((x) => x.sessionId === r.sessionId);
      if (!l || l.kind !== 'background' || !l.bgId || (await typeBlocked(r.sessionId, { ...l, bgId: l.bgId }))) {
        manual.push(r.sessionId);
        continue;
      }
      typing.add(r.sessionId);
      try {
        await type(l.bgId, RELOAD_PLUGINS);
        reloaded.push(r.sessionId);
      } catch (e) {
        log(`reload of ${r.sessionId} failed: ${(e as Error).message}`);
        manual.push(r.sessionId);
      } finally {
        typing.delete(r.sessionId);
      }
    }
    return { reloaded, manual };
  };
  const updates = opts.updates;
  /** The marketplace update (claude plugin …) in a config dir; a failure keeps the start of claude's message. */
  const runMarketplaceUpdate = async (configDir: string | undefined): Promise<PluginUpdateResult> => {
    let result: PluginUpdateResult;
    try {
      result = await update(configDir);
    } catch (e) {
      if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
      result = { outcome: 'failed', error: (e as Error).message };
    }
    if (result.outcome === 'failed') {
      log(`plugin update failed: ${result.error}`);
      // Unlike stop/respawn/rm (fixed message, audit B4), the app shows the start of claude's message, as the
      // Update button asks: what failed (network, marketplace not added) is the useful part. The secrets are
      // masked and the home folder becomes ~.
      result = { outcome: 'failed', error: redactAppSecrets(result.error.split(home).join('~'), [ctx.token]) };
    }
    return result;
  };
  /**
   * The fast-forward of the plugin folder the hub runs from (spec "Folder Update"). The answer is built field by
   * field from fixed values: never a path, a URL or git's output. git's first error line goes to the hub log only,
   * through forLog (home → ~, URL user info removed) and the log's own masking of the app's secrets.
   */
  const runFolderUpdate = async (install: FolderInstall): Promise<PluginUpdateResult> => {
    let r: FolderUpdateResult;
    try {
      r = await updates!.updateFolder(install, (line) => log(forLog(line, home)));
    } catch (e) {
      log(`plugin folder update failed: ${forLog((e as Error).message, home)}`);
      return { outcome: 'failed', error: 'unexpected error (see the hub log)' };
    }
    if (r?.outcome === 'updated') {
      log(`plugin folder updated${isPlainVersion(r.from) && isPlainVersion(r.to) ? ` from ${r.from} to ${r.to}` : ''}`);
      return { outcome: 'updated', ...(isPlainVersion(r.from) ? { from: r.from } : {}), ...(isPlainVersion(r.to) ? { to: r.to } : {}) };
    }
    if (r?.outcome === 'blocked' && r.reason === 'up-to-date') {
      updates!.refresh();
      return { outcome: 'up-to-date', version: updates!.current() };
    }
    const reason = r?.outcome === 'blocked' ? FOLDER_BLOCKS.find((b) => b === r.reason) : undefined;
    if (reason) {
      log(`plugin folder update stopped: ${reason}`);
      return { outcome: 'blocked', reason };
    }
    log('plugin folder update: unexpected answer');
    return { outcome: 'failed', error: 'unexpected error (see the hub log)' };
  };
  /**
   * After an update: reloads the sessions of `configDir` still older than the version now installed (or the hub's,
   * when that is newer or unknown), lets the notice go if the install caught up, and builds the answer.
   */
  const finishUpdate = async (result: PluginUpdateResult, configDir: string | undefined, hubSwap: boolean): Promise<PluginUpdateResponse> => {
    // Even after a failed update the sessions older than the hub are reloaded: the hub's version is already
    // installed (it is what started it).
    const installed = result.outcome === 'updated' ? result.to : result.outcome === 'up-to-date' ? result.version : undefined;
    const target = installed && compareVersions(installed, VERSION) > 0 ? installed : VERSION;
    const { reloaded, manual } = await reloadSessions(configDir, target);
    if (reloaded.length) fanOut({ type: 'sessions' });
    updates?.refresh();
    return { ...result, reloaded, manual, ...(hubSwap ? { hubSwap: true as const } : {}) };
  };
  /** A config dir to pass to claude: undefined for the default one (never passed explicitly, see configDirFor). */
  const claudeDirArg = (dir: string): string | undefined =>
    sameFolder(path.resolve(dir), path.resolve(home, '.claude'), bgPlatform) ? undefined : dir;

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
      log(`claude ${action} ${bgId} failed: ${r.error}`);
      if (r.code === 'claude-missing') throw claudeMissingHttp();
      throw new HttpError(502, `claude ${action} failed`, 'claude-failed');
    }
  };
  /** Connect from the overview panel: background short id -> when it was last typed (see CONNECT_COOLDOWN_MS). */
  const connectTries = new Map<string, number>();
  /** Skill start templates waiting for their new session to connect (backlog idea 32); stopped with the hub. */
  const watches = new AbortController();
  const watch = opts.bg?.templateWatch ?? {};
  const sleep = watch.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref?.()));

  /**
   * The folder of a new session: a known one, or any folder inside the home folder (spec 2026-11-25-any-folder).
   * The listing of start templates checks its folder the same way, so it never looks into another place.
   */
  const startFolder = async (cwd: unknown): Promise<string> => {
    if (typeof cwd !== 'string' || !cwd) throw new HttpError(400, 'invalid folder');
    if ((await folders()).some((f) => sameFolder(f.cwd, cwd, bgPlatform))) return cwd;
    try {
      return await resolveHomeFolder(cwd, opts.bg?.home);
    } catch (e) {
      if (e instanceof FolderError) throw folderHttpError(e, 400);
      throw e;
    }
  };
  const listPlugins = opts.bg?.listPlugins ?? createPluginLookup({ home, platform: bgPlatform, log, ...(opts.bg?.claude ? { claude: opts.bg.claude } : {}) });
  /**
   * The start templates for a new session in `dir`: the user's (in the folder's Claude config dir) and the folder's
   * (`own`), then those of the enabled plugins, or null when these cannot be told. A plugin's never replaces an own
   * one of the same name.
   */
  const templatesFor = async (dir: string): Promise<{ own: StartTemplate[]; plugins: () => Promise<StartTemplate[] | null> }> => {
    const configDir = configDirOf(await listRegistrations(), dir, bgPlatform);
    const userDir = configDir ?? path.join(home, '.claude');
    const skills = bgPlatform !== 'win32';
    const own = await listTemplates({ userDir, cwd: dir, skills });
    const plugins = async () => {
      try {
        const enabled = await listPlugins(dir, configDir);
        if (!enabled) return null;
        const list = await listPluginTemplates({ plugins: enabled, userDir, skills });
        return list.filter((t) => !own.some((o) => o.kind === t.kind && o.name === t.name));
      } catch (e) {
        log(`plugin start templates failed: ${(e as Error).message}`);
        return null;
      }
    };
    return { own, plugins };
  };

  const route: Route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    if (p === '/api/templates' && method === 'GET') {
      // The start templates the "+" dialog offers for a folder (backlog idea 32): names and descriptions only.
      const dir = await startFolder(url.searchParams.get('cwd'));
      const { own, plugins } = await templatesFor(dir);
      const fromPlugins = await plugins();
      const body: StartTemplatesResponse = { templates: [...own, ...(fromPlugins ?? [])], ...(fromPlugins ? {} : { pluginsFailed: true }), ...(bgPlatform === 'win32' ? { skillsUnavailable: true } : {}) };
      return sendJson(res, 200, body);
    }
    if (p === '/api/sessions' && method === 'POST') {
      // A new background session that connects at once (spec 2026-11-25-app-batch): in a known folder, or in
      // any folder inside the home folder (spec 2026-11-25-any-folder).
      const body = (await readJsonBody(req)) as Record<string, unknown> | null;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid body');
      const { cwd, name, model, effort, worktree, template, permissionMode } = body;
      const opt = (v: unknown) => v === undefined || v === null || v === '';
      if (typeof cwd !== 'string') throw new HttpError(400, 'invalid folder');
      if (!opt(name) && !isSessionName(name)) throw new HttpError(400, 'invalid name');
      if (!opt(model) && !isModel(model)) throw new HttpError(400, 'invalid model');
      if (!opt(effort) && !isEffort(effort)) throw new HttpError(400, 'invalid effort');
      if (!opt(worktree) && !isWorktreeName(worktree)) throw new HttpError(400, 'invalid worktree name');
      // The initial permission mode (spec 2026-12-15-permission-mode): never Bypass from the app.
      const initialMode = opt(permissionMode) ? undefined : toNewSessionMode(permissionMode);
      if (initialMode === null) throw new HttpError(400, 'invalid permission mode', 'invalid-mode');
      const tpl = template as { kind?: unknown; name?: unknown } | null | undefined;
      if (!opt(tpl) && (typeof tpl !== 'object' || Array.isArray(tpl) || !isTemplateKind(tpl?.kind) || !isTemplateName(tpl?.name))) {
        throw new HttpError(400, 'invalid template');
      }
      const chosen = opt(tpl) ? undefined : { kind: tpl!.kind as StartTemplate['kind'], name: tpl!.name as string };
      // A skill is typed through `claude attach`, which Windows does not have yet: refused before anything starts.
      if (chosen?.kind === 'skill' && bgPlatform === 'win32') throw new HttpError(400, 'skills are not available on Windows yet', 'template-unavailable');
      const dir = await startFolder(cwd);
      // Only a template the listing offers for this folder: never a name taken from the request alone.
      // The plugins are asked only when it is not one of the user's or the folder's.
      if (chosen) {
        const same = (t: StartTemplate) => t.kind === chosen.kind && t.name === chosen.name;
        const { own, plugins } = await templatesFor(dir);
        if (!own.some(same) && !(await plugins())?.some(same)) throw new HttpError(400, 'unknown template', 'unknown-template');
      }
      // An isolated session (idea 8): `claude --worktree` needs a git repository.
      if (!opt(worktree) && !(await isGit(dir).catch(() => false))) throw new HttpError(400, 'not a git folder', 'not-git');
      requireClaude();
      const r = await start({
        cwd: dir,
        name: opt(name) ? undefined : (name as string),
        ...(opt(worktree) ? {} : { worktree: worktree as string }),
        model: opt(model) ? undefined : (model as string),
        effort: opt(effort) ? undefined : (effort as NewSession['effort']),
        ...(chosen?.kind === 'agent' ? { agent: chosen.name } : {}),
        ...(initialMode ? { initialMode } : {}),
        // A folder with no earlier session gets undefined: the default config dir, never passed explicitly
        // (see configDirFor, fix 291854c).
        configDir: configDirOf(await listRegistrations(), dir, bgPlatform),
      });
      if (!r.ok) {
        log(`new session in ${dir} failed: ${r.error}`);
        if (r.code === 'claude-missing') throw claudeMissingHttp();
        if (r.code === 'folder-missing') throw new HttpError(400, 'the folder does not exist', 'folder-missing');
        const code = bgRefusalCode(r.error);
        return sendJson(res, 502, code ? { error: r.error, code } : { error: r.error });
      }
      fanOut({ type: 'sessions' });
      if (chosen?.kind === 'skill') {
        // The skill is typed as `/<name>` once the session's /cc turn has ended; without a short id there is no
        // session to type into (the dialog already tells to type it in the chat when it does not show).
        if (!r.bgId) {
          log(`start template /${chosen.name}: claude --bg showed no session id`);
          return sendJson(res, 201, { ok: true, template: 'not-typed' });
        }
        void typeWhenReady(r.bgId, `/${chosen.name}`, {
          listLive,
          isConnected: async (sid) => {
            try {
              assertSessionId(sid);
            } catch {
              return false;
            }
            const reg = await getRegistration(sid);
            return !!reg && isActive(reg);
          },
          blocked: typeBlocked,
          type,
          typing,
          sleep,
          now,
          signal: watches.signal,
          log,
          intervalMs: watch.intervalMs,
          timeoutMs: watch.timeoutMs,
        });
        return sendJson(res, 201, { ok: true, bgId: r.bgId, template: 'pending' });
      }
      return sendJson(res, 201, { ok: true, bgId: r.bgId });
    }
    if (p === '/api/plugin-update' && method === 'POST') {
      // The new version notice's Update button (spec 2026-12-10-new-version-notice): updates the install the hub
      // runs from, decided by the hub alone (no body). Marketplace: claude plugin update, as the per-session
      // button. Plugin folder: a fast-forward of its branch, then the hub asks for its own swap.
      req.resume();
      const install = updates?.install() ?? null;
      if (!install) throw new HttpError(409, 'the hub does not run from an installed plugin', 'no-install');
      if (updating) throw new HttpError(409, 'an update is under way', 'update-running');
      updating = true;
      let swap: FolderInstall | null = null;
      try {
        let body: PluginUpdateResponse;
        if (install.kind === 'marketplace') {
          const dir = claudeDirArg(install.configDir);
          body = await finishUpdate(await runMarketplaceUpdate(dir), dir, false);
        } else {
          const result = await runFolderUpdate(install);
          if (result.outcome === 'updated') swap = install;
          body = await finishUpdate(result, undefined, swap !== null);
        }
        sendJson(res, 200, body);
      } finally {
        updating = false;
      }
      // After the answer: the helper stops this hub.
      if (swap) updates!.swapHub(swap);
      return;
    }
    if (p === '/api/background/stopped' && method === 'GET') {
      // Background sessions Claude Code lists that no longer run: the app offers to remove them (claude rm).
      requireClaude();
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
        if (e instanceof ClaudeMissingError) {
          log(`connect of ${id} failed: ${e.message}`);
          throw claudeMissingHttp();
        }
        log(`connect of ${id} failed: ${(e as Error).message}`);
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
      requireClaude();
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
      requireClaude();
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
      // It opens a panel that takes the keys: only the side question route, which closes it again, types it.
      if (sideQuestionOf(text) !== null) throw new HttpError(409, 'ask it as a side question', 'side-question');
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, 'no such session');
      if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet');
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(404, 'not a background session');
      // Same rule as the session list (provider), see typeBlocked.
      const blocked = await typeBlocked(sid, { ...l, bgId: l.bgId });
      if (blocked === 'terminal-open') throw new HttpError(409, 'a terminal is open', 'terminal-open');
      if (blocked) throw new HttpError(409, 'session is busy');
      typing.add(sid);
      // This computer's clock, as in the transcript: the app tells this command's rejection from an older one's.
      const typedAt = new Date().toISOString();
      try {
        await type(l.bgId, text);
      } catch (e) {
        if (e instanceof CommandUnsupportedError) throw new HttpError(501, 'not available on Windows yet');
        log(`command for ${sid} failed: ${(e as Error).message}`);
        if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
        throw new HttpError(502, 'could not type the command');
      } finally {
        typing.delete(sid);
      }
      return sendJson(res, 200, { ok: true, typedAt });
    }
    if (m[2] === 'permission-mode' && method === 'POST') {
      // Switches the permission mode from chat mode (spec 2026-12-15-permission-mode): Shift+Tab pressed through
      // `claude attach`, each press checked on screen. Only a mode of the fixed list; Bypass only in terminal mode.
      const body = (await readJsonBody(req)) as { mode?: unknown } | null;
      const target = toTarget(body && typeof body === 'object' && !Array.isArray(body) ? body.mode : undefined);
      if (!target) throw new HttpError(400, 'invalid mode', 'invalid-mode');
      if (target === 'bypassPermissions') throw new HttpError(403, 'bypass permissions is switched only in terminal mode', 'bypass-terminal-only');
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, 'no such session');
      if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet');
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(409, 'not a background session', 'not-background');
      const blocked = await typeBlocked(sid, { ...l, bgId: l.bgId });
      if (blocked === 'terminal-open') throw new HttpError(409, 'a terminal is open', 'terminal-open');
      if (blocked) throw new HttpError(409, 'session is busy', 'busy');
      typing.add(sid);
      let r: ModeResult;
      try {
        const a = await attachScreen(l.bgId);
        try {
          r = await runSwitch(a.screen, target);
        } finally {
          a.close();
        }
      } catch (e) {
        if (e instanceof CommandUnsupportedError) throw new HttpError(501, 'not available on Windows yet');
        log(`permission mode of ${sid} to ${target} failed: ${(e as Error).message}`);
        if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
        throw new HttpError(502, 'could not reach the session', 'not-confirmed');
      } finally {
        typing.delete(sid);
      }
      log(modeLogLine(sid, target, r));
      await storeModeResult(sid, r, fanOut, log);
      const answer = modeAnswer(r);
      return sendJson(res, answer.status, answer.body);
    }
    if (m[2] === 'plugin-update' && method === 'POST') {
      // The Update button (backlog idea 29), offered where the app shows a session on an older plugin: updates
      // AI Chat Center in that session's Claude config dir, then reloads the sessions still on an older version.
      req.resume();
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
      if (updating) throw new HttpError(409, 'an update is under way', 'update-running');
      updating = true;
      let swap: FolderInstall | null = null;
      try {
        let result = await runMarketplaceUpdate(reg.configDir);
        // A folder install: when the hub runs from a plugin folder, that folder is fast-forwarded (spec, decision 6).
        const install = result.outcome === 'folder' ? (updates?.install() ?? null) : null;
        if (install?.kind === 'folder') {
          result = await runFolderUpdate(install);
          if (result.outcome === 'updated') swap = install;
        }
        sendJson(res, 200, await finishUpdate(result, reg.configDir, swap !== null));
      } finally {
        updating = false;
      }
      if (swap) updates!.swapHub(swap);
      return;
    }
    if ((m[2] === 'stop' || m[2] === 'respawn' || m[2] === 'rm') && method === 'POST') {
      // claude stop | respawn | rm on a background session (spec 2026-11-26-stop-respawn-rm). The app asks
      // to confirm stop and rm first.
      req.resume();
      const action: BgAction = m[2];
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
      requireClaude();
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
        if (r.code === 'claude-missing') throw claudeMissingHttp();
        throw new HttpError(502, r.code === 'no-terminal' ? 'no terminal program found' : 'could not open a terminal', r.code);
      }
      return sendJson(res, 200, { ok: true });
    }
    return false;
  };

  return { route, session, stop: () => watches.abort() };
}
