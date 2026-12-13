import type http from 'node:http';

// What a paired phone may reach (spec 2026-12-13-phone-access, 3.7, as decided by the author on 2026-12-13).
// Everything not listed here answers 403 on the phone listener: terminal mode, permissions, "+" (new session),
// Resume, Connect, Restart, Remove, Disconnect, Schedules, Files, the session screen, plugin updates, config writes,
// window routes, the token pairing and the phone access management.

const S = '[^/]+';
const ALLOWED: [string, RegExp][] = [
  ['GET', /^\/api\/stream$/],
  ['GET', /^\/api\/sessions$/],
  ['GET', new RegExp(`^/api/sessions/${S}/events$`)],
  ['POST', new RegExp(`^/api/sessions/${S}/messages$`)],
  ['POST', new RegExp(`^/api/sessions/${S}/messages/${S}/(edit|cancel|restore|now)$`)],
  ['PUT', new RegExp(`^/api/sessions/${S}/messages/${S}$`)],
  ['POST', new RegExp(`^/api/sessions/${S}/attachments$`)],
  ['POST', new RegExp(`^/api/sessions/${S}/questions/${S}$`)],
  ['PUT', new RegExp(`^/api/sessions/${S}/(name|pin|background)$`)],
  ['GET', new RegExp(`^/api/sessions/${S}/background-image$`)],
  ['POST', new RegExp(`^/api/sessions/${S}/background-image$`)],
  // ⋮ → Stop (`claude stop`): it ends work and never starts any.
  ['POST', new RegExp(`^/api/sessions/${S}/stop$`)],
  // Slash commands: only the short list below (checked by the command route, see phoneCommandAllowed).
  ['POST', new RegExp(`^/api/sessions/${S}/command$`)],
  ['GET', new RegExp(`^/api/sessions/${S}/subagents$`)],
  ['GET', new RegExp(`^/api/sessions/${S}/subagents/${S}/events$`)],
  ['GET', /^\/api\/search$/],
  ['GET', /^\/api\/quick-replies\/suggestions$/],
  ['GET', /^\/api\/changelog$/],
  ['GET', /^\/api\/config$/],
];

/** True when a paired phone may call `method path` (after its device check). */
export function phoneAllowed(method: string, path: string): boolean {
  const m = method === 'HEAD' ? 'GET' : method;
  return ALLOWED.some(([am, re]) => am === m && re.test(path));
}

/** The slash commands a phone may type into a session: none of them changes a setting of Claude Code. */
export const PHONE_COMMANDS = ['/compact', '/rename'];

export function phoneCommandAllowed(text: string): boolean {
  const name = text.trim().split(/\s+/)[0].toLowerCase();
  return PHONE_COMMANDS.includes(name);
}

/** The device behind a request that came through the phone listener (none: the computer's own listener). */
const phoneRequests = new WeakMap<http.IncomingMessage, string>();

export function tagPhoneRequest(req: http.IncomingMessage, deviceId: string): void {
  phoneRequests.set(req, deviceId);
}

export function phoneDeviceOf(req: http.IncomingMessage): string | undefined {
  return phoneRequests.get(req);
}
