import * as api from './api';

// The app on a paired phone (spec 2026-12-13-phone-access): the service worker (the trust test, Web Push and the
// offline page), the device name, and the commands a phone may type.

/** The slash commands a phone may send: none of them changes a setting (the hub checks the same list). */
export const PHONE_COMMANDS = ['/compact', '/rename'];

export const isIOS = (ua = navigator.userAgent): boolean => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);

/** A name for this phone, from its browser (the computer shows it and may revoke it). */
export function deviceName(ua = navigator.userAgent): string {
  const os = /Android/.test(ua) ? 'Android' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Phone';
  const model = /Android [\d.]+; ([^;)]+)/.exec(ua)?.[1]?.trim();
  const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /EdgA?\//.test(ua) ? 'Edge' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  const base = model && model !== 'K' ? `${os} ${model}` : os;
  return (browser ? `${base} (${browser})` : base).slice(0, 40);
}

/** The `#phone-pair=<code>` the QR carries, read once and cleared from the address bar. */
export function takePairCode(): string | null {
  try {
    const url = new URL(window.location.href);
    const frag = new URLSearchParams(url.hash.replace(/^#/, ''));
    const code = frag.get('phone-pair');
    if (code === null) return null;
    frag.delete('phone-pair');
    const hash = frag.toString();
    window.history.replaceState(null, '', url.pathname + url.search + (hash ? `#${hash}` : ''));
    return /^[0-9a-fA-F]{64}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** The `?open=<session>` a push notification opens, read once. */
export function takeOpenSession(): string | null {
  try {
    const url = new URL(window.location.href);
    const sid = url.searchParams.get('open');
    if (sid === null) return null;
    url.searchParams.delete('open');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return /^[A-Za-z0-9_-]{1,128}$/.test(sid) ? sid : null;
  } catch {
    return null;
  }
}

/**
 * Registers the service worker. It registers only on a page whose certificate the phone trusts (Chrome and Safari
 * refuse it after a certificate warning), so this is also the test of the installed CA.
 */
export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  try {
    if (!('serviceWorker' in navigator)) return null;
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

/** Hands the offline page (in the person's language) to the service worker. */
export function sendOfflinePage(reg: ServiceWorkerRegistration | null, title: string, body: string, lang: string): void {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const html = `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AI Chat Center</title><style>body{font-family:system-ui,sans-serif;background:#0e1015;color:#e6e8ee;margin:0;padding:2rem 1.25rem;line-height:1.5}h1{font-size:1.25rem}p{color:#a3a9b6}</style></head><body><h1>${esc(title)}</h1><p>${esc(body)}</p></body></html>`;
  (reg?.active ?? reg?.waiting ?? reg?.installing)?.postMessage({ type: 'offline-page', html });
}

const b64urlBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export type PushState = 'on' | 'off' | 'unsupported' | 'denied';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification === 'function';
}

/** Turns Web Push on (asks the permission: call it from a tap) or off for this phone. */
export async function setPush(on: boolean, vapidKey: string | undefined): Promise<PushState> {
  if (!pushSupported() || !vapidKey) return 'unsupported';
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (!on) {
    await existing?.unsubscribe().catch(() => false);
    await api.phonePushOff();
    return 'off';
  }
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  // A fresh subscription each time: the hub's key changes after "Reset phone access".
  await existing?.unsubscribe().catch(() => false);
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlBytes(vapidKey) });
  await api.phonePushOn(sub.toJSON());
  return 'on';
}
