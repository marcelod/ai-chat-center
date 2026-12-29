// Start templates for a new session (backlog idea 32, spec 2026-12-09-start-template): the user's Claude Code
// skills and agents, offered in the "+" dialog. An agent becomes the session's main agent (`claude --bg --agent
// <name>`); a skill is typed as `/<name>` into the background session once its /cc turn has ended. Only the
// `name` and `description` of each file ever leave this module, and every name is checked before it goes on a
// command line or is typed.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { LiveList } from './status.js';
import type { LiveSession, StartTemplate, StartTemplateKind } from '../shared/types.js';
import { isCcCommand } from '../core/ccCommand.js';
import { isAgentName } from '../shared/skills.js';
import { isValidCommand } from './bgSessions.js';

/** A template name: ASCII letters, digits and - _ : only, starting with a letter or digit, at most 129. */
export const isTemplateName = isAgentName;
export const isTemplateKind = (v: unknown): v is StartTemplateKind => v === 'skill' || v === 'agent';

/** At most this many of the user's and the folder's templates are listed; plugins have their own limits. */
export const MAX_TEMPLATES = 100;
/** At most this many entries of one skills or agents folder are looked at. */
const MAX_ENTRIES = 200;
/** Only the start of a file is read: the frontmatter must close within it. */
const HEAD_BYTES = 8 * 1024;
export const MAX_DESCRIPTION = 200;

/**
 * Claude Code's own commands a skill name must not shadow: typed by the hub, `/clear` or `/logout` would run the
 * built-in command, not the skill. Such a skill is not offered.
 */
const BUILTIN = new Set([
  'add-dir', 'agents', 'bug', 'clear', 'compact', 'config', 'context', 'cost', 'doctor', 'effort', 'exit', 'export',
  'help', 'hooks', 'init', 'login', 'logout', 'mcp', 'memory', 'model', 'permissions', 'plugin', 'quit',
  'reload-plugins', 'resume', 'rewind', 'status', 'terminal-setup', 'vim',
]);

export interface Frontmatter {
  name?: string;
  description?: string;
  /** `user-invocable: false`: the skill cannot be typed as a slash command. */
  userInvocable?: boolean;
}

const unquote = (v: string) => {
  const s = v.trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) return s.slice(1, -1);
  return s;
};
// eslint-disable-next-line no-control-regex
const clean = (s: string) => s.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Reads `name`, `description` and `user-invocable` from a YAML frontmatter (`---` lines around it): one-line values,
 * quoted or not, and folded/literal blocks (`>`, `|`) for the description. Anything else is ignored; no frontmatter
 * gives null.
 */
export function parseFrontmatter(text: string): Frontmatter | null {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) return null;
  const out: Frontmatter = {};
  for (let i = 1; i < end; i++) {
    const m = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const key = m[1];
    let value = m[2];
    if (/^[>|][+-]?\s*$/.test(value)) {
      const block: string[] = [];
      while (i + 1 < end && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) block.push(lines[++i].trim());
      value = block.join(' ');
    } else value = unquote(value);
    if (key === 'name') out.name = clean(value);
    else if (key === 'description') out.description = clean(value);
    else if (key === 'user-invocable') out.userInvocable = !/^false$/i.test(value.trim());
  }
  return out;
}

export async function readHead(file: string): Promise<string | null> {
  let h: fs.FileHandle | undefined;
  try {
    const st = await fs.stat(file);
    if (!st.isFile()) return null;
    h = await fs.open(file, 'r');
    const buf = Buffer.alloc(Math.min(HEAD_BYTES, st.size));
    const { bytesRead } = await h.read(buf, 0, buf.length, 0);
    return buf.subarray(0, bytesRead).toString('utf8');
  } catch {
    return null;
  } finally {
    await h?.close().catch(() => {});
  }
}

export async function entries(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir)).filter((n) => !n.startsWith('.')).sort().slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export const brief = (d: string | undefined) => {
  if (!d) return undefined;
  return d.length > MAX_DESCRIPTION ? `${d.slice(0, MAX_DESCRIPTION - 1)}…` : d;
};

/**
 * The skills of `<base>/skills/<dir>/SKILL.md`. The name typed is the folder's, and a skill is offered only when its
 * frontmatter names the same (or nothing), so the hub never depends on which of the two Claude Code goes by.
 */
async function skillsIn(base: string, scope: StartTemplate['scope']): Promise<StartTemplate[]> {
  const out: StartTemplate[] = [];
  const dir = path.join(base, 'skills');
  for (const n of await entries(dir)) {
    if (!isTemplateName(n) || BUILTIN.has(n.toLowerCase())) continue;
    const head = await readHead(path.join(dir, n, 'SKILL.md'));
    const fm = head === null ? null : parseFrontmatter(head);
    if (!fm || (fm.name !== undefined && fm.name !== n) || fm.userInvocable === false) continue;
    if (!isValidCommand(`/${n}`) || isCcCommand(`/${n}`) !== null) continue;
    out.push({ kind: 'skill', name: n, scope, ...(brief(fm.description) ? { description: brief(fm.description) } : {}) });
  }
  return out;
}

/** The agents of `<base>/agents/*.md`, by the `name` of their frontmatter (Claude Code requires it). */
async function agentsIn(base: string, scope: StartTemplate['scope']): Promise<StartTemplate[]> {
  const out: StartTemplate[] = [];
  const dir = path.join(base, 'agents');
  for (const n of await entries(dir)) {
    if (!n.endsWith('.md')) continue;
    const head = await readHead(path.join(dir, n));
    const fm = head === null ? null : parseFrontmatter(head);
    if (!fm || !isTemplateName(fm.name)) continue;
    out.push({ kind: 'agent', name: fm.name, scope, ...(brief(fm.description) ? { description: brief(fm.description) } : {}) });
  }
  return out;
}

export interface ListTemplatesOptions {
  /** The Claude config dir of the user level (`~/.claude`, or the folder's CLAUDE_CONFIG_DIR). */
  userDir: string;
  /** The session's folder: its `.claude/skills` and `.claude/agents` are listed too. */
  cwd: string;
  /** Skills are typed through `claude attach`, which Windows does not have yet: then only agents are listed. */
  skills?: boolean;
}

/**
 * The templates offered for a new session in `cwd`: agents and (unless `skills` is false) skills of the user level
 * and of the folder, one per kind and name (the user level is listed first), sorted, at most MAX_TEMPLATES.
 */
export async function listTemplates(o: ListTemplatesOptions): Promise<StartTemplate[]> {
  const project = path.join(o.cwd, '.claude');
  const all = [
    ...(o.skills === false ? [] : [...(await skillsIn(o.userDir, 'user')), ...(await skillsIn(project, 'project'))]),
    ...(await agentsIn(o.userDir, 'user')),
    ...(await agentsIn(project, 'project')),
  ];
  const seen = new Set<string>();
  const out: StartTemplate[] = [];
  for (const t of all) {
    const key = `${t.kind}:${t.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'skill' ? -1 : 1));
  return out.slice(0, MAX_TEMPLATES);
}

export type TypeOutcome = 'typed' | 'timeout' | 'failed' | 'aborted';

export interface TypeWhenReadyDeps {
  listLive: () => Promise<LiveList | null>;
  /** Whether the session has an active registration (its /cc ran). */
  isConnected: (sid: string) => Promise<boolean>;
  /** Why a command cannot be typed now (a turn, a terminal open in the app...), or null. */
  blocked: (sid: string, l: LiveSession & { bgId: string }) => Promise<string | null>;
  type: (bgId: string, text: string) => Promise<void>;
  /** Sessions with a command being typed (shared with the other routes). */
  typing: Set<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  signal?: AbortSignal;
  log: (msg: string) => void;
  /** Between two looks at the session (default 2 s). */
  intervalMs?: number;
  /** How long to wait for the session to connect and be free (default 3 min). */
  timeoutMs?: number;
}

export const TEMPLATE_POLL_MS = 2_000;
export const TEMPLATE_TIMEOUT_MS = 180_000;

/**
 * Types `text` (a skill, `/<name>`) into the new background session `bgId` once it has connected (an active
 * registration: its /cc ran) and is free on two looks in a row (the /cc turn has ended, not just begun). Types once;
 * gives up after `timeoutMs`. Never throws.
 */
export async function typeWhenReady(bgId: string, text: string, d: TypeWhenReadyDeps): Promise<TypeOutcome> {
  const start = d.now();
  const interval = d.intervalMs ?? TEMPLATE_POLL_MS;
  const timeout = d.timeoutMs ?? TEMPLATE_TIMEOUT_MS;
  let freeLooks = 0;
  for (;;) {
    if (d.signal?.aborted) return 'aborted';
    if (d.now() - start > timeout) {
      d.log(`start template ${text} for ${bgId}: the session did not connect and become free in time`);
      return 'timeout';
    }
    try {
      const live = await d.listLive();
      const l = live?.find((x) => x.kind === 'background' && x.bgId === bgId);
      const ready = l && l.bgId && (await d.isConnected(l.sessionId)) && !d.typing.has(l.sessionId) && (await d.blocked(l.sessionId, { ...l, bgId: l.bgId })) === null;
      freeLooks = ready ? freeLooks + 1 : 0;
      if (ready && freeLooks >= 2 && !d.signal?.aborted) {
        d.typing.add(l.sessionId);
        try {
          await d.type(bgId, text);
          return 'typed';
        } catch (e) {
          d.log(`start template ${text} for ${bgId} could not be typed: ${(e as Error).message}`);
          return 'failed';
        } finally {
          d.typing.delete(l.sessionId);
        }
      }
    } catch (e) {
      freeLooks = 0;
      d.log(`start template ${text} for ${bgId}: ${(e as Error).message}`);
    }
    await d.sleep(interval);
  }
}
