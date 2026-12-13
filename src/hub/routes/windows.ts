import { assertSessionId } from '../../core/paths.js';
import type { Pairing } from '../pairing.js';
import type { EventStream } from '../eventStream.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import type { HubContext, Route } from './context.js';
import { phoneDeviceOf } from '../phone/allowList.js';

/**
 * An app page pings `/api/window` every WINDOW_PING_MS, hidden or not (a hidden page closes its stream).
 * Chrome throttles the timers of a hidden page to about once a minute, so a page counts as open while
 * its last ping is younger than WINDOW_FRESH_MS. A page that closes says so (keepalive POST on pagehide).
 */
export const WINDOW_FRESH_MS = 150_000;
const MAX_WINDOWS = 20;
const WINDOW_ID_RE = /^[0-9a-f]{32}$/;

/**
 * The app pages: the event stream, the window pings that tell /cc whether a page is open, and the pairing code
 * /cc asks for before it opens a window (or the focus request it sends to an open page instead).
 */
export function createWindowRoutes(ctx: HubContext, stream: EventStream, pairing: Pairing): { route: Route; liveWindows: () => number } {
  const { now } = ctx;
  /** App pages alive: page id -> last ping. Map keeps insertion order (oldest first). */
  const windows = new Map<string, number>();
  /** The last "show this session" request from /cc, for the open pages to pick up on their next ping. */
  let focus: { seq: number; sessionId: string } | null = null;
  const liveWindows = () => {
    const t = now();
    for (const [id, at] of windows) if (t - at >= WINDOW_FRESH_MS) windows.delete(id);
    return windows.size;
  };
  const route: Route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    if (p === '/api/stream' && method === 'GET') {
      stream.open(res, { remote: phoneDeviceOf(req) !== undefined });
      return;
    }
    if (p === '/api/pair-code' && method === 'POST') {
      // /cc asks this before opening a window. With an app page already open, no window is needed: that
      // page is asked to show the session instead (`{live: true}`, no code), so only one window stays open.
      // The body is optional (older hooks send none).
      const json = String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json');
      const body = (json ? await readJsonBody(req) : (req.resume(), null)) as { sessionId?: unknown } | null;
      const sid = body && typeof body === 'object' && !Array.isArray(body) ? body.sessionId : undefined;
      if (liveWindows() > 0) {
        if (typeof sid === 'string') {
          try {
            assertSessionId(sid);
            focus = { seq: (focus?.seq ?? 0) + 1, sessionId: sid };
            // A visible page holds a stream: tell it now instead of at its next ping (up to 20 s later).
            stream.writeLocal('event: focus\ndata: {}\n\n');
          } catch {
            /* no valid session to show: the open page stays as it is */
          }
        }
        return sendJson(res, 200, { live: true });
      }
      return sendJson(res, 200, { code: pairing.issue() });
    }
    if (p === '/api/window' && method === 'POST') {
      const body = (await readJsonBody(req)) as { id?: unknown; closing?: unknown } | null;
      const id = body && typeof body === 'object' && !Array.isArray(body) ? body.id : undefined;
      if (typeof id !== 'string' || !WINDOW_ID_RE.test(id)) throw new HttpError(400, 'invalid window id');
      windows.delete(id);
      if (body!.closing !== true) {
        liveWindows();
        while (windows.size >= MAX_WINDOWS) windows.delete(windows.keys().next().value as string);
        windows.set(id, now());
      }
      return sendJson(res, 200, { focus });
    }
    return false;
  };
  return { route, liveWindows };
}
