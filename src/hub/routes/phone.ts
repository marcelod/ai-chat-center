import { HttpError, readJsonBody, sendJson } from '../http.js';
import type { Route } from './context.js';
import type { PhoneAccess } from '../phone/access.js';
import { isDeviceId, type DeviceStore } from '../phone/devices.js';
import { phoneDeviceOf } from '../phone/allowList.js';

/**
 * Phone access in ⚙ on the computer (spec 2026-12-13-phone-access): the state, a pairing code for the QR, the
 * pairing requests to allow or deny, the devices and their revocation, turning it off and resetting it. Turning it
 * on is not here: only `/ai-chat-center:cc phone on`, typed in a Claude session, does that. Behind the token on the
 * computer's own listener; a phone never reaches these (they are not in its allow-list).
 */
export function createPhoneRoutes(access: PhoneAccess, devices: DeviceStore): Route {
  return async (req, res, url) => {
    const p = url.pathname;
    if (p !== '/api/phone' && !p.startsWith('/api/phone/')) return false;
    // Belt and braces: the phone listener answers its own /api/phone routes before the allow-list.
    if (phoneDeviceOf(req) !== undefined) {
      req.resume();
      throw new HttpError(403, 'computer only', 'phone-blocked');
    }
    const method = req.method ?? 'GET';
    if (p === '/api/phone' && method === 'GET') {
      return sendJson(res, 200, { ...access.status(), devices: await devices.list(), requests: access.pendingRequests() });
    }
    if (p === '/api/phone/pair-code' && method === 'POST') {
      req.resume();
      const c = access.issueCode();
      if (!c) throw new HttpError(409, 'phone access is not on', 'phone-off');
      return sendJson(res, 200, c);
    }
    const r = /^\/api\/phone\/requests\/([0-9a-f]{32})$/.exec(p);
    if (r && method === 'POST') {
      const body = (await readJsonBody(req)) as { allow?: unknown } | null;
      if (!body || typeof body.allow !== 'boolean') throw new HttpError(400, 'invalid answer');
      if (!(await access.decide(r[1], body.allow))) throw new HttpError(404, 'no such request', 'phone-no-request');
      return sendJson(res, 200, { ok: true });
    }
    const d = /^\/api\/phone\/devices\/([^/]+)$/.exec(p);
    if (d && method === 'DELETE') {
      req.resume();
      if (!isDeviceId(d[1]) || !(await access.revoke(d[1]))) throw new HttpError(404, 'no such device');
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/phone/devices/revoke-all' && method === 'POST') {
      req.resume();
      return sendJson(res, 200, { revoked: await access.revokeAll() });
    }
    if (p === '/api/phone/off' && method === 'POST') {
      req.resume();
      await access.turnOff();
      return sendJson(res, 200, access.status());
    }
    if (p === '/api/phone/reset' && method === 'POST') {
      req.resume();
      await access.reset();
      return sendJson(res, 200, access.status());
    }
    req.resume();
    throw new HttpError(404, 'not found');
  };
}
