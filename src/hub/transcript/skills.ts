// The skills loaded in a conversation and the agent it runs with, read from the transcript (spec
// 2026-12-29-session-skill-tag). What Claude Code 2.1.346 to 2.1.358 writes:
//  - a skill the person typed: a user row with `<command-name>/x</command-name>` and `origin.kind: "human"`, then
//    its child, an `isMeta` row with `invokedSkill: { name, path }`;
//  - a skill Claude loaded (the Skill tool): the same `isMeta` row, with `sourceToolUseID`;
//  - a compaction loads nothing again: it writes one `invoked_skills` attachment;
//  - the main agent (`--agent`): `agent-setting` rows, without uuid or time, repeated on every turn.
// Before 2.1.346 only the replies say it (`attributionSkill`): used just for a command the person typed.
// Only names, origins, times and counts leave this module: never a skill's content or path.
import { open } from 'node:fs/promises';
import { isCcCommand } from '../../core/ccCommand.js';
import { isAgentName, isSkillName, shortSkillName, type SkillOrigin } from '../../shared/skills.js';

/** One load of a skill. */
export type SkillLoad = { name: string; origin?: SkillOrigin; by: 'you' | 'claude'; at: string };

export type SkillState = {
  /** Every load, in the order of the transcript (at most MAX_LOADS). */
  loads: readonly SkillLoad[];
  agent?: string;
  /**
   * The transcript is a copy that starts at a compaction which restored skills: who called them, and which came
   * first, is not in it.
   */
  incomplete: boolean;
};

export const MAX_LOADS = 500;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `userSettings:x`, `projectSettings:x`, `plugin:p:x`, `bundled:x`; anything else is not told. */
function originOf(p: unknown): SkillOrigin | undefined {
  if (typeof p !== 'string') return undefined;
  if (p.startsWith('userSettings:')) return 'user';
  if (p.startsWith('projectSettings:') || p.startsWith('localSettings:')) return 'project';
  if (p.startsWith('plugin:')) return 'plugin';
  if (p.startsWith('bundled:')) return 'builtin';
  return undefined;
}

/** What one transcript entry says about skills. `talk`: a prompt or a reply that names none. */
export type SkillSignal =
  | { t: 'command'; id: string; name: string; at: string }
  | { t: 'loaded'; id: string; parent?: string; tool: boolean; name: string; origin?: SkillOrigin; at: string }
  | { t: 'reply'; name: string; plugin: boolean }
  | { t: 'talk' }
  | { t: 'agent'; name: string }
  | { t: 'clear' }
  | { t: 'compact' }
  | { t: 'restored' };

/** The command row Claude Code writes starts with its tags; a prompt that only quotes them does not. */
const COMMAND = /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\s*\/([^<\s]+)\s*<\/command-name>/;
const isCc = (name: string) => isCcCommand(`/${name}`) !== null;

function textOf(content: unknown): string | null {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content) || content.some((b) => isRecord(b) && b.type === 'tool_result')) return null;
  return content.map((b) => (isRecord(b) && typeof b.text === 'string' ? b.text : '')).join('');
}

/** The signal in a transcript entry, or null. Subagent rows (`isSidechain`) never count for the session. */
export function skillSignal(entry: unknown): SkillSignal | null {
  if (!isRecord(entry) || entry.isSidechain === true) return null;
  if (entry.type === 'agent-setting') return isAgentName(entry.agentSetting) ? { t: 'agent', name: entry.agentSetting } : null;
  const { uuid, timestamp: at } = entry;
  if (typeof uuid !== 'string' || typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
  if (entry.type === 'system') return entry.subtype === 'compact_boundary' ? { t: 'compact' } : null;
  if (entry.type === 'attachment') {
    const a = entry.attachment;
    if (!isRecord(a) || a.type !== 'invoked_skills' || !Array.isArray(a.skills)) return null;
    return a.skills.some((s) => isRecord(s) && typeof s.name === 'string' && !isCc(s.name)) ? { t: 'restored' } : null;
  }
  if (!isRecord(entry.message)) return null;
  if (entry.type === 'assistant') {
    const c = entry.message.content;
    // Claude calls a skill itself: what the replies after it are attributed to is not the typed command.
    if (Array.isArray(c) && c.some((b) => isRecord(b) && b.type === 'tool_use' && b.name === 'Skill')) return { t: 'talk' };
    return isSkillName(entry.attributionSkill) ? { t: 'reply', name: entry.attributionSkill, plugin: typeof entry.attributionPlugin === 'string' } : { t: 'talk' };
  }
  if (entry.type !== 'user') return null;
  if (isRecord(entry.invokedSkill)) {
    const { name, path } = entry.invokedSkill;
    if (!isSkillName(name)) return null;
    const origin = originOf(path);
    return {
      t: 'loaded', id: uuid, name, at, tool: typeof entry.sourceToolUseID === 'string',
      ...(typeof entry.parentUuid === 'string' ? { parent: entry.parentUuid } : {}), ...(origin ? { origin } : {}),
    };
  }
  if (entry.isMeta === true || entry.isCompactSummary === true) return null;
  const text = textOf(entry.message.content);
  if (text === null) return null;
  const name = COMMAND.exec(text)?.[1];
  if (name === undefined) return text.trimStart().startsWith('<local-command-') ? null : { t: 'talk' };
  if (name === 'clear') return { t: 'clear' };
  // Claude's own scheduled prompts (`/loop` firing again) are command rows too, without a human origin.
  if (!isRecord(entry.origin) || entry.origin.kind !== 'human' || !isSkillName(name)) return { t: 'talk' };
  return { t: 'command', id: uuid, name, at };
}

/** Whether a typed command and a recorded skill are the same: equal, or one of them without its plugin. */
function sameSkill(a: string, b: string): boolean {
  return a === b || (shortSkillName(a) === shortSkillName(b) && (!a.includes(':') || !b.includes(':')));
}

/** The skills of one transcript, from its signals in file order. */
export class SkillTracker {
  private loads: SkillLoad[] = [];
  private agent: string | undefined;
  private incomplete = false;
  /** The command the person typed last, until a row says which skill it loaded, or that it loaded none. */
  private typed: Extract<SkillSignal, { t: 'command' }> | null = null;
  /** Rows already counted: a repeated one counts once. */
  private seen = new Set<string>();
  /** Nothing of the conversation was seen yet / it began with a compaction (a copy). */
  private began: 'no' | 'compact' | 'yes' = 'no';

  /** While true every entry matters; otherwise only those that may hold a skill (see readSkills). */
  get needsAll(): boolean {
    return this.typed !== null || this.began === 'no';
  }

  state(): SkillState {
    return { loads: this.loads, ...(this.agent ? { agent: this.agent } : {}), incomplete: this.incomplete };
  }

  push(s: SkillSignal): void {
    if (s.t === 'agent') {
      // `claude` is Claude Code's own catch-all agent: it says nothing about the session's role.
      this.agent = s.name === 'claude' ? undefined : s.name;
      return;
    }
    if (s.t === 'clear') {
      this.loads = [];
      this.typed = null;
      this.incomplete = false;
      this.began = 'yes';
      return;
    }
    if (s.t === 'restored') {
      if (this.began === 'compact') this.incomplete = true;
      return;
    }
    if (s.t === 'compact') {
      this.began = this.began === 'no' ? 'compact' : 'yes';
      this.typed = null;
      return;
    }
    // Rows copied along with that compaction come before its attachment, but never a command or a skill.
    if (this.began === 'no' || s.t === 'command' || s.t === 'loaded') this.began = 'yes';
    const typed = this.typed;
    if (s.t === 'command') {
      this.typed = s;
      return;
    }
    if (s.t === 'loaded') {
      if (s.tool) this.add(s.id, { name: s.name, by: 'claude', at: s.at, ...(s.origin ? { origin: s.origin } : {}) });
      else if (typed && s.parent === typed.id && sameSkill(typed.name, s.name)) {
        this.add(s.id, { name: s.name, by: 'you', at: s.at, ...(s.origin ? { origin: s.origin } : {}) });
      }
      this.typed = null;
      return;
    }
    if (s.t === 'reply' && typed && sameSkill(typed.name, s.name)) {
      const name = s.name.includes(':') ? s.name : typed.name;
      this.add(typed.id, { name, by: 'you', at: typed.at, ...(s.plugin ? { origin: 'plugin' as const } : {}) });
    }
    this.typed = null;
  }

  private add(id: string, load: SkillLoad): void {
    if (isCc(load.name) || this.seen.has(id) || this.loads.length >= MAX_LOADS) return;
    this.seen.add(id);
    this.loads = [...this.loads, load];
  }
}

/**
 * The tracker of a parser. A parser that starts near the end of the file holds its signals until the beginning is
 * read (`join`): what it gives is always a full read's, or nothing.
 */
export class SkillLog {
  private tracker = new SkillTracker();
  private held: SkillSignal[] | null = null;

  /** The beginning of the transcript was not read. */
  hold(): void {
    this.held = [];
  }

  push(entry: unknown): void {
    const s = skillSignal(entry);
    if (!s) return;
    if (!this.held) return this.tracker.push(s);
    // Most rows of a long conversation only say the same again.
    const last = this.held[this.held.length - 1];
    if (last && ((s.t === 'talk' && last.t === 'talk') || (s.t === 'reply' && last.t === 'reply' && s.name === last.name))) return;
    this.held.push(s);
  }

  /** `head`: the tracker fed with everything before this parser's first entry. */
  join(head: SkillTracker): void {
    for (const s of this.held ?? []) head.push(s);
    this.held = null;
    this.tracker = head;
  }

  /** Undefined while the beginning is not read. */
  state(): SkillState | undefined {
    return this.held ? undefined : this.tracker.state();
  }
}

/** A line without any of these says nothing about skills, unless the tracker needs every entry. */
const MARKERS = ['"invokedSkill"', '<command-name>', '"attributionSkill"', '"agent-setting"', '"compact_boundary"', '"invoked_skills"'].map((s) => Buffer.from(s));
const CHUNK = 1024 * 1024;

/**
 * The skills in the first `end` bytes of a transcript (default: the whole file), without parsing it: only the lines
 * that may matter are. One pass in chunks, so the hub goes on answering meanwhile. Rejects when it cannot be read.
 */
export async function readSkills(file: string, end = Infinity): Promise<SkillTracker> {
  const tracker = new SkillTracker();
  const fh = await open(file, 'r');
  try {
    const size = Math.min(end, (await fh.stat()).size);
    let offset = 0;
    let rest: Buffer[] = [];
    while (offset < size) {
      const chunk = Buffer.allocUnsafe(Math.min(CHUNK, size - offset));
      const { bytesRead } = await fh.read(chunk, 0, chunk.length, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
      const got = chunk.subarray(0, bytesRead);
      const cut = got.lastIndexOf(0x0a) + 1;
      if (cut === 0) {
        rest.push(got);
        continue;
      }
      scanLines(Buffer.concat([...rest, got.subarray(0, cut)]), tracker);
      rest = cut < got.length ? [got.subarray(cut)] : [];
    }
  } finally {
    await fh.close();
  }
  return tracker;
}

function scanLines(buf: Buffer, tracker: SkillTracker): void {
  const next = MARKERS.map((m) => buf.indexOf(m));
  let pos = 0;
  while (pos < buf.length) {
    if (!tracker.needsAll) {
      let at = -1;
      MARKERS.forEach((m, i) => {
        if (next[i] !== -1 && next[i] < pos) next[i] = buf.indexOf(m, pos);
        if (next[i] !== -1 && (at === -1 || next[i] < at)) at = next[i];
      });
      if (at === -1) return;
      pos = Math.max(pos, buf.lastIndexOf(0x0a, at) + 1);
    }
    const nl = buf.indexOf(0x0a, pos);
    const lineEnd = nl === -1 ? buf.length : nl;
    try {
      const s = skillSignal(JSON.parse(buf.toString('utf8', pos, lineEnd)));
      if (s) tracker.push(s);
    } catch {
      /* not an entry */
    }
    pos = lineEnd + 1;
  }
}
