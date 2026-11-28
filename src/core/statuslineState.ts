import crypto from 'node:crypto';
import { paths } from './paths.js';
import { readJson, writeJsonAtomic } from './fsAtomic.js';
import { installSecret, loadSecret } from './secret.js';

export type StatusLine = { type?: unknown; command?: unknown; padding?: unknown; [k: string]: unknown };
/** What `/cc usage on` replaced in settings.json: null when there was no status line. */
export type StatuslineState = { original: StatusLine | null };
/**
 * As read: `signed` is true only when the file carries a valid signature made with the install secret. The
 * wrapper runs `original.command` through the shell at every status line refresh, so a file merely written
 * into the state folder (by another program, or by an action Claude was tricked into) must never be run, nor
 * put back into settings.json by `usage off`.
 */
export type StatuslineRead = StatuslineState & { signed: boolean };

const mac = (secret: string, original: StatusLine | null) =>
  crypto.createHmac('sha256', secret).update(`statusline-v1|${JSON.stringify(original)}`).digest('hex');

/** Records the status line `/cc usage on` replaced, signed with the install secret. */
export async function writeStatuslineState(original: StatusLine | null): Promise<void> {
  const secret = await installSecret();
  await writeJsonAtomic(paths().statuslineFile, { original, sig: mac(secret, original) });
}

/** Kept apart from hooks/statusline.ts so the wrapper, which runs at every status line refresh, stays small. */
export async function readStatuslineState(): Promise<StatuslineRead | null> {
  const d = await readJson<StatuslineState & { sig?: unknown }>(paths().statuslineFile);
  if (!d || typeof d !== 'object' || !('original' in d)) return null;
  const o = d.original;
  const original = o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  let signed = false;
  if (typeof d.sig === 'string') {
    const s = await loadSecret({ tries: 2, delayMs: 50 });
    if (s.ok) {
      // Over the value as stored (d.original), so a non-object stored as original never verifies as null.
      const want = Buffer.from(mac(s.secret, d.original as StatusLine | null));
      const got = Buffer.from(d.sig);
      signed = want.length === got.length && crypto.timingSafeEqual(want, got);
    }
  }
  return { original, signed };
}
