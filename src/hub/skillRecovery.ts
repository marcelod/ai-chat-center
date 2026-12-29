// The skills a copy made by Resume takes from its original (spec 2026-12-29-session-skill-tag). A copy's transcript
// starts at the last compaction, so it may not hold the skill that defines the conversation. Taken when the copy is
// linked (continuations.ts); for the links that already existed, and for what 0.11.18 kept under its older rule, once
// here, in the background.
import { carrySkills, keptSkills, rebuildSkills, summarize, type SkillSummary } from '../core/sessionSkills.js';
import { getRegistration, isRemoved, type Registration } from '../core/registry.js';
import { readSkills, type SkillState } from './transcript/skills.js';

type Read = (reg: Registration) => Promise<SkillState | null>;

/** One light pass over the transcript, where it is now; null when it cannot be read. */
export const readFacts: Read = async (reg) => {
  const now = (await getRegistration(reg.sessionId)) ?? reg;
  return readSkills(now.transcriptPath).then((t) => t.state(), () => null);
};

/**
 * What a copy of `from` starts with: from its transcript, on top of what it took itself; when that cannot be read,
 * what the app kept. `copy`: gives the copy's own facts, when it may have counted already. The original may have gone
 * on after the copy was made: what it loaded since the copy's first load of its own is not the copy's.
 */
export async function inheritedSkills(from: Registration, read: Read = readFacts, copy?: () => Promise<SkillState | null>): Promise<SkillSummary | null> {
  const kept = await keptSkills(from.sessionId);
  const facts = await read(from);
  if (!facts) return kept?.summary ?? null;
  const id = (l: SkillState['loads'][number]) => `${l.at} ${l.name}`;
  const known = new Set(facts.loads.map(id));
  const own = (await copy?.())?.loads.find((l) => !known.has(id(l)));
  const loads = own ? facts.loads.filter((l) => Date.parse(l.at) < Date.parse(own.at)) : facts.loads;
  return summarize({ ...facts, loads }, kept?.base);
}

/** Looks at each listed session once per hub run; what it recovers is kept, so the next run has nothing to read. */
export class SkillRecovery {
  private tried = new Set<string>();

  /** Undefined when there is no session not looked at yet. `known`: facts the hub already has, not read again. */
  next(regs: readonly Registration[], known: (sid: string) => SkillState | undefined): (() => Promise<void>) | undefined {
    const todo = regs.filter((r) => !isRemoved(r) && !this.tried.has(r.sessionId));
    if (todo.length === 0) return undefined;
    for (const r of todo) this.tried.add(r.sessionId);
    return async () => {
      const originals = new Map(regs.flatMap((r) => (r.continuedAs ? [[r.continuedAs, r] as const] : [])));
      const facts = new Map<string, Promise<SkillState | null>>();
      const read: Read = (reg) => {
        const sid = reg.sessionId;
        if (!facts.has(sid)) facts.set(sid, Promise.resolve(known(sid) ?? readFacts(reg)));
        return facts.get(sid)!;
      };
      const settled = new Map<string, Promise<boolean>>();
      /** The oldest first. True when what is kept of the session changed. */
      const settle = (reg: Registration): Promise<boolean> => {
        const sid = reg.sessionId;
        const seen = settled.get(sid);
        if (seen) return seen;
        // Set before going up the chain: links in a circle end here.
        settled.set(sid, Promise.resolve(false));
        const run = this.settle(reg, originals.get(sid), read, settle).catch(() => false);
        settled.set(sid, run);
        return run;
      };
      for (const r of todo) await settle(r);
    };
  }

  private async settle(reg: Registration, from: Registration | undefined, read: Read, settle: (r: Registration) => Promise<boolean>): Promise<boolean> {
    const sid = reg.sessionId;
    const above = from ? await settle(from) : false;
    const kept = await keptSkills(sid);
    if (from && (above || !kept?.base || !kept.current)) {
      const base = await inheritedSkills(from, read, () => read(reg));
      if (base) {
        const own = await read(reg);
        // Without its transcript, what the copy counted cannot be told from what it repeats: left as it is.
        if (!own && kept) return false;
        await carrySkills(sid, base, own ?? undefined);
        return true;
      }
    }
    if (!kept || kept.current) return false;
    const own = await read(reg);
    if (!own) return false;
    await rebuildSkills(sid, own);
    return true;
  }
}
