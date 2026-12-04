import path from 'node:path';
import { claudeConfigDir, isRemoved, listRegistrations, trustedKeys } from '../../core/registry.js';
import { browseFolder, FolderError } from '../folderBrowse.js';
import { searchAll } from '../search.js';
import { MAX_QUERY, MIN_QUERY } from '../../shared/search.js';
import { createSuggestionCache, suggestReplies } from '../suggestions.js';
import { folderHttpError, HttpError, sendJson } from '../http.js';
import type { HubContext, Route } from './context.js';

/** The known folders, the folder browser of the "+" dialog, the search and the quick reply suggestions. */
export function createFolderRoutes(ctx: HubContext): Route {
  const { opts, provider, folders } = ctx;
  // Quick reply suggestions (spec 2026-11-27-suggested-quick-replies): the transcripts of the sessions in the list.
  const suggestions = createSuggestionCache(async () =>
    suggestReplies(
      (await listRegistrations())
        .filter((r) => !isRemoved(r))
        .map((r) => ({ path: r.transcriptPath, keys: trustedKeys(r), projects: path.join(r.configDir ? path.resolve(r.configDir) : claudeConfigDir(), 'projects') })),
    ),
  );
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    if (p === '/api/folders' && method === 'GET') return sendJson(res, 200, { folders: await folders() });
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
    return false;
  };
}
