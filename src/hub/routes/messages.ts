import { assertSessionId } from '../../core/paths.js';
import { isMessageId } from '../../core/inbox.js';
import { loadConfig } from '../../core/config.js';
import { assertToolUseId, getPending, validAnswers, writeAnswer, type AnswerFile } from '../../core/questions.js';
import { getRegistration, isActive } from '../../core/registry.js';
import { AttachmentTooLargeError, storeAttachment } from '../../core/attachments.js';
import { MAX_ATTACHMENT_BYTES } from '../../shared/attachments.js';
import { MAX_MESSAGE_BODY, MAX_MESSAGE_TEXT } from '../../shared/limits.js';
import { SessionDisconnectedError, assertSameProtocol } from '../providerApi.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import type { HubContext, Route, SessionRoute } from './context.js';

/**
 * What goes to and comes from a conversation: its events, a new app message, the queued ones (edit, cancel,
 * restore, send now), attachments, and answers to a pending question. `route` takes the queued message paths;
 * `session` the `/api/sessions/<id>/…` actions after the hub has checked the session id.
 */
export function createMessageRoutes(ctx: HubContext): { route: Route; session: SessionRoute } {
  const { provider } = ctx;
  const route: Route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    // A queued app message (spec 2026-12-01-queue-edit): POST edit|cancel|restore, PUT the edited text; POST now
    // (spec 2026-12-02-send-now).
    const qm = /^\/api\/sessions\/([^/]+)\/messages\/([^/]+?)(?:\/(edit|cancel|restore|now))?$/.exec(p);
    if (qm) {
      let sid: string;
      let id: string;
      try {
        sid = decodeURIComponent(qm[1]);
        id = decodeURIComponent(qm[2]);
        assertSessionId(sid);
      } catch {
        req.resume();
        throw new HttpError(404, 'not found');
      }
      if (!isMessageId(id)) {
        req.resume();
        throw new HttpError(404, 'not found');
      }
      const action = qm[3];
      const gone = (r: { ok: true } | { ok: false; reason: string }, code: string) => {
        if (r.ok) return;
        if (r.reason === 'editing') throw new HttpError(409, 'in edit', 'editing');
        throw new HttpError(409, code === 'already-delivered' ? 'already delivered' : 'not in edit', code);
      };
      if (action !== undefined && method === 'POST') {
        req.resume();
        if (action === 'edit' && provider.editQueued) {
          const r = await provider.editQueued(sid, id);
          gone(r, 'already-delivered');
          return sendJson(res, 200, r.ok ? { id, text: r.value.text, createdAt: r.value.createdAt } : {});
        }
        if (action === 'cancel' && provider.cancelQueued) {
          gone(await provider.cancelQueued(sid, id), 'already-delivered');
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'restore' && provider.restoreQueued) {
          gone(await provider.restoreQueued(sid, id), 'not-editing');
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'now' && provider.sendQueuedNow) {
          gone(await provider.sendQueuedNow(sid, id), 'already-delivered');
          return sendJson(res, 200, { ok: true });
        }
      }
      if (action === undefined && method === 'PUT' && provider.resendQueued) {
        const body = (await readJsonBody(req, MAX_MESSAGE_BODY)) as { text?: unknown; now?: unknown } | null;
        const text = body && typeof body === 'object' ? body.text : undefined;
        if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_MESSAGE_TEXT) throw new HttpError(400, 'invalid text');
        const now = Boolean(body && typeof body === 'object' && body.now === true);
        gone(await (now ? provider.resendQueued(sid, id, text, { now }) : provider.resendQueued(sid, id, text)), 'not-editing');
        return sendJson(res, 202, { id });
      }
      req.resume();
      throw new HttpError(404, 'not found');
    }
    return false;
  };

  const session: SessionRoute = async ({ req, res, method, sid, m }) => {
    if (m[3] !== undefined && method === 'POST') {
      let toolUseId: string;
      try {
        toolUseId = decodeURIComponent(m[3]);
        assertToolUseId(toolUseId);
      } catch {
        req.resume();
        throw new HttpError(400, 'invalid tool use id');
      }
      if (!(await loadConfig()).answersFromApp) {
        req.resume();
        throw new HttpError(403, 'answers from the app are off');
      }
      const body = (await readJsonBody(req)) as { answers?: unknown; release?: unknown } | null;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid body');
      const hasRelease = Object.hasOwn(body, 'release');
      const hasAnswers = Object.hasOwn(body, 'answers');
      if (hasRelease === hasAnswers) throw new HttpError(400, 'invalid body');
      // A pending question of a session that is no longer connected is stale: nothing will read the answer.
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, 'no such pending question');
      const pending = await getPending(sid);
      let answer: AnswerFile;
      if (hasRelease) {
        if (body.release !== true) throw new HttpError(400, 'invalid body');
        if (!pending || pending.toolUseId !== toolUseId) throw new HttpError(404, 'no such pending question');
        answer = { release: true };
      } else {
        if (!pending || pending.toolUseId !== toolUseId) throw new HttpError(404, 'no such pending question');
        const answers = validAnswers(pending.questions, body.answers);
        if (!answers) throw new HttpError(400, 'invalid answers');
        answer = { answers };
      }
      const r = await writeAnswer(sid, toolUseId, answer);
      if (r === 'not-found') throw new HttpError(404, 'no such pending question');
      if (r === 'conflict') throw new HttpError(409, 'already answered');
      return sendJson(res, 202, { ok: true });
    }
    if (m[2] === 'attachments' && method === 'POST') {
      // Raw body (any Content-Type), file name URI-encoded in X-File-Name. Only for a connected session:
      // the file is meant for its next message. Never logs the content.
      const reg = await getRegistration(sid);
      if (!reg) {
        req.resume();
        throw new HttpError(404, 'no such session');
      }
      if (!isActive(reg)) {
        req.resume();
        throw new SessionDisconnectedError(sid);
      }
      try {
        assertSameProtocol(reg); // a send to it would be refused: do not leave the file behind
      } catch (e) {
        req.resume();
        throw e;
      }
      const rawName = req.headers['x-file-name'];
      let name: string;
      try {
        if (typeof rawName !== 'string' || rawName === '') throw new Error('missing');
        name = decodeURIComponent(rawName);
      } catch {
        req.resume();
        throw new HttpError(400, 'invalid file name');
      }
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > MAX_ATTACHMENT_BYTES) {
        req.resume();
        throw new HttpError(413, 'file too large');
      }
      try {
        const stored = await storeAttachment(sid, name, req, MAX_ATTACHMENT_BYTES);
        return sendJson(res, 200, { path: stored });
      } catch (e) {
        if (e instanceof AttachmentTooLargeError) throw new HttpError(413, 'file too large');
        throw e;
      }
    }
    if (m[2] === 'events' && method === 'GET') return sendJson(res, 200, await provider.events(sid));
    if (m[2] === 'messages' && method === 'POST') {
      const body = (await readJsonBody(req, MAX_MESSAGE_BODY)) as { text?: unknown; now?: unknown } | null;
      const text = body && typeof body === 'object' ? body.text : undefined;
      if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_MESSAGE_TEXT) throw new HttpError(400, 'invalid text');
      // `now: true` (spec 2026-12-02-send-now): delivered into the running turn, not at its end.
      const now = Boolean(body && typeof body === 'object' && body.now === true);
      const { id } = await (now ? provider.send(sid, text, { now }) : provider.send(sid, text));
      return sendJson(res, 202, { id });
    }
    return false;
  };

  return { route, session };
}
