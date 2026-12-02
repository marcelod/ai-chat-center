// Next-message suggestion (spec 2026-12-02-next-message-suggestion): the text Claude Code proposes in its
// prompt box after a turn, for the app's field. Two read-only sources:
//  - `<state home>/suggestions/<sid>.json`, written by the plugin's hooks module (src/mod/suggestion.ts) on
//    Claude Code's `prompt.suggest` event: terminal and background sessions, whenever Claude Code makes one;
//  - for a background session, `suggestedReply` in Claude Code's own `<config dir>/jobs/<bgId>/state.json`
//    (undocumented; written when the turn ends asking the person something): the fallback when the plugin's
//    module did not run.
// A suggestion counts only when it is newer than the session's last user message, so one left by an earlier
// turn never shows. Anything odd in either file means no suggestion, never an error.
import path from 'node:path';
import type { StateReader } from '../core/fsAtomic.js';
import { paths } from '../core/paths.js';
import { cleanSuggestion, parseSuggestionFile } from '../shared/nextSuggestion.js';
import { isBgId } from './bgSessions.js';

export type SuggestionQuery = {
  sessionId: string;
  /** Epoch ms of the session's last user message in the transcript; undefined when it has none. */
  lastUserAt?: number;
  /** A background session's short id: its `jobs/<bgId>/state.json` is the fallback source. */
  bgId?: string;
  /** The session's Claude config folder (`~/.claude` by default). */
  configDir: string;
};

type JobState = { sessionId?: unknown; tempo?: unknown; updatedAt?: unknown; suggestedReply?: unknown };

/** The suggestion in Claude Code's background session record, with the record's time; null when none. */
export async function jobSuggestion(q: SuggestionQuery, read: StateReader): Promise<{ text: string; at: number } | null> {
  if (!isBgId(q.bgId)) return null;
  const d = await read.json<JobState>(path.join(q.configDir, 'jobs', q.bgId, 'state.json'));
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  if (d.sessionId !== undefined && d.sessionId !== q.sessionId) return null; // the job runs another session now
  if (d.tempo === 'active') return null; // working: an earlier turn's reply
  const text = cleanSuggestion(d.suggestedReply);
  const at = typeof d.updatedAt === 'string' ? Date.parse(d.updatedAt) : NaN;
  return text !== null && Number.isFinite(at) ? { text, at } : null;
}

/** The suggestion to show for this session now, or undefined. The caller asks only for an idle session. */
export async function currentSuggestion(q: SuggestionQuery, read: StateReader): Promise<string | undefined> {
  const fresh = (s: { at: number } | null) => s !== null && (q.lastUserAt === undefined || s.at > q.lastUserAt);
  const mine = parseSuggestionFile(await read.json<unknown>(paths().suggestionFile(q.sessionId)), q.sessionId);
  const job = await jobSuggestion(q, read);
  const best = [mine, job].filter(fresh).sort((a, b) => b!.at - a!.at)[0];
  return best?.text;
}
