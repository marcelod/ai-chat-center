// Start templates that come from Claude Code plugins (spec 2026-12-29-start-template-plugins). Which plugins are
// enabled for a folder is answered by `claude plugin list --json`, run in that folder: it applies the scopes and the
// user, project and local settings as a session there would. What each plugin offers is then read from its own folder,
// by the rules seen in Claude Code 2.1.358. Whatever is not certain is left out. Read only; no path leaves the hub.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isCcCommand } from '../core/ccCommand.js';
import type { StartTemplate } from '../shared/types.js';
import { isUncPath, isValidCommand, runClaudeProcess, type BgDeps } from './bgSessions.js';
import { brief, entries, isTemplateName, parseFrontmatter, readHead, type Frontmatter } from './startTemplates.js';

/** An enabled plugin: its id (`name@marketplace`), the folder Claude Code loads it from and its installed copy. */
export type EnabledPlugin = { id: string; root: string; installPath: string };
/** The plugins enabled for a session in `cwd`, or null when they cannot be told. */
export type PluginLookup = (cwd: string, configDir: string | undefined) => Promise<EnabledPlugin[] | null>;

/** At most this many plugins are read, and this many of their skills and agents listed (each kind on its own). */
export const MAX_PLUGINS = 60;
export const MAX_PLUGIN_SKILLS = 200;
export const MAX_PLUGIN_AGENTS = 100;
/** At most this many files (8 KB of each) and folders are read for one listing, all plugins together. */
const MAX_FILES = 1000;
/** How deep `commands/` and `agents/` subfolders are followed (`commands/a/b.md` is `/plugin:a:b`). */
const MAX_DEPTH = 3;
/** A larger manifest or install record is not read. */
const MAX_JSON = 1024 * 1024;
const LIST_TIMEOUT_MS = 10_000;
/** The answer of claude is asked again after this long, even when no file it depends on changed. */
export const PLUGIN_LIST_TTL_MS = 5 * 60_000;
const MAX_CACHED = 50;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** The name before the `:` of a plugin's skills and agents. */
const isPluginName = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v);

/**
 * The enabled plugins of `claude plugin list --json`, or null when it is not the expected list. Left out: disabled
 * ones, those with a load error (what of them loads is not certain) and those with no folder (built into Claude Code
 * or synced from claude.ai). `readFromFolder`: a folder marketplace, whose plugins are not read from the copy.
 */
export function parsePluginList(stdout: string): EnabledPlugin[] | null {
  let list: unknown;
  try {
    list = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const out: EnabledPlugin[] = [];
  for (const p of list) {
    if (!isObject(p) || p.enabled !== true || typeof p.id !== 'string') continue;
    if (Array.isArray(p.errors) && p.errors.length > 0) continue;
    const { installPath, readFromFolder } = p;
    if (typeof installPath !== 'string' || !path.isAbsolute(installPath)) continue;
    if (readFromFolder !== undefined && (typeof readFromFolder !== 'string' || !path.isAbsolute(readFromFolder))) continue;
    out.push({ id: p.id, root: readFromFolder ?? installPath, installPath });
  }
  return out;
}

export interface PluginLookupDeps extends BgDeps {
  now?: () => number;
  log?: (msg: string) => void;
}

/**
 * `claude plugin list --json` in the session's folder, about half a second. The answer is kept while the settings and
 * plugin records it depends on are unchanged (and at most PLUGIN_LIST_TTL_MS), and calls at the same time share one
 * run. A failure gives null and is not kept.
 */
export function createPluginLookup(deps: PluginLookupDeps = {}): PluginLookup {
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { mark: string; at: number; list: Promise<EnabledPlugin[] | null> }>();
  const stamp = async (file: string) => {
    try {
      const st = await fs.stat(file);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return '-';
    }
  };
  const run = async (cwd: string, configDir: string | undefined): Promise<EnabledPlugin[] | null> => {
    const r = await runClaudeProcess(['plugin', 'list', '--json'], cwd, configDir, { ...deps, maxStdout: MAX_JSON }, LIST_TIMEOUT_MS);
    const list = 'error' in r || r.code !== 0 ? null : parsePluginList(r.stdout);
    if (!list) deps.log?.(`claude plugin list failed: ${'error' in r ? r.error : r.code !== 0 ? `exit code ${r.code}` : 'unexpected output'}`);
    return list;
  };
  return async (cwd, configDir) => {
    // cmd.exe would run it in another folder, with other settings; no session starts there either (runBg).
    if ((deps.platform ?? process.platform) === 'win32' && isUncPath(cwd)) return null;
    const userDir = configDir ?? path.join(deps.home ?? os.homedir(), '.claude');
    const files = [
      path.join(userDir, 'settings.json'),
      path.join(userDir, 'settings.local.json'),
      path.join(userDir, 'plugins', 'installed_plugins.json'),
      path.join(userDir, 'plugins', 'known_marketplaces.json'),
      path.join(cwd, '.claude', 'settings.json'),
      path.join(cwd, '.claude', 'settings.local.json'),
    ];
    const mark = (await Promise.all(files.map(stamp))).join('|');
    const key = `${configDir ?? ''}\0${cwd}`;
    const hit = cache.get(key);
    if (hit && hit.mark === mark && now() - hit.at < PLUGIN_LIST_TTL_MS) return hit.list;
    const entry = { mark, at: now(), list: run(cwd, configDir).catch(() => null) };
    cache.delete(key);
    cache.set(key, entry);
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
    const list = await entry.list;
    if (!list && cache.get(key) === entry) cache.delete(key);
    return list;
  };
}

async function readJsonFile(file: string): Promise<unknown> {
  const st = await fs.stat(file);
  if (!st.isFile() || st.size > MAX_JSON) throw new Error('not a readable JSON file');
  return JSON.parse(await fs.readFile(file, 'utf8')) as unknown;
}

type Component = 'skills' | 'agents' | 'commands';
/** Paths a manifest declares for a component: none (undefined), a list, or null for a form not known here. */
function declared(from: Record<string, unknown> | undefined, key: Component): string[] | null | undefined {
  const v = from?.[key];
  if (v === undefined) return undefined;
  if (typeof v === 'string') return [v];
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null;
}

/**
 * What the marketplace entry declares for each installed copy (`<id>\0<installPath>`), from Claude Code's record
 * (`entryDeclarations` in installed_plugins.json): some plugins name their skills only there, and `claude plugin
 * list` does not show it. Unreadable: nothing, and those skills are not offered.
 */
async function entryDeclarations(userDir: string): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  try {
    const plugins = ((await readJsonFile(path.join(userDir, 'plugins', 'installed_plugins.json'))) as { plugins?: unknown } | null)?.plugins;
    if (!isObject(plugins)) return out;
    for (const [id, list] of Object.entries(plugins)) {
      if (!Array.isArray(list)) continue;
      for (const e of list) if (isObject(e) && typeof e.installPath === 'string' && isObject(e.entryDeclarations)) out.set(`${id}\0${e.installPath}`, e.entryDeclarations);
    }
  } catch {
    /* no record */
  }
  return out;
}

/** Reads the files of one plugin, never one outside its folder, also through a symbolic link. */
class PluginReader {
  constructor(
    private readonly root: string,
    private readonly budget: { files: number },
  ) {}

  /** The real path of `rel` (from the plugin's folder) when it exists inside the folder, else null. */
  async inside(...rel: string[]): Promise<string | null> {
    try {
      const real = await fs.realpath(path.resolve(this.root, ...rel));
      const r = path.relative(this.root, real);
      return r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r) ? null : real;
    } catch {
      return null;
    }
  }

  /** The start of a file, and its frontmatter (null: none, or not closed within what is read). */
  async head(...rel: string[]): Promise<{ fm: Frontmatter | null; opened: boolean } | null> {
    const file = await this.inside(...rel);
    if (!file || this.budget.files <= 0) return null;
    this.budget.files--;
    const text = await readHead(file);
    return text === null ? null : { fm: parseFrontmatter(text), opened: /^\uFEFF?---\s*(\r?\n|$)/.test(text) };
  }

  async list(...rel: string[]): Promise<string[]> {
    const dir = await this.inside(...rel);
    if (!dir || this.budget.files <= 0) return [];
    this.budget.files--;
    return entries(dir);
  }

  async isLink(...rel: string[]): Promise<boolean> {
    return fs.lstat(path.resolve(this.root, ...rel)).then((st) => st.isSymbolicLink(), () => false);
  }

  /** The `.md` files of a folder and its subfolders, with the subfolders' names. Links are left out, as Claude Code does. */
  async markdown(dir: string, prefix: string[] = []): Promise<Array<{ file: string; prefix: string[] }>> {
    const out: Array<{ file: string; prefix: string[] }> = [];
    for (const n of await this.list(dir)) {
      const file = path.join(dir, n);
      if (await this.isLink(file)) continue;
      if (n.endsWith('.md')) out.push({ file, prefix });
      else if (prefix.length < MAX_DEPTH) out.push(...(await this.markdown(file, [...prefix, n])));
    }
    return out;
  }
}

/** A plugin's name (`plugin:` in what is typed) and what it offers; null when its manifest cannot be trusted. */
async function readPlugin(p: EnabledPlugin, entry: Record<string, unknown> | undefined, budget: { files: number }, withSkills: boolean) {
  const root = await fs.realpath(p.root).catch(() => null);
  if (!root) return null;
  const r = new PluginReader(root, budget);
  let manifest: Record<string, unknown> | undefined;
  const manifestFile = path.join('.claude-plugin', 'plugin.json');
  if (await fs.lstat(path.join(root, manifestFile)).then(() => true, () => false)) {
    const file = await r.inside(manifestFile);
    const json = file ? await readJsonFile(file).catch(() => null) : null;
    if (!isObject(json)) return null;
    manifest = json;
  }
  // The manifest's name wins over the marketplace's; without a manifest it is the marketplace's.
  const plugin = manifest?.name ?? p.id.slice(0, Math.max(0, p.id.lastIndexOf('@')));
  if (!isPluginName(plugin)) return null;
  const found = new Map<string, StartTemplate>();
  const add = (kind: StartTemplate['kind'], parts: string[], fm: Frontmatter | null) => {
    // Each part on its own: a `:` inside one would make it look like another plugin's or subfolder's.
    if (!parts.every(isPluginName) || fm?.userInvocable === false) return;
    const name = [plugin, ...parts].join(':');
    if (!isTemplateName(name) || found.has(`${kind}:${name}`)) return;
    if (kind === 'skill' && (!isValidCommand(`/${name}`) || isCcCommand(`/${name}`) !== null)) return;
    const description = brief(fm?.description);
    found.set(`${kind}:${name}`, { kind, name, scope: 'plugin', plugin, ...(description ? { description } : {}) });
  };
  /** The default folder, unless the manifest names others; the marketplace's always add to them. */
  const sources = (key: 'agents' | 'commands'): string[] => {
    const own = declared(manifest, key);
    return [...(own === undefined ? [key] : (own ?? [])), ...(declared(entry, key) ?? [])];
  };

  if (withSkills) {
    /** The skill files already taken: Claude Code loads each once, a linked folder not again under its other name. */
    const taken = new Set<string>();
    const isNew = async (...rel: string[]) => {
      const file = await r.inside(...rel);
      if (!file || taken.has(file)) return false;
      taken.add(file);
      return true;
    };
    /** `<dir>/<name>/SKILL.md`: the folder's name is what is typed, whatever the frontmatter says. */
    const skillsOf = async (dir: string) => {
      const plain: string[] = [];
      const linked: string[] = [];
      for (const n of await r.list(dir)) ((await r.isLink(dir, n)) ? linked : plain).push(n);
      for (const n of [...plain, ...linked]) {
        if (!(await isNew(dir, n, 'SKILL.md'))) continue;
        const h = await r.head(dir, n, 'SKILL.md');
        if (h?.fm) add('skill', [n], h.fm);
      }
    };
    /** A folder that is itself one skill goes by the frontmatter's name. */
    const single = async (dir: string): Promise<boolean> => {
      if (!(await r.inside(dir, 'SKILL.md'))) return false;
      if (!(await isNew(dir, 'SKILL.md'))) return true;
      const h = await r.head(dir, 'SKILL.md');
      if (h?.fm?.name) add('skill', [h.fm.name], h.fm);
      return true;
    };
    const extra = [...(declared(manifest, 'skills') ?? []), ...(declared(entry, 'skills') ?? [])];
    const hasDefault = (await r.inside('skills')) !== null;
    if (hasDefault) await skillsOf('skills');
    else if (extra.length === 0) await single('.');
    for (const dir of extra) if (!(await single(dir))) await skillsOf(dir);
    // Commands are typed the same way, by their file name; a frontmatter is optional in them.
    for (const src of sources('commands')) {
      const files = src.endsWith('.md') ? [{ file: src, prefix: [] }] : await r.markdown(src);
      for (const { file, prefix } of files) {
        const h = await r.head(file);
        if (h && (h.fm || !h.opened)) add('skill', [...prefix, path.basename(file, '.md')], h.fm);
      }
    }
  }
  for (const src of sources('agents')) {
    const files = src.endsWith('.md') ? [{ file: src, prefix: [] }] : await r.markdown(src);
    for (const { file, prefix } of files) {
      const h = await r.head(file);
      if (h?.fm) add('agent', [...prefix, h.fm.name ?? path.basename(file, '.md')], h.fm);
    }
  }
  return { plugin, root, templates: [...found.values()] };
}

export interface PluginTemplatesOptions {
  plugins: EnabledPlugin[];
  /** The Claude config dir, for its record of installed plugins. */
  userDir: string;
  /** False on Windows: only agents (see listTemplates). */
  skills?: boolean;
}

/** The skills (commands included) and agents of enabled plugins, skills first, by plugin and name. */
export async function listPluginTemplates(o: PluginTemplatesOptions): Promise<StartTemplate[]> {
  // The same plugin installed in two scopes is listed twice.
  const plugins = [...new Map(o.plugins.map((p) => [`${p.id}\0${p.root}`, p])).values()].slice(0, MAX_PLUGINS);
  if (plugins.length === 0) return [];
  const entry = await entryDeclarations(o.userDir);
  const budget = { files: MAX_FILES };
  const read = (await Promise.all(plugins.map((p) => readPlugin(p, entry.get(`${p.id}\0${p.installPath}`), budget, o.skills !== false)))).filter((r) => r !== null);
  // Two plugins of one name (two marketplaces): which one `/name:skill` runs is not certain, so neither is offered.
  const roots = new Map<string, Set<string>>();
  for (const r of read) roots.set(r.plugin, (roots.get(r.plugin) ?? new Set()).add(r.root));
  const all = new Map<string, StartTemplate>();
  for (const r of read) if (roots.get(r.plugin)!.size === 1) for (const t of r.templates) all.set(`${t.kind}:${t.name}`, t);
  const sorted = [...all.values()].sort((a, b) => a.plugin!.localeCompare(b.plugin!) || a.name.localeCompare(b.name));
  return [...sorted.filter((t) => t.kind === 'skill').slice(0, MAX_PLUGIN_SKILLS), ...sorted.filter((t) => t.kind === 'agent').slice(0, MAX_PLUGIN_AGENTS)];
}
