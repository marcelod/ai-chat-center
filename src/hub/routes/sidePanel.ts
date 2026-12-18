import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertSessionId } from '../../core/paths.js';
import { getRegistration, isActive, isRemoved, trustedKeys } from '../../core/registry.js';
import { loadSecret } from '../../core/secret.js';
import { sessionAttachmentsDir } from '../../core/attachments.js';
import { existingSessionFiles, listSessionFolder, readSessionFile, SessionFileError, type FileRoots } from '../sessionFiles.js';
import { isAgentId, listSubagents, subagentEvents, subagentsDir } from '../subagents.js';
import { readScreen, screenText } from '../sessionScreen.js';
import { fileHttpError, HttpError, readJsonBody, sendJson } from '../http.js';
import { LiveCache, LIVE_TTL_MS } from '../liveCache.js';
import { claudeMissingHttp, type HubContext, type Route } from './context.js';
import { ClaudeMissingError } from '../../core/claudePath.js';

/** Whether the folder itself is gone (missing, or no longer a folder); a folder that cannot be read is not. */
async function folderGone(dir: string): Promise<boolean> {
  try {
    return !(await fs.stat(dir)).isDirectory();
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === 'ENOENT' || code === 'ENOTDIR';
  }
}

/** The side panel (spec 2026-11-26-side-panel): read-only views of a session's files, subagents and screen. */
export function createSidePanelRoutes(ctx: HubContext): Route {
  const { opts, token, log, now, bgPlatform, listLive, liveFailed } = ctx;
  const screenOf = opts.bg?.screen ?? ((bgId: string, configDir?: string) => readScreen(bgId, { configDir, platform: bgPlatform }));
  // The file routes look up the session's current folder; a tree opened folder by folder must not run
  // `claude agents` for every request, so the answer is kept a few seconds (a failure is never kept).
  const lives = new LiveCache(listLive, now);
  /**
   * The session folder the file routes use: the one `claude agents` lists for this very session (the folder
   * the app shows), else the registration's (the folder `/cc` ran in). One folder only, never both.
   */
  const sessionFolder = async (sid: string, registered: string): Promise<string> => {
    try {
      const live = await lives.live(false, LIVE_TTL_MS);
      if (!live.ok) return registered;
      const cwd = live.list.find((x) => x.sessionId === sid)?.cwd;
      return typeof cwd === 'string' && cwd !== '' && path.isAbsolute(cwd) ? cwd : registered;
    } catch {
      return registered;
    }
  };
  /**
   * Before a file or a folder of the session folder is looked at: when that folder itself is gone (a worktree
   * since removed), say so with the folder (the app already shows it). Attachments are their own folder.
   */
  const assertFolderThere = async (base: string, asked: string, attachments: string) => {
    const rel = path.relative(attachments, path.resolve(base, asked));
    const inAttachments = rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
    if (!inAttachments && (await folderGone(base))) throw new HttpError(404, 'session folder not found', 'folder-gone', { folder: base });
  };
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
        throw new HttpError(404, 'no such session', 'no-session');
      }
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) {
        req.resume();
        throw new HttpError(404, 'no such session', 'no-session');
      }
      const fileRoute = sp[2] === 'file' || sp[2] === 'files/list' || sp[2] === 'files/exists';
      const base = fileRoute ? await sessionFolder(sid, reg.cwd) : reg.cwd;
      // A session in `~` must not open the home's dot folders (credentials, the app's keys); the app's own
      // attachments are exempt from that rule.
      const attachments = sessionAttachmentsDir(sid);
      const roots: FileRoots = { base, roots: [base, attachments], home: opts.bg?.home ?? os.homedir(), open: [attachments] };
      const asked = url.searchParams.get('path') ?? '';
      if (sp[2] === 'file' && method === 'GET') {
        await assertFolderThere(base, asked, attachments);
        try {
          const f = await readSessionFile(asked, roots);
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
        await assertFolderThere(base, '', attachments);
        try {
          return sendJson(res, 200, await listSessionFolder(asked, roots));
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
          if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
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
