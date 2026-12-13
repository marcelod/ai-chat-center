/**
 * The app opened on a paired phone, through the hub's phone listener (spec 2026-12-13-phone-access). The computer's
 * own app is always `http://127.0.0.1`; only the phone listener speaks HTTPS. On a phone there is no token: the
 * device credential is an HttpOnly cookie the browser sends by itself, and every change carries `X-ACC-Device`.
 */
export const isPhone = (): boolean => {
  try {
    return window.location.protocol === 'https:';
  } catch {
    return false;
  }
};
