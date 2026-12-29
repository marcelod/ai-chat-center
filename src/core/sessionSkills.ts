// The skills and the agent of a session, kept in the app folder: skills/<sid>.json, written by the hub only (spec
// 2026-12-29-session-skill-tag). The transcript is the source; the file is for what it cannot tell without being read
// whole again (an ended conversation, the first moments after a hub start), and for a copy made by Resume, whose
// transcript starts at the last compaction. Names, origins, times and counts only.
import { plainReader, writeJsonAtomic, type StateReader } from './fsAtomic.js';
import { paths } from './paths.js';
import { isAgentName, isSkillName, MAX_SKILLS, type SessionRole, type SkillOrigin, type SkillUse } from '../shared/skills.js';

export type SkillSummary = {
  agent?: string;
  /** The first skill the person called. */
  main?: string;
  /** By first use. */
  uses: SkillUse[];
  /** The latest use counted (ISO time). */
  until?: string;
  /** An earlier part of the conversation is missing: which skill came first is not known. */
  incomplete?: true;
};

/**
 * `base`: what the conversation this one is a copy of had. `current`: written under the rules of now; 0.11.18 took a
 * transcript that begins at a compaction for complete when only /cc was restored there (hub/skillRecovery.ts).
 */
type SkillFile = { summary: SkillSummary; base?: SkillSummary; current: boolean };
/** The rules a file was written under, its `rules` (none: 0.11.18). */
const RULES = 2;

/** What the transcript says (hub/transcript/skills.ts). */
export type SkillFacts = { loads: readonly { name: string; origin?: SkillOrigin; by: 'you' | 'claude'; at: string }[]; agent?: string; incomplete: boolean };

const time = (iso: string | undefined) => (iso ? Date.parse(iso) : NaN);

/**
 * The summary of `facts`, on top of `base`: a copy repeats rows of the original with their times, so only what is
 * newer than the base's latest use is added.
 */
export function summarize(facts: SkillFacts, base?: SkillSummary): SkillSummary {
  const uses = new Map<string, SkillUse>((base?.uses ?? []).map((u) => [u.name, { ...u }]));
  let main = base?.main;
  let until = base?.until;
  const incomplete = base ? base.incomplete === true : facts.incomplete;
  const after = time(base?.until);
  for (const l of facts.loads) {
    if (time(l.at) <= after) continue;
    let u = uses.get(l.name);
    if (!u) {
      if (uses.size >= MAX_SKILLS) {
        // Full: only the main one still gets in, in the place of the last.
        if (l.by === 'claude' || main) continue;
        uses.delete([...uses.keys()].at(-1)!);
      }
      u = { name: l.name, ...(l.origin ? { origin: l.origin } : {}), firstAt: l.at, you: 0, claude: 0 };
      uses.set(l.name, u);
    }
    u[l.by]++;
    if (l.by === 'you') main ??= l.name;
    if (!(time(l.at) <= time(until))) until = l.at;
  }
  const agent = facts.agent ?? base?.agent;
  return { ...(agent ? { agent } : {}), ...(main ? { main } : {}), uses: [...uses.values()], ...(until ? { until } : {}), ...(incomplete ? { incomplete: true as const } : {}) };
}

/** The main tag: the agent first, then the person's first skill when it is known to be the first. */
export function roleOf(s: SkillSummary): SessionRole | undefined {
  if (s.agent) return { kind: 'agent', name: s.agent };
  if (!s.main || s.incomplete) return undefined;
  const origin = s.uses.find((u) => u.name === s.main)?.origin;
  return { kind: 'skill', name: s.main, ...(origin ? { origin } : {}) };
}

const ORIGINS: readonly unknown[] = ['user', 'project', 'plugin', 'builtin'] satisfies SkillOrigin[];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** A summary from the file, with only what is valid in it (the file may have been damaged or edited). */
function checked(v: unknown): SkillSummary | null {
  if (!isRecord(v) || !Array.isArray(v.uses)) return null;
  const uses = new Map<string, SkillUse>();
  for (const u of v.uses as unknown[]) {
    if (uses.size >= MAX_SKILLS) break;
    if (!isRecord(u) || !isSkillName(u.name) || !isTime(u.firstAt) || !isCount(u.you) || !isCount(u.claude)) continue;
    uses.set(u.name, { name: u.name, ...(ORIGINS.includes(u.origin) ? { origin: u.origin as SkillOrigin } : {}), firstAt: u.firstAt, you: u.you, claude: u.claude });
  }
  return {
    ...(isAgentName(v.agent) ? { agent: v.agent } : {}),
    ...(isSkillName(v.main) && uses.has(v.main) ? { main: v.main } : {}),
    uses: [...uses.values()],
    ...(isTime(v.until) ? { until: v.until } : {}),
    ...(v.incomplete === true ? { incomplete: true as const } : {}),
  };
}

async function read(sid: string, reader: StateReader): Promise<SkillFile | null> {
  const d = await reader.json<Record<string, unknown>>(paths().skillsFile(sid));
  const summary = isRecord(d) ? checked(d.summary) : null;
  if (!summary) return null;
  const base = checked(d!.base);
  return { summary, ...(base ? { base } : {}), current: d!.rules === RULES };
}

/** All that is kept of a session, read from the disk now. */
export const keptSkills = (sid: string): Promise<SkillFile | null> => read(sid, plainReader);

export const storedSkills = async (sid: string, reader: StateReader = plainReader): Promise<SkillSummary | null> => (await read(sid, reader))?.summary ?? null;

const chains = new Map<string, Promise<unknown>>();
/** One read-modify-write of a session's file at a time. */
function change(sid: string, fn: (cur: SkillFile | null) => SkillFile | null): Promise<void> {
  const run = (chains.get(sid) ?? Promise.resolve()).then(async () => {
    const next = fn(await read(sid, plainReader));
    if (!next) return;
    const { current, ...kept } = next;
    await writeJsonAtomic(paths().skillsFile(sid), { ...(current ? { rules: RULES } : {}), ...kept });
  });
  const tail = run.catch(() => {}).finally(() => {
    if (chains.get(sid) === tail) chains.delete(sid);
  });
  chains.set(sid, tail);
  return run;
}

/** A base from older rules stays one until it is taken again. */
const rebuilt = (facts: SkillFacts, cur: SkillFile | null): SkillFile => ({
  ...(cur?.base ? { base: cur.base } : {}), summary: summarize(facts, cur?.base), current: !cur?.base || cur.current,
});

/** Writes the session's summary again, from its whole transcript. */
export const rebuildSkills = (sid: string, facts: SkillFacts): Promise<void> => change(sid, (cur) => rebuilt(facts, cur));

/**
 * The session's skills now, from what its transcript says (undefined: not read yet) and what is kept; what is kept
 * follows. A write that fails is tried again on the next call.
 */
export async function currentSkills(sid: string, facts: SkillFacts | undefined, reader: StateReader = plainReader): Promise<SkillSummary | null> {
  const kept = await read(sid, reader);
  if (!facts) return kept?.summary ?? null;
  const summary = summarize(facts, kept?.base);
  const same = (a: SkillSummary | undefined) => JSON.stringify(a) === JSON.stringify(summary);
  if (kept ? !same(kept.summary) : summary.agent || summary.uses.length > 0) {
    await change(sid, (cur) => rebuilt(facts, cur)).catch(() => {});
  }
  return summary;
}

/** `to` continues the conversation whose skills are `from` (a Resume that became a copy); `own`: what its transcript says. */
export const carrySkills = (to: string, from: SkillSummary, own?: SkillFacts): Promise<void> =>
  change(to, () => ({ base: from, summary: own ? summarize(own, from) : from, current: true }));
