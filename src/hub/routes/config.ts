import fs from 'node:fs/promises';
import { loadConfig, saveConfig, type Config, type Lang } from '../../core/config.js';
import { normalizeWindowSize } from '../../shared/windowSize.js';
import { parseChangelog } from '../../shared/changelog.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import { pluginOptions } from '../pluginOptions.js';
import { updateCheckOffByEnv } from '../updateCheck/index.js';
import type { HubContext, Route } from './context.js';

const LANGS: Lang[] = ['en', 'pt-BR'];

/** What the app may set through PUT /api/config (Settings): nothing else, whatever the body holds. */
export type ConfigPatch = Partial<Pick<Config, 'language' | 'openWindow' | 'checkUpdates'>>;
const SETTERS: Record<keyof ConfigPatch, (v: unknown) => boolean> = {
  language: (v) => LANGS.includes(v as Lang),
  openWindow: (v) => typeof v === 'boolean',
  checkUpdates: (v) => typeof v === 'boolean',
};

/**
 * The body of PUT /api/config, checked whole before anything is saved: a JSON object with at least one of `language`,
 * `openWindow` and `checkUpdates`, each of its type, and no other key. `answersFromApp` and `terminalMode` give the
 * app more power (answering confirmations, the keyboard of a session), and `usage` rewrites Claude Code's status
 * line: only `/ai-chat-center:cc` typed in a session changes them, so a body naming one is refused (400), never
 * ignored. The patch is built from the checked keys only.
 */
export function parseConfigPatch(body: unknown): ConfigPatch {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid settings', 'config-invalid');
  const keys = Object.keys(body);
  if (keys.length === 0) throw new HttpError(400, 'invalid settings', 'config-invalid');
  const patch: ConfigPatch = {};
  for (const k of keys) {
    if (!Object.prototype.hasOwnProperty.call(SETTERS, k)) throw new HttpError(400, 'this setting cannot be changed by the app', 'config-not-allowed');
    const v = (body as Record<string, unknown>)[k];
    if (!SETTERS[k as keyof ConfigPatch](v)) throw new HttpError(400, `invalid ${k}`, 'config-invalid');
    (patch as Record<string, unknown>)[k] = v;
  }
  return patch;
}

/** The app settings (language, window size, the /cc options it may change, what the platform allows) and "What's new". */
export function createConfigRoutes(ctx: HubContext): Route {
  const { opts, log, bgPlatform } = ctx;
  // `terminal`: whether the app may offer terminal mode (spec 2026-12-03-terminal-mode): on and not Windows.
  // `platform`: the app hides the session screen, the commands and "Connect", which Windows does not have yet.
  // `plugin`: the /cc options in Settings → Plugin, read only (see pluginOptions.ts).
  const view = async () => {
    const c = await loadConfig();
    return { ...c, terminal: c.terminalMode && bgPlatform !== 'win32', platform: bgPlatform, plugin: await pluginOptions(c, opts.pluginOptions) };
  };
  // The app's writes to config.json, one at a time: saveConfig reads then writes the whole file, so two requests at
  // once (two switches flipped quickly, a window resize) would otherwise lose one of the changes.
  let writes: Promise<unknown> = Promise.resolve();
  const serialized = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = writes.then(fn, fn);
    writes = run.catch(() => {});
    return run;
  };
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
    if (p === '/api/config' && method === 'GET') return sendJson(res, 200, await view());
    if (p === '/api/config' && method === 'PUT') {
      const patch = parseConfigPatch(await readJsonBody(req));
      // AI_CHAT_CENTER_NO_UPDATE_CHECK wins over the config: while it is set the app shows `updates` locked, and
      // a change from the app (on or off) would only be a value nobody can see work.
      if ('checkUpdates' in patch && updateCheckOffByEnv(opts.pluginOptions?.env ?? process.env)) {
        throw new HttpError(409, 'the update check is off by AI_CHAT_CENTER_NO_UPDATE_CHECK', 'updates-locked');
      }
      // Only the update check's setting changes: its schedule and update-check.json stay as they are, and the
      // checker reads the setting again at its next tick (within the hour).
      await serialized(() => saveConfig(patch));
      return sendJson(res, 200, await view());
    }
    if (p === '/api/window-size' && method === 'PUT') {
      // The app window reports its size after a resize (spec 2026-11-26-window-size); the next window opens with it.
      const windowSize = normalizeWindowSize(await readJsonBody(req));
      if (!windowSize) throw new HttpError(400, 'invalid window size');
      await serialized(() => saveConfig({ windowSize }));
      return sendJson(res, 200, { windowSize });
    }
    return false;
  };
}
