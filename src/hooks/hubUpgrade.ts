import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { paths } from '../core/paths.js';
import { isAlive as pidAlive, acquireLock, releaseLock } from '../core/lock.js';
import { loadConfig as loadUserConfig, type Config } from '../core/config.js';
import { VERSION } from '../core/version.js';
import { compareVersions } from '../shared/version.js';
import { hubSpawnOptions, replaceOlderHub, type EnsureHubOptions } from './ensureHub.js';
import { launchAppWindow } from './openWindow.js';

/**
 * Hub swap without /cc (backlog "Hub trocar de versão sem /cc"). A hub of an older plugin version used to
 * keep running until someone typed /cc. Now the prompt hook of a connected session checks, with one file
 * read, whether the hub recorded in hub.json is older than its own plugin; when it is, it starts a detached
 * helper (`hook.mjs hub-upgrade`) and returns at once. The helper replaces the hub through the proven
 * ensureHub path (replace only: it never starts a hub where none runs) and, when an app page was open on the
 * old hub and the window setting is on, opens the app window on the new one, as /cc does. The old page gets
 * the hub's `bye` (spec 2026-11-27-old-window-after-update): a /cc window closes itself, a tab says it can be
 * closed.
 *
 * Loops: only a strictly older hub is replaced, so two installed copies never undo each other (the older copy
 * sees a newer version in hub.json and does nothing). An attempt is recorded per hub pid and version, so a swap
 * that cannot complete (an unverifiable hub, a hub that does not start) is not retried by every hook.
 */

/** A swap attempt for the same hub (pid) and the same plugin version is not repeated within this time. */
export const UPGRADE_RETRY_MS = 3600_000;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

const attemptFile = () => path.join(paths().home, 'hub-upgrade.json');
const lockFile = () => path.join(paths().home, 'hub-upgrade.lock');

function readJsonSync(file: string): Record<string, unknown> | null {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface DueOptions {
  version?: string;
  isAlive?: (pid: number) => boolean;
  now?: () => number;
}

/**
 * The cheap check of the prompt hook (file reads only, no request to the hub). True when the recorded hub is
 * alive and older than this plugin (or records no version: hubs before this check), and no attempt was made
 * for that hub by this version in the last UPGRADE_RETRY_MS; the attempt is recorded before returning true.
 */
export function hubUpgradeDue(opts: DueOptions = {}): boolean {
  const version = opts.version ?? VERSION;
  const isAlive = opts.isAlive ?? pidAlive;
  const now = (opts.now ?? Date.now)();
  const hub = readJsonSync(paths().hubJson);
  if (!hub || typeof hub.port !== 'number' || typeof hub.pid !== 'number') return false;
  if (typeof hub.version === 'string' && VERSION_RE.test(hub.version) && compareVersions(hub.version, version) >= 0) return false;
  if (!isAlive(hub.pid)) return false;
  const last = readJsonSync(attemptFile());
  if (last && last.pid === hub.pid && last.version === version && typeof last.at === 'number' && now - last.at < UPGRADE_RETRY_MS) return false;
  try {
    fs.mkdirSync(paths().home, { recursive: true, mode: 0o700 });
    const tmp = `${attemptFile()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ pid: hub.pid, version, at: now }), { mode: 0o600 });
    fs.renameSync(tmp, attemptFile());
  } catch {
    return false; // cannot record the attempt: do not risk a helper on every prompt
  }
  return true;
}

/** Starts `hook.mjs hub-upgrade` detached (the bundle next to this one); the hook does not wait for it. */
export function spawnUpgradeHelper(log: (msg: string) => void = () => {}, spawnFn: typeof spawn = spawn): void {
  const hookPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hook.mjs');
  const child = spawnFn(process.execPath, [hookPath, 'hub-upgrade'], hubSpawnOptions());
  // An async spawn failure must not become an uncaught exception (its stack would reach stderr, i.e. Claude).
  child.on('error', (e) => log(`hub swap: the helper could not start: ${e.message}`));
  child.unref();
}

/** True when an app page is open on the hub (`/api/pair-code` answers `{live: true}`). Asked only of a verified hub. */
export async function appWindowOpen(port: number, token: string): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/pair-code`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(1000),
    });
    if (!r.ok) return false;
    return ((await r.json()) as { live?: unknown } | null)?.live === true;
  } catch {
    return false;
  }
}

export interface UpgradeOptions {
  version?: string;
  /** Default: replaceOlderHub. */
  replace?: (opts: EnsureHubOptions) => Promise<string | null>;
  /** Default: appWindowOpen. */
  windowOpen?: (port: number, token: string) => Promise<boolean>;
  /** Opens the app window for the new hub's URL. Default: launchAppWindow. */
  openWindow?: (url: string) => Promise<unknown>;
  loadConfig?: () => Promise<Config>;
  /** Lines for the hook log (never stderr). */
  log: (msg: string) => void;
}

/** The detached helper. Never throws; one swap at a time (a lock under ~/.ai-chat-center). */
export async function runHubUpgrade(opts: UpgradeOptions): Promise<'upgraded' | 'none' | 'busy' | 'failed'> {
  const version = opts.version ?? VERSION;
  const lock = lockFile();
  try {
    if (!(await acquireLock(lock))) return 'busy';
  } catch (e) {
    opts.log(`hub swap: lock failed: ${(e as Error).message}`);
    return 'failed';
  }
  try {
    let wasOpen = false;
    let replaced = false;
    const url = await (opts.replace ?? replaceOlderHub)({
      version,
      notice: opts.log,
      beforeReplace: async (h) => {
        replaced = true;
        wasOpen = await (opts.windowOpen ?? appWindowOpen)(h.port, h.token).catch(() => false);
      },
    });
    if (!url || !replaced) return 'none';
    opts.log(`hub swap: replaced an older hub with version ${version}`);
    if (wasOpen && (await (opts.loadConfig ?? loadUserConfig)()).openWindow) {
      try {
        await (opts.openWindow ?? ((u: string) => launchAppWindow(u, { onError: opts.log })))(url);
      } catch (e) {
        // Messages from launchAppWindow never carry the token.
        opts.log(`hub swap: the app window could not be opened: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return 'upgraded';
  } catch (e) {
    opts.log(`hub swap failed: ${e instanceof Error ? e.message : String(e)}`);
    return 'failed';
  } finally {
    await releaseLock(lock);
  }
}
