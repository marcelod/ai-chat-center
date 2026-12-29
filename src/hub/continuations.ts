// A resume from the app that Claude Code turned into a copy (since 2.1.257: the conversation still belonged to
// a live process): the old registration records `continuedAs`, first the copy's short background id, then, once
// the copy's /cc registered, its full session id. Linking carries the app's name, background and pin over to the
// copy and ends the resume, so the old conversation shows where it continued instead of a 60 s failure.
// The link lives in the registry (the resume state is memory only): a hub restart keeps it.
// Limits: only resumes started from the app are linked (the copy is known from the output of `claude --bg
// --resume`); a hub stopped between that command and its answer, a copy made with `claude --resume` in a
// terminal, and copies made before this code stay unlinked. The transcripts could link them (a copy keeps the
// `uuid` of the rows it copied), at the cost of reading them: not done.
import { getDisplayName, setDisplayName } from '../core/names.js';
import { isPinned, setPinned } from '../core/pins.js';
import { copyBackground, getBackground } from '../core/background.js';
import { copySides } from '../core/sideQuestions.js';
import { carrySkills, storedSkills, summarize } from '../core/sessionSkills.js';
import { getRegistration, isActive, isRemoved, updateRegistration, type Registration } from '../core/registry.js';
import { readSkills } from './transcript/skills.js';
import { endResume } from './resumeState.js';

/** A copy not registered yet: `continuedAs` still holds its 8-hex background id. */
export const isPendingCopy = (continuedAs: string | undefined): continuedAs is string => !!continuedAs && /^[0-9a-f]{8}$/.test(continuedAs);

/** The registration of the copy that started as background id `short` (its session id starts with it). */
export function findCopy(regs: readonly Registration[], from: Registration, short: string): Registration | undefined {
  return regs.find((r) => r.sessionId !== from.sessionId && r.sessionId.startsWith(short));
}

/**
 * The name and background the user gave `from` in the app also go to `to` (unless it has its own), and so does a
 * copy of the side questions; the pin
 * moves to `to`, so the list keeps one pinned entry for the conversation.
 */
export async function carryOver(from: string, to: string): Promise<void> {
  const name = await getDisplayName(from);
  if (name && !(await getDisplayName(to))) await setDisplayName(to, name);
  if (!(await getBackground(to))) await copyBackground(from, to);
  await copySides(from, to);
  if (await isPinned(from)) {
    await setPinned(to, true);
    await setPinned(from, false);
  }
}

/**
 * The skills and the agent of `from` also go to `to`: a copy's transcript starts at the last compaction, so it may
 * not hold the skill that defines the conversation. One light pass over the old transcript, once per copy; when it
 * cannot be read, what the app kept of it.
 */
export async function carrySkillsOver(from: Registration, to: string): Promise<void> {
  const kept = await storedSkills(from.sessionId);
  const own = await readSkills(from.transcriptPath).then((r) => r.state(), () => null);
  // Kept wins when the transcript alone is less: `from` may be a copy itself.
  const read = own && !(kept && own.incomplete) ? summarize(own) : null;
  const skills = read ?? kept;
  if (skills && (skills.agent || skills.uses.length > 0)) await carrySkills(to, skills);
}

let chain: Promise<unknown> = Promise.resolve();

/**
 * Links every pending copy that has registered (see the top of this file). Returns the registrations with
 * `continuedAs` updated (the same array when nothing changed). Runs one at a time: the list build and the
 * poll may both call it.
 */
export function linkContinuations(regs: Registration[], log?: (msg: string) => void): Promise<Registration[]> {
  if (!regs.some((r) => isPendingCopy(r.continuedAs))) return Promise.resolve(regs);
  const run = chain.then(() => link(regs, log));
  chain = run.catch(() => {});
  return run;
}

async function link(regs: Registration[], log?: (msg: string) => void): Promise<Registration[]> {
  let out = regs;
  for (const old of regs) {
    const short = old.continuedAs;
    if (!isPendingCopy(short) || isActive(old)) continue;
    const copy = findCopy(regs, old, short);
    if (!copy || isRemoved(copy)) continue;
    try {
      // Read again: an earlier run (this one waited for it) may have linked it already.
      const cur = await getRegistration(old.sessionId);
      if (!cur) continue;
      if (cur.continuedAs !== short || isActive(cur)) {
        out = out.map((r) => (r.sessionId === cur.sessionId ? cur : r));
        continue;
      }
      await carryOver(old.sessionId, copy.sessionId);
      await carrySkillsOver(cur, copy.sessionId).catch(() => {});
      const next = await updateRegistration(old.sessionId, { continuedAs: copy.sessionId });
      if (!next) continue;
      endResume(old.sessionId);
      out = out.map((r) => (r.sessionId === old.sessionId ? next : r));
      log?.(`resume of ${old.sessionId} continued in ${copy.sessionId}`);
    } catch (e) {
      log?.(`linking the copy of ${old.sessionId} failed: ${(e as Error).message}`);
    }
  }
  return out;
}
