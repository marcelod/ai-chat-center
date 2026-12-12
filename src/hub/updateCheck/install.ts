// Which AI Chat Center install the hub runs from, for the new version notice (spec
// docs/superpowers/specs/2026-12-10-new-version-notice-design.md, "Which install the hub checks"). Read only: like
// src/core/pluginInstall.ts, nothing here writes Claude Code's files. Synchronous, never throws, no logging.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN_ID } from '../../core/pluginInstall.js';
import { compareVersions } from '../../shared/version.js';
import type { PluginInstall } from '../../shared/updateCheck.js';

/** Larger than any real record; a bigger file is not read. */
const MAX_FILE = 1024 * 1024;
/** The only version form accepted from the files on disk (and from upstream). */
export const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Reads a small text file, or undefined (missing, not a file, too large, unreadable). */
export type ReadFile = (p: string) => string | undefined;

export interface InstallOptions {
  /** The plugin root (the folder with .claude-plugin/plugin.json). Default: the parent of the hub bundle's folder. */
  pluginRoot?: string;
  /**
   * The Claude config dir that confirms a folder install (default ~/.claude, the dir a `claude` process the hub
   * starts uses: the hub strips CLAUDE_CONFIG_DIR). A marketplace install takes its config dir from the plugin
   * root's path instead.
   */
  configDir?: string;
  readFile?: ReadFile;
}

export function readSmallFile(p: string): string | undefined {
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || st.size > MAX_FILE) return undefined;
    return fs.readFileSync(p, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * The hub bundle is `<plugin root>/dist/hub.mjs`. Run from the source tree (tests, tsx) this gives `src/hub`, which
 * has no .claude-plugin/plugin.json, so hubInstall answers null there.
 */
export const defaultPluginRoot = (): string => path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined);
const field = (o: Obj | undefined, k: string): unknown => (o && Object.hasOwn(o, k) ? o[k] : undefined);
const nonEmpty = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function readJson(file: string, readFile: ReadFile): unknown {
  const text = readFile(file);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

const norm = (p: string) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));

/** True when `inner` is `outer` or inside it (by path, not by string prefix). */
export function isInside(outer: string, inner: string): boolean {
  const rel = path.relative(norm(outer), norm(inner));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** `<configDir>/plugins/cache/<marketplace>/<plugin>/<version>` → its parts, or null for any other path. */
export function cacheLocation(root: string): { configDir: string; marketplace: string; plugin: string } | null {
  const version = path.resolve(root);
  const pluginDir = path.dirname(version);
  const mktDir = path.dirname(pluginDir);
  const cacheDir = path.dirname(mktDir);
  const pluginsDir = path.dirname(cacheDir);
  const configDir = path.dirname(pluginsDir);
  const same = (a: string, b: string) => (process.platform === 'win32' ? a.toLowerCase() === b : a === b);
  if (!same(path.basename(cacheDir), 'cache') || !same(path.basename(pluginsDir), 'plugins')) return null;
  const marketplace = path.basename(mktDir);
  const plugin = path.basename(pluginDir);
  if (!marketplace || !plugin || !path.basename(version) || configDir === pluginsDir) return null;
  return { configDir, marketplace, plugin };
}

/**
 * The plugin's folder inside the marketplace repository, from a marketplace.json `source` string: `./plugin` →
 * `plugin`, `./` → `` (the repository root). Null for a path that leaves the repository.
 */
export function pluginPathFrom(source: string): string | null {
  const s = path.posix.normalize(source.replace(/\\/g, '/')).replace(/\/+$/, '');
  if (s === '.' || s === '') return '';
  if (s === '..' || s.startsWith('../') || s.startsWith('/') || /^[A-Za-z]:/.test(s)) return null;
  return s;
}

/** Where the marketplace's plugin lives in its repository: from the local clone's marketplace.json, default `plugin`. */
function marketplacePluginPath(clone: string, plugin: string, readFile: ReadFile): string | null {
  const manifest = asObj(readJson(path.join(clone, '.claude-plugin', 'marketplace.json'), readFile));
  const list = field(manifest, 'plugins');
  if (!Array.isArray(list)) return 'plugin';
  const entry = list.map(asObj).find((p) => field(p, 'name') === plugin);
  if (!entry) return 'plugin';
  const source = field(entry, 'source');
  // An object source (the plugin in another repository or a package): its version is not in this repository.
  return typeof source === 'string' ? pluginPathFrom(source) : null;
}

/** The root of a `directory` or `file` marketplace source (a `file` source names its marketplace.json). */
function folderSourceRoot(source: Obj): string | undefined {
  const kind = field(source, 'source');
  const p = nonEmpty(field(source, 'path'));
  if (!p || !path.isAbsolute(p)) return undefined;
  if (kind === 'directory') return p;
  if (kind !== 'file') return undefined;
  const dir = path.dirname(p);
  return path.basename(dir) === '.claude-plugin' ? path.dirname(dir) : dir;
}

/**
 * The install the hub runs from (spec "Which install the hub checks"), or null when it cannot be checked: a
 * marketplace install whose source is not `github` (the check reads the raw file from GitHub), a cache copy of a
 * directory marketplace, a folder no `directory`/`file` marketplace of the default config dir points at (a copy run
 * by hand, the source tree), or unreadable records.
 */
export function hubInstall(opts: InstallOptions = {}): PluginInstall | null {
  const readFile = opts.readFile ?? readSmallFile;
  const root = path.resolve(opts.pluginRoot ?? defaultPluginRoot());

  const cache = cacheLocation(root);
  if (cache) {
    const known = asObj(readJson(path.join(cache.configDir, 'plugins', 'known_marketplaces.json'), readFile));
    const entry = asObj(field(known, cache.marketplace));
    const source = asObj(field(entry, 'source'));
    if (field(source, 'source') !== 'github') return null;
    const repo = nonEmpty(field(source, 'repo'));
    if (!repo) return null;
    const ref = nonEmpty(field(source, 'ref'));
    const location = nonEmpty(field(entry, 'installLocation'));
    const clone = location && path.isAbsolute(location) ? location : path.join(cache.configDir, 'plugins', 'marketplaces', cache.marketplace);
    const pluginPath = marketplacePluginPath(clone, cache.plugin, readFile);
    if (pluginPath === null) return null;
    return { kind: 'marketplace', configDir: cache.configDir, repo, ...(ref ? { ref } : {}), pluginPath };
  }

  if (!asObj(readJson(path.join(root, '.claude-plugin', 'plugin.json'), readFile))) return null;
  const configDir = opts.configDir ?? path.join(os.homedir(), '.claude');
  const known = asObj(readJson(path.join(configDir, 'plugins', 'known_marketplaces.json'), readFile));
  for (const key of Object.keys(known ?? {})) {
    const source = asObj(field(asObj(field(known, key)), 'source'));
    const base = source && folderSourceRoot(source);
    if (base && isInside(base, root)) return { kind: 'folder', root };
  }
  return null;
}

export interface InstalledVersionOptions {
  readFile?: ReadFile;
  /** The plugin id in installed_plugins.json. Default: from the plugin root's cache path, else ai-chat-center@ai-chat-center. */
  pluginId?: string;
  /** Default: as in hubInstall. Only used to find the plugin id. */
  pluginRoot?: string;
}

/**
 * The version on disk, or undefined. Marketplace: the newest `x.y.z` among the plugin's entries in that config
 * dir's installed_plugins.json (one per scope). Folder: `<root>/.claude-plugin/plugin.json`.
 */
export function installedVersion(install: PluginInstall, opts: InstalledVersionOptions = {}): string | undefined {
  const readFile = opts.readFile ?? readSmallFile;
  if (install.kind === 'folder') {
    const v = field(asObj(readJson(path.join(install.root, '.claude-plugin', 'plugin.json'), readFile)), 'version');
    return typeof v === 'string' && VERSION_RE.test(v) ? v : undefined;
  }
  const cache = cacheLocation(opts.pluginRoot ?? defaultPluginRoot());
  const id = opts.pluginId ?? (cache && norm(cache.configDir) === norm(install.configDir) ? `${cache.plugin}@${cache.marketplace}` : PLUGIN_ID);
  const record = asObj(readJson(path.join(install.configDir, 'plugins', 'installed_plugins.json'), readFile));
  const entries = field(asObj(field(record, 'plugins')), id);
  if (!Array.isArray(entries)) return undefined;
  let best: string | undefined;
  for (const e of entries) {
    const v = field(asObj(e), 'version');
    if (typeof v === 'string' && VERSION_RE.test(v) && (best === undefined || compareVersions(v, best) > 0)) best = v;
  }
  return best;
}
