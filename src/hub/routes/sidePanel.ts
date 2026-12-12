import os from 'node:os';
import { assertSessionId } from '../../core/paths.js';
import { getRegistration, isActive, isRemoved, trustedKeys } from '../../core/registry.js';
import { loadSecret } from '../../core/secret.js';
import { sessionAttachmentsDir } from '../../core/attachments.js';
import { existingSessionFiles, listSessionFolder, readSessionFile, SessionFileError, type FileRoots } from '../sessionFiles.js';
import { isAgentId, listSubagents, subagentEvents, subagentsDir } from '../subagents.js';
import { readScreen, screenText } from '../sessionScreen.js';
import { fileHttpError, HttpError, readJsonBody, sendJson } from '../http.js';
import type { HubContext, Route } from './context.js';

/** The side panel (spec 2026-11-26-side-panel): read-only views of a session's files, subagents and screen. */
export function createSidePanelRoutes(ctx: HubContext): Route {
  const { opts, token, log, now, bgPlatform, listLive, liveFailed } = ctx;
  const screenOf = opts.bg?.screen ?? ((bgId: string, configDir?: string) => readScreen(bgId, { configDir, platform: bgPlatform }));
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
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
        // Action outputs leave with the token, the session's keys and the install secret hidden (as the screen).
        const secret = await loadSecret({ tries: 1 });
        const secrets = [token, ...trustedKeys(reg), ...(secret.ok ? [secret.secret] : [])];
        const events = await subagentEvents(subagentsDir(reg.transcriptPath, sid), id, () => secrets);
        if (!events) throw new HttpError(404, 'no such subagent');
        return sendJson(res, 200, events);
      }
      req.resume();
      throw new HttpError(404, 'not found');
    }
    return false;
  };
}
