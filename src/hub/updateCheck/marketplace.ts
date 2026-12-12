// The newest version of a GitHub marketplace install: one small HTTPS GET of the raw plugin.json (author's
// decision 1 in docs/superpowers/specs/2026-12-10-new-version-notice-design.md). Public repositories only, no
// credentials. Node's fetch ignores proxy settings, so behind a proxy the check fails quietly ('network' or
// 'timeout'). Errors are short fixed strings for the hub log: never a URL, a path or the error's own text.
import type { CheckResult, MarketplaceInstall } from '../../shared/updateCheck.js';
import { VERSION_RE } from './install.js';

const DEFAULT_TIMEOUT_MS = 15_000;
/** The real file is ~400 bytes. */
export const MAX_BODY = 64 * 1024;

/** GitHub owner (letters, digits, hyphens) / repository name. */
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
/** One segment of a ref or a plugin path. */
const SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const MAX_PATH = 200;

const goodSegments = (s: string) => s.split('/').every((seg) => SEGMENT_RE.test(seg) && seg !== '.' && seg !== '..');

export function validRepo(repo: string): boolean {
  if (!REPO_RE.test(repo)) return false;
  const name = repo.slice(repo.indexOf('/') + 1);
  return name !== '.' && name !== '..';
}

/** A branch, tag or commit: segments of [A-Za-z0-9._-], no `..`, not starting with `-`. */
export function validRef(ref: string): boolean {
  return ref.length > 0 && ref.length <= MAX_PATH && !ref.startsWith('-') && !ref.includes('..') && goodSegments(ref);
}

/** The plugin folder inside the repository: '' (the root) or segments of [A-Za-z0-9._-], no `.` or `..`. */
export function validPluginPath(p: string): boolean {
  return p === '' || (p.length <= MAX_PATH && goodSegments(p));
}

/** The raw URL of the plugin's plugin.json, or null when a value is not safe to put in it. */
export function rawPluginJsonUrl(install: MarketplaceInstall): string | null {
  const ref = install.ref ?? 'HEAD';
  if (!validRepo(install.repo) || !validRef(ref) || !validPluginPath(install.pluginPath)) return null;
  const dir = install.pluginPath ? `${install.pluginPath}/` : '';
  return `https://raw.githubusercontent.com/${install.repo}/${ref}/${dir}.claude-plugin/plugin.json`;
}

class TooLarge extends Error {}

/** The body as text, at most `max` bytes read (content-length may be absent or wrong). */
async function readCapped(res: Response, max: number): Promise<string> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    throw new TooLarge();
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * The version in the marketplace's plugin.json on GitHub (`ref`, else the default branch). Never throws. Errors:
 * `bad-install` (repo, ref or plugin path rejected before any request), `timeout`, `network`, `http-<status>`
 * (redirects included: they are not followed), `too-large`, `bad-json`, `bad-version`.
 */
export async function checkMarketplace(install: MarketplaceInstall, deps: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<CheckResult> {
  const url = rawPluginJsonUrl(install);
  if (!url) return { ok: false, error: 'bad-install' };
  const doFetch = deps.fetch ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let text: string;
  try {
    const res = await doFetch(url, { signal: controller.signal, credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer' });
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, error: `http-${res.status}` };
    }
    text = await readCapped(res, MAX_BODY);
  } catch (e) {
    if (timedOut) return { ok: false, error: 'timeout' };
    return { ok: false, error: e instanceof TooLarge ? 'too-large' : 'network' };
  } finally {
    clearTimeout(timer);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'bad-json' };
  }
  const version = json && typeof json === 'object' && !Array.isArray(json) && Object.hasOwn(json, 'version') ? (json as { version: unknown }).version : undefined;
  if (typeof version !== 'string' || !VERSION_RE.test(version)) return { ok: false, error: 'bad-version' };
  return { ok: true, latest: version };
}
