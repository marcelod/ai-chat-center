import { VERSION } from '../../core/version.js';
import { CHALLENGE_RE, healthProof } from '../../core/healthProof.js';
import type { Pairing } from '../pairing.js';
import type { PeerCheck } from '../peerUid.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import type { HubContext, Route } from './context.js';

/** The only routes before the token check: the health probe and the pairing that hands out the token. */
export function createPublicRoutes(ctx: HubContext, pairing: Pairing, port: () => number, peerCheck: PeerCheck): Route {
  const { token } = ctx;
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? 'GET';
    if (p === '/api/health' && method === 'GET') {
      // Unauthenticated: reveals nothing but the version. With a challenge it proves knowledge of the
      // token, so ensureHub never hands the token URL to an impostor on this port. The proof binds the
      // port this server listens on: relayed through another port, it no longer verifies.
      const challenge = url.searchParams.get('challenge');
      if (challenge === null) return sendJson(res, 200, { ok: true, version: VERSION });
      if (!CHALLENGE_RE.test(challenge)) throw new HttpError(400, 'invalid challenge');
      const proof = healthProof(token, challenge, port(), process.pid, VERSION);
      return sendJson(res, 200, { ok: true, version: VERSION, pid: process.pid, proof });
    }

    if (p === '/api/pair' && method === 'POST') {
      // Unauthenticated, like health, but behind the same Origin/Host check and body limit as every route:
      // trades a one-time code from /api/pair-code for the token (a window opened at #pair=<code>).
      // The code sits on the browser's command line, which another account can read: on Linux the connection must
      // come from the hub's own account. Checked before the body, so a refused attempt neither spends nor tests the
      // code, and it stays valid for the right window.
      const s = req.socket;
      const peer = await peerCheck({ remoteAddress: s.remoteAddress, remotePort: s.remotePort, localAddress: s.localAddress, localPort: s.localPort });
      if (peer === 'refused') throw new HttpError(403, 'forbidden');
      const body = (await readJsonBody(req)) as { code?: unknown } | null;
      const code = body && typeof body === 'object' && !Array.isArray(body) ? body.code : undefined;
      if (typeof code !== 'string' || !pairing.redeem(code)) throw new HttpError(400, 'invalid code');
      return sendJson(res, 200, { token });
    }
    return false;
  };
}
