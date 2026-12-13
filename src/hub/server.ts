import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { SessionDisconnectedError, SessionProtocolError } from './providerApi.js';
import { writePresence } from '../core/presence.js';
import { createPairing } from './pairing.js';
import type { HubOptions } from './hubOptions.js';
import { createStaticHandler } from './staticFiles.js';
import { createEventStream } from './eventStream.js';
import { HttpError, sendJson, tokenOk } from './http.js';
import { createHubContext, type Route } from './routes/context.js';
import { createPublicRoutes } from './routes/public.js';
import { createWindowRoutes } from './routes/windows.js';
import { createFolderRoutes } from './routes/folders.js';
import { createConfigRoutes } from './routes/config.js';
import { createTerminalRoutes } from './routes/terminal.js';
import { createBackgroundRoutes } from './routes/background.js';
import { createSidePanelRoutes } from './routes/sidePanel.js';
import { createMessageRoutes } from './routes/messages.js';
import { createSessionRoutes } from './routes/sessions.js';
import { redactAppSecrets } from '../shared/redact.js';
import os from 'node:os';
import { Scheduler } from './scheduler/scheduler.js';
import { folderTrusted, scheduleFolder } from './scheduler/folderCheck.js';
import { createScheduleRoutes } from './routes/schedules.js';
import { claudeDraftModel, DraftChat, draftFolder } from './scheduler/draftChat.js';
import { loadConfig } from '../core/config.js';
import { installSecret } from '../core/secret.js';
import { getRegistration, isActive, listRegistrations, markRemoved } from '../core/registry.js';
import { configDirOf } from './folders.js';
import { manageBackground, startInBackground } from './bgSessions.js';
import type { KeyObject } from 'node:crypto';
import { paths } from '../core/paths.js';
import { PhoneAccess } from './phone/access.js';
import { DeviceStore } from './phone/devices.js';
import { createPushWatch } from './phone/pushWatch.js';
import { httpsSender, loadVapidKey, vapidPublic } from './phone/webpush.js';
import { createPhoneRoutes } from './routes/phone.js';

export type { HubOptions } from './hubOptions.js';
export { WINDOW_FRESH_MS } from './routes/windows.js';
export { CONNECT_COOLDOWN_MS, isUntrustedError } from './routes/background.js';

/**
 * The hub's HTTP server on 127.0.0.1. Every request passes the Host/Origin check; an API request then goes to the
 * public routes (health, pair), the token check, and the route groups in `routes/`, in a fixed order.
 */
export async function createHub(
  opts: HubOptions,
): Promise<{ url: string; clients(): number; windows(): number; close(): Promise<void>; server: http.Server; scheduler?: Scheduler; phone?: PhoneAccess }> {
  const { provider, token, staticDir } = opts;
  const pollMs = opts.pollMs ?? 500;
  // Every hub log line (routes, terminals, event stream) passes here: the token by value and the other secrets by
  // their shape are masked, so a failure message from claude can be logged as it is.
  const rawLog = opts.log ?? (() => {});
  const log = (msg: string) => rawLog(redactAppSecrets(msg, [token]));
  let port = opts.port;

  const pairing = createPairing();
  const stream = createEventStream({ provider, pollMs, pollTimeoutMs: opts.pollTimeoutMs ?? 10_000, log });
  const ctx = createHubContext({ ...opts, log }, stream.fanOut);
  const publicRoutes = createPublicRoutes(ctx, pairing, () => port);
  const { route: windowRoutes, liveWindows } = createWindowRoutes(ctx, stream, pairing);
  const { route: terminalRoutes, terminals, stopWatch: stopTerminalWatch } = createTerminalRoutes(ctx);
  const backgroundRoutes = createBackgroundRoutes(ctx, terminals);
  const messageRoutes = createMessageRoutes(ctx);
  // A new version found (or gone): the open pages fetch the list again, which carries `newVersion`.
  const stopUpdates = opts.updates?.onChange(() => stream.fanOut({ type: 'sessions' }));
  const scheduler = opts.schedules ? createScheduler(ctx, opts.schedules, stream.fanOut) : undefined;
  const serveStatic = createStaticHandler(staticDir);
  /** The route groups after an authorization check (the token here, a device on the phone listener). */
  const dispatch = async (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => {
    for (const route of routes) if ((await route(req, res, url)) !== false) return;
    sendJson(res, 404, { error: 'not found' });
  };
  const phone = opts.phone ? createPhone(ctx, opts.phone, { dispatch, serveStatic, stream }) : undefined;
  /** After the token check, tried in this order: the first group that takes the request answers it. */
  const routes: Route[] = [
    ...(phone ? [createPhoneRoutes(phone.access, phone.devices)] : []),
    ...(scheduler && opts.schedules ? [createScheduleRoutes(ctx, scheduler, { checkFolder: scheduleFolderCheck(ctx), draftChat: createDraftChat(ctx, opts.schedules) })] : []),
    windowRoutes,
    createFolderRoutes(ctx),
    createConfigRoutes(ctx),
    backgroundRoutes.route,
    terminalRoutes,
    createSidePanelRoutes(ctx),
    messageRoutes.route,
    createSessionRoutes(ctx, [messageRoutes.session, backgroundRoutes.session]),
  ];

  const handleApi = async (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => {
    const p = url.pathname;
    if ((await publicRoutes(req, res, url)) !== false) return;

    const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1];
    // EventSource cannot send headers: the two streams take the token from the query.
    const streamPath = p === '/api/stream' || /^\/api\/sessions\/[^/]+\/terminal\/stream$/.test(p);
    const given = streamPath ? (bearer ?? url.searchParams.get('token')) : bearer;
    if (!tokenOk(given, token)) return sendJson(res, 401, { error: 'unauthorized' });

    await dispatch(req, res, url);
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
      answerError(res, e, log);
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
    clients: () => stream.size(),
    windows: () => liveWindows(),
    server,
    ...(scheduler ? { scheduler } : {}),
    ...(phone ? { phone: phone.access } : {}),
    close: () =>
      new Promise<void>((resolve) => {
        phone?.close();
        stream.stop();
        scheduler?.stop();
        stopUpdates?.();
        stopTerminalWatch();
        backgroundRoutes.stop();
        void terminals.closeAll();
        // The open pages learn that this hub is going away (stopped, or replaced by a newer version): the
        // window /cc opened closes itself, a tab says it can be closed (spec 2026-11-27-old-window-after-update).
        stream.sayBye();
        writePresence(0).catch(() => {}).finally(() => {
          server.close(() => resolve());
          closeAllConnections(server, sockets);
        });
      }),
  };
}

/** The answer to a request that threw: an HttpError as it says, the session errors as 409, anything else as 500. */
export function answerError(res: http.ServerResponse, e: unknown, log: (msg: string) => void): void {
  if (res.headersSent) return void res.end();
  if (e instanceof HttpError) {
    const fields = (e as HttpError & { fields?: string[] }).fields;
    return void sendJson(res, e.status, { ...e.extra, error: e.message, ...(e.code ? { code: e.code } : {}), ...(fields ? { fields } : {}) });
  }
  if (e instanceof SessionDisconnectedError) return void sendJson(res, 409, { error: 'session disconnected', code: 'session-disconnected' });
  if (e instanceof SessionProtocolError) {
    return void sendJson(res, 409, { error: `session runs ${e.direction === 'older' ? 'an older' : 'a newer'} version`, code: `session-${e.direction}-version` });
  }
  log(`request failed: ${(e as Error).stack ?? (e as Error).message}`);
  sendJson(res, 500, { error: 'internal error' });
}

/** `server.closeAllConnections()` where Node has it (18.2+), else destroys the sockets tracked since listen. */
export function closeAllConnections(server: http.Server, sockets: Iterable<{ destroy(): unknown }>): void {
  const native = (server as Partial<Pick<http.Server, 'closeAllConnections'>>).closeAllConnections;
  if (typeof native === 'function') native.call(server);
  else for (const s of sockets) s.destroy();
}

/**
 * Phone access (spec 2026-12-13-phone-access): the device store, the phone listener's manager and the Web Push watch.
 * Started by startHub once this hub owns hub.json (`access.start()` and the push watch with it).
 */
function createPhone(
  ctx: ReturnType<typeof createHubContext>,
  o: NonNullable<HubOptions['phone']>,
  h: { dispatch: (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => Promise<void>; serveStatic: ReturnType<typeof createStaticHandler>; stream: ReturnType<typeof createEventStream> },
) {
  const { provider, log, now } = ctx;
  const tlsDir = o.tlsDir ?? paths().tlsDir;
  const devices = new DeviceStore({ file: o.devicesFile ?? paths().devicesFile, now });
  // One VAPID key per install, made on first use; "Reset phone access" deletes it (a new one next time).
  let vapid: Promise<KeyObject> | null = null;
  const vapidKey = () => {
    vapid ??= loadVapidKey(tlsDir).catch((e) => {
      vapid = null;
      throw e;
    });
    return vapid;
  };
  const access = new PhoneAccess({
    port: o.port,
    tlsDir,
    devices,
    log,
    now,
    ...(o.bindHost ? { bindHost: o.bindHost } : {}),
    ...(o.lan ? { lan: o.lan } : {}),
    ...(o.gateway ? { gateway: o.gateway } : {}),
    ...(o.hostname ? { hostname: o.hostname } : {}),
    ...(o.readConfig ? { readConfig: o.readConfig } : {}),
    ...(o.saveConfig ? { saveConfig: o.saveConfig } : {}),
    ...(o.watchMs ? { watchMs: o.watchMs } : {}),
    dispatch: h.dispatch,
    serveStatic: h.serveStatic,
    answerError: (res, e) => answerError(res, e, log),
    invalidate: () => provider.invalidateSessions?.(),
    onChange: () => h.stream.writeLocal('event: phone\ndata: {}\n\n'),
    onReset: () => {
      vapid = null;
    },
    vapidPublicKey: async () => vapidPublic(await vapidKey()),
  });
  const push = createPushWatch({
    active: () => access.currentState() === 'on',
    devices,
    listSessions: async () => (await (provider.currentSessions ?? provider.listSessions).call(provider)) as { connected: import('../shared/types.js').SessionView[] },
    localPages: () => h.stream.localSize(),
    deviceStreaming: (id) => access.deviceStreaming(id),
    vapidKey,
    send: o.push?.send ?? httpsSender,
    language: async () => (await loadConfig()).language,
    log,
    now,
    ...(o.push?.everyMs ? { everyMs: o.push.everyMs } : {}),
  });
  const origStart = access.start.bind(access);
  access.start = () => {
    origStart();
    push.start();
  };
  return {
    access,
    devices,
    push,
    close: () => {
      push.stop();
      access.close();
    },
  };
}

/** The scheduler of scheduled tasks (spec 2026-12-12-scheduled-tasks), on the hub's own commands and state. */
function createScheduler(ctx: ReturnType<typeof createHubContext>, o: NonNullable<HubOptions['schedules']>, fanOut: (c: { type: 'sessions' }) => void): Scheduler {
  const { opts, provider, log, listLive, bgPlatform } = ctx;
  const home = opts.bg?.home ?? os.homedir();
  return new Scheduler({
    now: ctx.now,
    log,
    timezone: o.timezone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
    secret: () => installSecret(),
    checkFolder: (cwd) => scheduleFolder(cwd, home),
    configDirOf: async (cwd) => configDirOf(await listRegistrations(), cwd, bgPlatform),
    start: opts.bg?.start ?? ((s) => startInBackground(s)),
    listLive,
    isConnected: async (sid) => {
      const r = await getRegistration(sid);
      return !!r && isActive(r);
    },
    send: (sid, text) => provider.send(sid, text),
    sessionView: async (sid) => (await (provider.currentSessions?.() ?? provider.listSessions())).connected.find((s) => s.sessionId === sid),
    events: (sid) => provider.events(sid),
    manage: opts.bg?.manage ?? ((a, id, dir) => manageBackground(a, id, dir)),
    markRemoved: (sid) => markRemoved(sid),
    osScheduler: o.osScheduler,
    writeWake: o.writeWake,
    onChange: () => fanOut({ type: 'sessions' }),
    platform: bgPlatform,
  });
}

/** GET /api/schedules/folder: the folder's real path and whether Claude Code trusts it (a hint, never a refusal). */
function scheduleFolderCheck(ctx: ReturnType<typeof createHubContext>) {
  const home = ctx.opts.bg?.home ?? os.homedir();
  return async (cwd: string) => {
    const real = await scheduleFolder(cwd, home);
    const configDir = configDirOf(await listRegistrations(), real, ctx.bgPlatform);
    return { cwd: real, trusted: await folderTrusted(real, configDir, home) };
  };
}

/** "Configure with Claude" (screen 10): `claude -p` with no tools, its draft checked by the form's rules. */
function createDraftChat(ctx: ReturnType<typeof createHubContext>, o: NonNullable<HubOptions['schedules']>): DraftChat {
  const home = ctx.opts.bg?.home ?? os.homedir();
  return new DraftChat({
    model: o.draftModel ?? claudeDraftModel({ cwd: draftFolder, platform: ctx.bgPlatform }),
    folder: (cwd) => scheduleFolder(cwd, home).catch(() => null),
    folders: async () => (await ctx.folders()).map((f) => f.cwd),
    home,
    timezone: o.timezone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
    language: async () => (await loadConfig()).language,
    log: ctx.log,
  });
}
