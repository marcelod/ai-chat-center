// Next-message suggestion (spec 2026-12-02-next-message-suggestion): the dim text Claude Code proposes in its
// prompt box after a turn. Shared by the plugin's hooks module (which writes it), the hub (which reads it) and
// the app. The text comes from Claude Code's model: untrusted display text, never HTML, bounded.

/** Longer suggestions are dropped, not cut: a cut text would be wrong in the field. */
export const SUGGESTION_MAX_LENGTH = 1000;

/** The file the hooks module writes, `<state home>/suggestions/<sid>.json`. */
export type SuggestionFile = { v: 1; sessionId: string; text: string; at: string };

/**
 * The text as the app may show it, or null: a string, control characters (but newlines and tabs) and line or
 * paragraph separators turned into spaces, trimmed, not empty and at most SUGGESTION_MAX_LENGTH characters.
 */
export function cleanSuggestion(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const t = text
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (c) => (c === '\n' || c === '\t' ? c : ' '))
    .trim();
  if (!t || [...t].length > SUGGESTION_MAX_LENGTH) return null;
  return t;
}

/** A suggestion file's content for this session, or null when it is anything else. `at`: epoch ms. */
export function parseSuggestionFile(d: unknown, sid: string): { text: string; at: number } | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = d as Record<string, unknown>;
  if (o.v !== 1 || o.sessionId !== sid || typeof o.at !== 'string') return null;
  const at = Date.parse(o.at);
  const text = cleanSuggestion(o.text);
  if (!Number.isFinite(at) || text === null) return null;
  return { text, at };
}
