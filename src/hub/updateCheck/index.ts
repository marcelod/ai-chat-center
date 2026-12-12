// The new version notice (spec 2026-12-10-new-version-notice-design, author's decisions of 2026-12-11): the hub
// looks now and then for a newer version of the plugin it runs from (a GitHub install: the raw plugin.json; a plugin
// folder: a `git fetch` of its branch) and the app offers to update. This file is the scheduler, its cache file
// (`update-check.json` in the state folder) and the answer the app gets; the checks themselves are in
// marketplace.ts and folder.ts, injected so the tests never reach the network or git.
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { paths } from '../../core/paths.js';
import { readJson, writeJsonAtomic } from '../../core/fsAtomic.js';
import { loadConfig } from '../../core/config.js';
import { VERSION } from '../../core/version.js';
import { compareVersions } from '../../shared/version.js';
import type { NewVersion } from '../../shared/types.js';
import { stripUserInfo } from './git.js';
import type { CheckResult, FolderInstall, FolderUpdateResult, MarketplaceInstall, PluginInstall } from '../../shared/updateCheck.js';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** A check every 24 hours (author's decision 3), kept on disk across hub restarts. */
export const CHECK_INTERVAL_MS = DAY;
/** The first look after the hub starts: a check only if the saved one is older than the interval. */
export const FIRST_TICK_MS = 60_000;
/** The tick re-reads the setting at least this often (turning the check back on acts within the hour). */
export const MAX_TICK_MS = HOUR;
/** After this many failures in a row the interval doubles at each new failure, up to MAX_BACKOFF_MS. */
export const BACKOFF_AFTER = 3;
/** Seven days: well below setTimeout's limit (2^31 ms), and the tick never waits more than MAX_TICK_MS anyway. */
export const MAX_BACKOFF_MS = 7 * DAY;
/** A saved check this far in the future (the clock moved back) does not count. */
const CLOCK_SLACK_MS = 5 * 60_000;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export const isPlainVersion = (v: unknown): v is string => typeof v === 'string' && VERSION_RE.test(v);

/** The saved result of the last check (success or failure), in `~/.ai-chat-center/update-check.json`. */
export type UpdateCache = { checkedAt: number; kind: PluginInstall['kind']; current: string; latest?: string; failures?: number };

/** How long after the last check the next one is due: 24 h, then doubling after BACKOFF_AFTER failures in a row. */
export function intervalAfter(failures: number): number {
  if (!(failures >= BACKOFF_AFTER)) return CHECK_INTERVAL_MS;
  return Math.min(CHECK_INTERVAL_MS * 2 ** (failures - BACKOFF_AFTER + 1), MAX_BACKOFF_MS);
}

/** `AI_CHAT_CENTER_NO_UPDATE_CHECK=1` (any value but empty, 0 or false) turns the check off whatever the config says. */
export function updateCheckOffByEnv(env: Record<string, string | undefined> = process.env): boolean {
  const v = env.AI_CHAT_CENTER_NO_UPDATE_CHECK?.trim().toLowerCase();
  return v !== undefined && v !== '' && v !== '0' && v !== 'false';
}

/**
 * A line for the hub log: the home folder becomes ~ and the user info of a URL (`user:token@`) is removed. The hub's
 * log wrapper masks the app's own secrets on top of this.
 */
export function forLog(msg: string, home: string = os.homedir()): string {
  let s = stripUserInfo(msg);
  if (home && home !== '/') s = s.split(home).join('~');
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > 500 ? `${s.slice(0, 499)}…` : s;
}

function validCache(raw: unknown): UpdateCache | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.checkedAt !== 'number' || !Number.isFinite(c.checkedAt)) return null;
  if (c.kind !== 'marketplace' && c.kind !== 'folder') return null;
  if (!isPlainVersion(c.current)) return null;
  const failures = typeof c.failures === 'number' && Number.isInteger(c.failures) && c.failures > 0 ? c.failures : undefined;
  return {
    checkedAt: c.checkedAt,
    kind: c.kind,
    current: c.current,
    ...(isPlainVersion(c.latest) ? { latest: c.latest } : {}),
    ...(failures ? { failures } : {}),
  };
}

export interface UpdateCheckDeps {
  /** The install the hub runs from (hubInstall); null: a copy run by hand or a test, nothing is checked. */
  install: () => PluginInstall | null;
  /** The version on disk for that install (installedVersion). */
  installedVersion: (install: PluginInstall) => string | undefined;
  checkMarketplace: (install: MarketplaceInstall) => Promise<CheckResult>;
  /** `note` takes git's first error line for the hub log (the scheduler passes its redacting log). */
  checkFolder: (install: FolderInstall, note: (line: string) => void) => Promise<CheckResult>;
  /** Whether the check is on: the `checkUpdates` config and the environment variable. Read at every tick. */
  enabled?: () => Promise<boolean>;
  readCache?: () => Promise<unknown>;
  writeCache?: (c: UpdateCache) => Promise<void>;
  /** The hub's own version (default VERSION). */
  version?: string;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  /** The hub's log (already masking the app's secrets). */
  log: (msg: string) => void;
  home?: string;
}

export interface UpdateChecker {
  /** Loads the saved result (a notice found before a restart shows at once), then ticks. */
  start(): Promise<void>;
  stop(): void;
  /** The answer for the app: a version newer than the one installed, or undefined. */
  newVersion(): NewVersion | undefined;
  /** The newest of the hub's version and the installed one. */
  current(): string;
  install(): PluginInstall | null;
  /** Re-reads the installed version (after an update: the notice goes when it caught up). No network. */
  refresh(): void;
  /** Called when newVersion() changes; returns the unsubscribe. */
  onChange(fn: () => void): () => void;
  /** One tick now (tests; the timer calls it too). Never two at once. */
  tick(): Promise<void>;
}

export async function defaultEnabled(): Promise<boolean> {
  if (updateCheckOffByEnv()) return false;
  return (await loadConfig()).checkUpdates;
}

const cacheFile = () => path.join(paths().home, 'update-check.json');

export function createUpdateChecker(deps: UpdateCheckDeps): UpdateChecker {
  const version = deps.version ?? VERSION;
  const now = deps.now ?? Date.now;
  const home = deps.home ?? os.homedir();
  const enabled = deps.enabled ?? defaultEnabled;
  const readCache = deps.readCache ?? (() => readJson<unknown>(cacheFile()));
  const writeCache = deps.writeCache ?? ((c: UpdateCache) => writeJsonAtomic(cacheFile(), c));
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms).unref());
  const clearTimer = deps.clearTimer ?? ((t: unknown) => clearTimeout(t as NodeJS.Timeout));
  const log = (msg: string) => deps.log(`update check: ${forLog(msg, home)}`);

  let install: PluginInstall | null | undefined;
  const getInstall = (): PluginInstall | null => {
    if (install === undefined) {
      try {
        install = deps.install();
      } catch (e) {
        log(`the install could not be read: ${(e as Error).message}`);
        install = null;
      }
    }
    return install;
  };
  const readCurrent = (): string => {
    const i = getInstall();
    let disk: string | undefined;
    try {
      disk = i ? deps.installedVersion(i) : undefined;
    } catch {
      disk = undefined;
    }
    return isPlainVersion(disk) && compareVersions(disk, version) > 0 ? disk : version;
  };

  let cache: UpdateCache | null = null;
  let current = version;
  let on = false;
  let stopped = false;
  let timer: unknown = null;
  let running: Promise<void> | null = null;
  let lastAnswer = 'null';
  const listeners = new Set<() => void>();

  const newVersion = (): NewVersion | undefined => {
    const i = getInstall();
    if (!on || !i || !cache?.latest || cache.kind !== i.kind) return undefined;
    return compareVersions(cache.latest, current) > 0 ? { version: cache.latest, kind: i.kind } : undefined;
  };
  const emitIfChanged = () => {
    const answer = JSON.stringify(newVersion() ?? null);
    if (answer === lastAnswer) return;
    lastAnswer = answer;
    for (const fn of listeners) {
      try {
        fn();
      } catch (e) {
        log(`a listener failed: ${(e as Error).message}`);
      }
    }
  };
  const readEnabled = async () => {
    try {
      return await enabled();
    } catch {
      return true; // an unreadable config is the default: on
    }
  };
  const due = (i: PluginInstall, t: number): boolean => {
    if (!cache || cache.kind !== i.kind) return true;
    if (cache.checkedAt > t + CLOCK_SLACK_MS) return true;
    return t - cache.checkedAt >= intervalAfter(cache.failures ?? 0);
  };

  const check = async (i: PluginInstall) => {
    let r: CheckResult;
    try {
      r = i.kind === 'marketplace' ? await deps.checkMarketplace(i) : await deps.checkFolder(i, (line) => log(line));
    } catch (e) {
      r = { ok: false, error: (e as Error).message };
    }
    const at = now();
    const same = cache && cache.kind === i.kind ? cache : null;
    if (r && r.ok === true && isPlainVersion(r.latest)) {
      cache = { checkedAt: at, kind: i.kind, current, latest: r.latest };
    } else {
      const error = r && r.ok === true ? `not a version: ${String(r.latest).slice(0, 40)}` : String(r?.error ?? 'no answer');
      const failures = (same?.failures ?? 0) + 1;
      // A failed check keeps the previous answer: the notice never goes away because the network did.
      cache = { checkedAt: at, kind: i.kind, current, ...(same?.latest ? { latest: same.latest } : {}), failures };
      log(`${i.kind} check failed (${failures} in a row): ${error}`);
    }
    try {
      await writeCache(cache);
    } catch (e) {
      log(`the result could not be saved: ${(e as Error).message}`);
    }
  };

  const schedule = (ms: number) => {
    if (stopped) return;
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      void tick();
    }, ms);
  };
  const nextDelay = (): number => {
    const i = getInstall();
    if (!on || !i || !cache || cache.kind !== i.kind) return MAX_TICK_MS;
    const left = cache.checkedAt + intervalAfter(cache.failures ?? 0) - now();
    return Math.min(MAX_TICK_MS, Math.max(FIRST_TICK_MS, left));
  };

  const tickOnce = async () => {
    on = await readEnabled();
    // Off: nothing else (no request, the cache file untouched); the notice goes away.
    if (!on) return;
    const i = getInstall();
    if (!i) return;
    current = readCurrent();
    if (due(i, now())) await check(i);
  };
  const tick = (): Promise<void> => {
    if (running) return running;
    running = (async () => {
      try {
        await tickOnce();
      } catch (e) {
        log(`the tick failed: ${(e as Error).message}`);
      } finally {
        emitIfChanged();
        running = null;
        schedule(nextDelay());
      }
    })();
    return running;
  };

  return {
    async start() {
      const i = getInstall();
      if (!i) {
        log('the hub does not run from an installed plugin: nothing is checked');
        return;
      }
      // Which install was found (no path, no repository): the hub log says what the check would look at.
      log(i.kind === 'folder' ? 'the hub runs from a plugin folder (git)' : 'the hub runs from a GitHub install');
      try {
        cache = validCache(await readCache());
      } catch {
        cache = null;
      }
      on = await readEnabled();
      current = on ? readCurrent() : version;
      emitIfChanged();
      schedule(FIRST_TICK_MS);
    },
    stop() {
      stopped = true;
      if (timer !== null) clearTimer(timer);
      timer = null;
      listeners.clear();
    },
    newVersion,
    current: () => current,
    install: getInstall,
    refresh() {
      current = readCurrent();
      emitIfChanged();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    tick,
  };
}

/**
 * After a plugin folder was fast-forwarded: the hub asks for its own replacement by starting the upgrade helper of
 * the NEW files (`node <plugin root>/dist/hook.mjs hub-upgrade`, the one the prompt hook starts). That helper carries
 * the new VERSION, so replaceOlderHub sees this hub as older, stops it (the open pages get `bye`) and starts the new
 * hub. Detached: it outlives this process.
 */
export function startHubSwap(install: FolderInstall, log: (msg: string) => void, spawnFn: typeof spawn = spawn): void {
  try {
    const hookPath = path.join(install.root, 'dist', 'hook.mjs');
    const child = spawnFn(process.execPath, [hookPath, 'hub-upgrade'], { detached: true, stdio: 'ignore', windowsHide: true, cwd: os.homedir() });
    child.on('error', (e) => log(`hub swap after the folder update: the helper could not start: ${e.message}`));
    child.unref();
  } catch (e) {
    log(`hub swap after the folder update: the helper could not start: ${(e as Error).message}`);
  }
}

/** What the routes need from the update check (HubOptions.updates). */
export interface HubUpdates {
  newVersion(): NewVersion | undefined;
  current(): string;
  install(): PluginInstall | null;
  refresh(): void;
  onChange(fn: () => void): () => void;
  /** `note` takes git's first error line (it may hold paths or a URL): the caller redacts it for the hub log. */
  updateFolder(install: FolderInstall, note?: (line: string) => void): Promise<FolderUpdateResult>;
  /** Starts the hub's own swap after a folder update (startHubSwap). */
  swapHub(install: FolderInstall): void;
}
