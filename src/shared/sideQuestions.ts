// The side question (Claude Code's `/btw`) in chat mode: what the hub stores and the app shows.

/** The longest side question, in UTF-16 code units. */
export const MAX_SIDE_QUESTION = 1000;
/** Side questions kept per session; the oldest go first. */
export const MAX_SIDE_QUESTIONS = 50;

/** Why a side question got no answer. */
export type SideFailure = 'timeout' | 'interrupted' | 'no-answer' | 'no-panel' | 'not-received';

export type SideQuestion = {
  id: string;
  /** ISO time it was asked. */
  at: string;
  question: string;
  /** Markdown; only once answered. */
  answer?: string;
  status: 'asking' | 'answered' | 'failed';
  reason?: SideFailure;
};

/** In SessionView: how many side questions a session has, and a mark that changes whenever its list does. */
export type SideSummary = { n: number; rev: string };

/** A typed `/btw …`: the question ('' for `/btw` alone), or null for any other text. */
export function sideQuestionOf(text: string): string | null {
  const m = /^\s*\/btw(?:\s+([\s\S]*))?$/i.exec(text);
  return m ? (m[1] ?? '').trim() : null;
}

/* eslint-disable no-control-regex */
/** Controls, line breaks and lone surrogates: none may reach the terminal the question is typed into. */
const UNSAFE = /[\x00-\x1f\x7f-\x9f\u2028\u2029]+|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
/* eslint-enable no-control-regex */
/** Invisible format characters (zero width, direction overrides); the joiner of emoji stays. */
const INVISIBLE = /(?!\u200d)\p{Cf}/gu;

/** The question as one plain line, or null when it is not text, is empty or is too long. */
export function cleanSideQuestion(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(UNSAFE, ' ').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  return s && s.length <= MAX_SIDE_QUESTION ? s : null;
}
