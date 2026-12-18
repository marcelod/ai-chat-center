import os from 'node:os';
import path from 'node:path';
import { assertSessionId } from '../../core/paths.js';
import { setDisplayName, validDisplayName } from '../../core/names.js';
import { setPinned } from '../../core/pins.js';
import { readBackgroundImage, saveBackgroundImage, setBackground, validBackgroundPreset } from '../../core/background.js';
import { BACKGROUND_IMAGE_MAX } from '../../shared/background.js';
import type { SessionsResponse } from '../../shared/types.js';
import { getRegistration, isActive, isRemoved, markDisconnected, markRemoved, updateRegistration, type Registration } from '../../core/registry.js';
import { resumeInBackground } from '../bgSessions.js';
import { failResume, isResuming, noteResumeCopy, startResume } from '../resumeState.js';
import { isPendingCopy } from '../continuations.js';
import { isHomeTrustError } from './background.js';
import { isFolder, resumeFolder } from '../sessionFolder.js';
import { transcriptCwd } from '../relocateTranscript.js';
import { HttpError, readJsonBody, readRawBody, sendJson } from '../http.js';
import type { HubContext, Route, SessionRoute } from './context.js';

/** True when the copy an earlier resume of `reg` continued in still runs or is connected to the app. */
async function copyRunning(reg: Registration, live: { sessionId: string }[]): Promise<boolean> {
  const copy = reg.continuedAs;
  if (!copy) return false;
  if (isPendingCopy(copy)) return live.some((l) => l.sessionId.startsWith(copy));
  if (live.some((l) => l.sessionId === copy)) return true;
  let target: Registration | null = null;
  try {
    target = await getRegistration(copy);
  } catch {
    return false; // not a valid session id: no copy to protect
  }
  return !!target && isActive(target) && !isRemoved(target);
}

/**
 * The session list and `/api/sessions/<id>/<action>`: the session id is checked here, once, then the action goes
 * to its handler: name, pin, background, disconnect, remove and resume here, the others in `more` (messages,
 * background controls). An action no handler takes ends in the hub's 404.
 */
export function createSessionRoutes(ctx: HubContext, more: SessionRoute[]): Route {
  const { opts, provider, log, now, listLive, liveFailed, requireClaude, fanOut, bgPlatform } = ctx;
  const resume = opts.bg?.resume ?? ((reg: Registration) => resumeInBackground(reg));
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    // Usually the list the last poll built: the app asks for it right after a poll said it changed.
    if (p === '/api/sessions' && method === 'GET') {
      const list = (await (provider.currentSessions ?? provider.listSessions).call(provider)) as SessionsResponse;
      // The new version notice rides the list (read live: the provider's snapshot may predate a check).
      const newVersion = opts.updates?.newVersion();
      return sendJson(res, 200, newVersion ? { ...list, newVersion } : list);
    }
    const m = /^\/api\/sessions\/([^/]+)\/(events|messages|name|pin|disconnect|remove|resume|command|permission-mode|plugin-update|open-terminal|stop|respawn|rm|background|background-image|attachments|questions\/([^/]+))$/.exec(p);
    if (m) {
      let sid: string;
      try {
        sid = decodeURIComponent(m[1]);
      } catch {
        throw new HttpError(404, 'not found');
      }
      try {
        assertSessionId(sid);
      } catch {
        throw new HttpError(404, 'not found');
      }
      for (const r of more) if ((await r({ req, res, url, method, sid, m })) !== false) return;
      if (m[2] === 'name' && method === 'PUT') {
        const body = (await readJsonBody(req)) as { name?: unknown } | null;
        const name = body && typeof body === 'object' && !Array.isArray(body) ? validDisplayName(body.name) : null;
        if (name === null) throw new HttpError(400, 'invalid name');
        const reg = await getRegistration(sid);
        if (!reg) throw new HttpError(404, 'no such session');
        await setDisplayName(sid, name);
        let shown = name;
        if (!shown) shown = (await provider.listSessions()).connected.find((s) => s.sessionId === sid)?.name ?? path.basename(reg.cwd);
        return sendJson(res, 200, { name: shown });
      }
      if (m[2] === 'pin' && method === 'PUT') {
        const body = (await readJsonBody(req)) as { pinned?: unknown } | null;
        if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.pinned !== 'boolean') throw new HttpError(400, 'invalid body');
        if (!(await getRegistration(sid))) throw new HttpError(404, 'no such session');
        await setPinned(sid, body.pinned);
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { pinned: body.pinned });
      }
      if (m[2] === 'disconnect' && method === 'POST') {
        // Like /cc off, from the app: the session keeps running in the terminal and stays in the list.
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg) throw new HttpError(404, 'no such session');
        if (!isActive(reg)) throw new HttpError(409, 'already disconnected');
        await markDisconnected(sid, 'off');
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === 'remove' && method === 'POST') {
        // Takes the session out of the app (spec 2026-11-24-chat-menu-remove): an active one is disconnected.
        req.resume();
        if (!(await markRemoved(sid))) throw new HttpError(404, 'no such session');
        // Every open page drops it now, not at the next poll.
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === 'resume' && method === 'POST') {
        // Resumes an ended session in the background, reconnected by a /cc (spec 2026-11-24-background-sessions).
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg || isRemoved(reg)) throw new HttpError(404, 'no such session');
        if (isActive(reg)) throw new HttpError(409, 'session is connected');
        if (isResuming(sid)) throw new HttpError(409, 'already resuming');
        // A session left with /cc off (or replaced by /clear) may still run in its terminal: two copies of
        // one conversation must never run. A failed lookup refuses rather than guess.
        const live = await listLive();
        if (live === null) throw liveFailed();
        if (live.some((l) => l.sessionId === sid)) throw new HttpError(409, 'session is still running');
        // An earlier resume continued in a copy that still runs (or is connected): one more would only start
        // another copy of the same conversation. Matched by session id: a background job that ran /clear keeps
        // its short id but holds another conversation.
        if (await copyRunning(reg, live)) throw new HttpError(409, 'a copy of this conversation is running', 'copy-running');
        requireClaude();
        // The registered folder may be gone (a deleted worktree): the transcript's last folder, or the main
        // checkout, instead; none left is said as such, not as spawn's "claude not found" (backlog 2026-12-04).
        const picked = await resumeFolder(reg.cwd, () => transcriptCwd(reg.transcriptPath), {
          isDir: opts.bg?.folderExists ?? isFolder,
          home: opts.bg?.home ?? os.homedir(),
          platform: bgPlatform,
        });
        if (!picked) {
          log(`resume of ${sid}: its folder no longer exists (${reg.cwd})`);
          throw new HttpError(409, 'the session folder no longer exists', 'folder-missing');
        }
        let target = reg;
        if (picked.from !== 'registered') {
          log(`resume of ${sid}: ${reg.cwd} no longer exists, resuming in ${picked.cwd} (${picked.from === 'transcript' ? "the transcript's last folder" : 'the main checkout'})`);
          target = (await updateRegistration(sid, { cwd: picked.cwd })) ?? { ...reg, cwd: picked.cwd };
        }
        startResume(sid, now());
        fanOut({ type: 'sessions' });
        void resume(target)
          .then(async (r) => {
            if (!r.ok) {
              log(`resume of ${sid} failed: ${r.error}`);
              // Claude Code refused the home folder (it may trust it one interactive session at a time): the app
              // explains it and shows `claude --resume <id>` for a terminal there.
              failResume(sid, r.error, now(), isHomeTrustError(r.error) ? 'home-folder' : undefined);
              fanOut({ type: 'sessions' });
            } else if (r.copyId) {
              // Claude Code started a copy instead: the provider links it once its /cc registers (continuations.ts).
              log(`resume of ${sid} started a copy as ${r.copyId}`);
              noteResumeCopy(sid, r.copyId);
              const cur = await getRegistration(sid);
              if (cur && !isActive(cur)) await updateRegistration(sid, { continuedAs: r.copyId });
              provider.invalidateSessions?.();
              fanOut({ type: 'sessions' });
            }
          })
          .catch((e) => {
            failResume(sid, (e as Error).message, now());
            fanOut({ type: 'sessions' });
          });
        return sendJson(res, 202, { ok: true });
      }
      if (m[2] === 'background' && method === 'PUT') {
        // Preset ids only (never CSS from the client); null clears. Images come by the upload route below.
        const v = validBackgroundPreset(await readJsonBody(req));
        if (!v.ok) throw new HttpError(400, 'invalid background');
        if (!(await getRegistration(sid))) throw new HttpError(404, 'no such session');
        await setBackground(sid, v.value);
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { background: v.value });
      }
      if (m[2] === 'background-image' && method === 'POST') {
        if (!(await getRegistration(sid))) {
          req.resume();
          throw new HttpError(404, 'no such session');
        }
        const data = await readRawBody(req, BACKGROUND_IMAGE_MAX);
        const background = await saveBackgroundImage(sid, data); // the format comes from the bytes, not the headers
        if (!background) throw new HttpError(415, 'png, jpeg, webp or gif only');
        fanOut({ type: 'sessions' });
        return sendJson(res, 200, { background });
      }
      if (m[2] === 'background-image' && method === 'GET') {
        const img = await readBackgroundImage(sid);
        if (!img) throw new HttpError(404, 'no background image');
        res.writeHead(200, { 'Content-Type': img.type, 'Content-Length': img.data.length });
        return void res.end(img.data);
      }
    }
    return false;
  };
}
