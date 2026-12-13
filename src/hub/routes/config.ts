import fs from 'node:fs/promises';
import { loadConfig, saveConfig, type Lang } from '../../core/config.js';
import { normalizeWindowSize } from '../../shared/windowSize.js';
import { parseChangelog } from '../../shared/changelog.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import type { HubContext, Route } from './context.js';
import { phoneDeviceOf } from '../phone/allowList.js';

const LANGS: Lang[] = ['en', 'pt-BR'];

/** The app settings (language, window size, what the platform allows) and "What's new". */
export function createConfigRoutes(ctx: HubContext): Route {
  const { opts, log, bgPlatform } = ctx;
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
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
    if (p === '/api/config' && method === 'GET') {
      // `terminal`: whether the app may offer terminal mode (spec 2026-12-03-terminal-mode): on and not Windows.
      // `platform`: the app hides the session screen, the commands and "Connect", which Windows does not have yet.
      const c = await loadConfig();
      // A paired phone (spec 2026-12-13-phone-access): only what its app needs, terminal mode never.
      if (phoneDeviceOf(req) !== undefined) return sendJson(res, 200, { language: c.language, answersFromApp: c.answersFromApp, terminal: false, platform: bgPlatform, phone: true });
      // Phone access has its own route (GET /api/phone).
      const { phoneAccess: _on, phoneNetwork: _net, ...rest } = c;
      return sendJson(res, 200, { ...rest, terminal: c.terminalMode && bgPlatform !== 'win32', platform: bgPlatform });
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
    return false;
  };
}
