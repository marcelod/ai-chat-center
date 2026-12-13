// AI Chat Center service worker, registered only by the app on a paired phone (spec 2026-12-13-phone-access).
// It shows Web Push notifications sent by the hub (a session name and a fixed phrase, never conversation text),
// opens the session on a tap, and shows a short page when the computer does not answer. It caches nothing else.
const OFFLINE = '/__acc-offline';
const CACHE = 'acc-offline-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The app hands over the offline page in the person's language (the strings live in the app's locale files).
self.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.type !== 'offline-page' || typeof d.html !== 'string' || d.html.length > 4000) return;
  e.waitUntil(
    caches.open(CACHE).then((c) => c.put(OFFLINE, new Response(d.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } }))),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
});

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = {};
  }
  const title = typeof d.title === 'string' && d.title ? d.title : 'AI Chat Center';
  const sid = typeof d.sid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(d.sid) ? d.sid : null;
  e.waitUntil(
    self.registration.showNotification(title, {
      body: typeof d.body === 'string' ? d.body : '',
      tag: typeof d.tag === 'string' ? d.tag : undefined,
      icon: '/icons/icon-192.png',
      data: { sid },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const sid = e.notification.data && e.notification.data.sid;
  e.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if (sid) c.postMessage({ type: 'open', sid });
        return c.focus();
      }
      return self.clients.openWindow(sid ? `/?open=${encodeURIComponent(sid)}` : '/');
    })(),
  );
});
