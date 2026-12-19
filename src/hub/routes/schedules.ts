import { isRunId, isScheduleId } from '../../shared/schedules.js';
import { MAX_MESSAGE_BODY } from '../../shared/limits.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import { ScheduleError, type Scheduler } from '../scheduler/scheduler.js';
import { claudeMissingHttp, type HubContext, type Route } from './context.js';
import { DraftError } from '../scheduler/draftChat.js';
import { ClaudeMissingError } from '../../core/claudePath.js';

const STATUS: Record<ScheduleError['code'], number> = {
  invalid: 400,
  'not-found': 404,
  'home-folder': 400,
  'folder-missing': 400,
  'folder-outside': 400,
  busy: 409,
  'invalid-signature': 409,
  'not-missed': 409,
  'too-many': 409,
};

/** A ScheduleError as an HTTP error; `fields` names the draft fields that failed. */
const httpError = (e: ScheduleError) => Object.assign(new HttpError(STATUS[e.code], e.code, e.code), e.fields.length ? { fields: e.fields } : {});

/**
 * Scheduled tasks (spec 2026-12-12-scheduled-tasks): the list, create, change, delete, pause and resume, run now,
 * the answer to a missed run, the folder check of the form, and the "configure with Claude" conversation. Behind the
 * token check like every route; nothing about a schedule is logged here.
 */
export function createScheduleRoutes(ctx: HubContext, scheduler: Scheduler, opts: { checkFolder: (cwd: string) => Promise<{ cwd: string; trusted: boolean }>; draftChat?: { reply(body: unknown): Promise<unknown> } }): Route {
  const wrap = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ScheduleError) throw httpError(e);
      throw e;
    }
  };
  return async (req, res, url) => {
    const p = url.pathname;
    if (p !== '/api/schedules' && !p.startsWith('/api/schedules/')) return false;
    const method = req.method ?? 'GET';
    if (p === '/api/schedules' && method === 'GET') return sendJson(res, 200, await scheduler.list());
    if (p === '/api/schedules' && method === 'POST') {
      const body = await readJsonBody(req, MAX_MESSAGE_BODY);
      const s = await wrap(() => scheduler.create(body));
      return sendJson(res, 201, { schedule: s });
    }
    if (p === '/api/schedules/folder' && method === 'GET') {
      const cwd = url.searchParams.get('cwd') ?? '';
      return sendJson(res, 200, await wrap(() => opts.checkFolder(cwd)));
    }
    if (p === '/api/schedules/draft' && method === 'POST') {
      if (!opts.draftChat) throw new HttpError(404, 'not found');
      const body = await readJsonBody(req, MAX_MESSAGE_BODY);
      try {
        return sendJson(res, 200, await opts.draftChat.reply(body));
      } catch (e) {
        if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
        if (!(e instanceof DraftError)) throw e;
        throw new HttpError(e.code === 'invalid' ? 400 : e.code === 'busy' ? 409 : 502, `draft-${e.code}`, `draft-${e.code}`);
      }
    }
    const m = /^\/api\/schedules\/([^/]+)(?:\/(pause|resume|run|missed\/([^/]+)))?$/.exec(p);
    if (!m || !isScheduleId(m[1])) {
      req.resume();
      throw new HttpError(404, 'not found');
    }
    const id = m[1];
    const action = m[2];
    if (action === undefined && method === 'PUT') {
      const body = await readJsonBody(req, MAX_MESSAGE_BODY);
      return sendJson(res, 200, { schedule: await wrap(() => scheduler.update(id, body)) });
    }
    if (action === undefined && method === 'DELETE') {
      req.resume();
      await wrap(() => scheduler.remove(id));
      return sendJson(res, 200, { ok: true });
    }
    if ((action === 'pause' || action === 'resume') && method === 'POST') {
      req.resume();
      return sendJson(res, 200, { schedule: await wrap(() => scheduler.setPaused(id, action === 'pause')) });
    }
    if (action === 'run' && method === 'POST') {
      req.resume();
      return sendJson(res, 202, { run: await wrap(() => scheduler.runNow(id)) });
    }
    if (m[3] !== undefined && method === 'POST') {
      if (!isRunId(m[3])) {
        req.resume();
        throw new HttpError(404, 'not found');
      }
      const body = (await readJsonBody(req)) as { action?: unknown } | null;
      const a = body && typeof body === 'object' ? body.action : undefined;
      if (a !== 'run' && a !== 'skip') throw new HttpError(400, 'invalid action');
      await wrap(() => scheduler.decideMissed(id, m[3], a));
      return sendJson(res, 200, { ok: true });
    }
    req.resume();
    void ctx;
    throw new HttpError(404, 'not found');
  };
}
