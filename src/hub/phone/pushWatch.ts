import type { KeyObject } from 'node:crypto';
import type { Lang } from '../../core/config.js';
import { t } from '../../core/i18n.js';
import { sessionAlert, type AlertStateOf } from '../../shared/sessionAlert.js';
import type { SessionView } from '../../shared/types.js';
import type { Device, PushSubscription } from './devices.js';
import { pushRequest, type PushSender } from './webpush.js';

// Web Push to paired phones with the app closed (spec 2026-12-13-phone-access, 3.8; author decision 6): when a
// session finishes its turn, needs a permission or asks a question. The payload is the session name (cut to 40
// characters) and a fixed phrase: never conversation text. No push while a page of the computer app holds the
// stream, nor to a phone whose own app is open.

export const PUSH_WATCH_MS = 5000;
export const MAX_PUSH_TITLE = 40;

export interface PushWatchOptions {
  /** True while phone access is on. */
  active: () => boolean;
  devices: { withPush(): Promise<Device[]>; setPush(id: string, push: PushSubscription | null): Promise<boolean> };
  listSessions: () => Promise<{ connected: SessionView[] }>;
  /** Pages of the computer app holding the stream. */
  localPages: () => number;
  /** The phone's app is open. */
  deviceStreaming: (id: string) => boolean;
  vapidKey: () => Promise<KeyObject>;
  send: PushSender;
  language: () => Promise<Lang>;
  log: (msg: string) => void;
  now?: () => number;
  everyMs?: number;
}

export const pushTitle = (name: string): string => {
  const chars = [...name];
  return chars.length > MAX_PUSH_TITLE ? `${chars.slice(0, MAX_PUSH_TITLE - 1).join('')}…` : name;
};

export function createPushWatch(o: PushWatchOptions) {
  let prev: Map<string, AlertStateOf> | null = null;
  let running = false;
  let timer: NodeJS.Timeout | null = null;

  const tick = async (): Promise<number> => {
    if (running) return 0;
    running = true;
    try {
      if (!o.active()) return ((prev = null), 0);
      const devices = await o.devices.withPush();
      if (devices.length === 0) return ((prev = null), 0);
      const { connected } = await o.listSessions();
      const before = prev;
      prev = new Map(connected.map((s) => [s.sessionId, { state: s.state, waitingKind: s.waitingKind }]));
      // The first list is the baseline; a computer page in use sees the change itself.
      if (!before || o.localPages() > 0) return 0;
      let targets = devices.filter((d) => !o.deviceStreaming(d.id));
      if (targets.length === 0) return 0;
      const lang = await o.language();
      let sent = 0;
      const dead = new Set<string>();
      for (const s of connected) {
        if (s.scheduleId) continue;
        const was = before.get(s.sessionId);
        const alert = was && sessionAlert(was, s);
        if (!alert) continue;
        const payload = { title: pushTitle(s.name), body: t(lang, `ui.notifications.${alert}`), sid: s.sessionId, tag: `acc-session-${s.sessionId}` };
        const key = await o.vapidKey();
        for (const d of targets) {
          // One device's trouble never stops the pushes to the others.
          let req: ReturnType<typeof pushRequest>;
          try {
            req = pushRequest(d.push!, payload, key, (o.now ?? Date.now)());
          } catch (e) {
            // A subscription it cannot encrypt for (a broken key) never works: forget it; the phone can turn push on again.
            dead.add(d.id);
            await o.devices.setPush(d.id, null).catch(() => false);
            o.log(`phone push: subscription of device ${d.id.slice(0, 8)} is unusable (${(e as Error).message}); it was removed`);
            continue;
          }
          let status: number;
          try {
            status = await o.send(req);
          } catch {
            // No message: it could carry the endpoint, which works as the device's push address.
            o.log(`phone push: sending to device ${d.id.slice(0, 8)} failed`);
            continue;
          }
          if (status === 404 || status === 410) {
            // The browser dropped the subscription: forget it (the phone subscribes again when it turns push on).
            dead.add(d.id);
            await o.devices.setPush(d.id, null).catch(() => false);
            o.log(`phone push: subscription of device ${d.id.slice(0, 8)} is gone`);
          } else if (status < 200 || status >= 300) o.log(`phone push: the push service answered ${status}`);
          else sent++;
        }
        targets = targets.filter((d) => !dead.has(d.id));
      }
      return sent;
    } catch (e) {
      o.log(`phone push failed: ${(e as Error).message}`);
      return 0;
    } finally {
      running = false;
    }
  };

  return {
    tick,
    start() {
      timer = setInterval(() => void tick(), o.everyMs ?? PUSH_WATCH_MS);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
