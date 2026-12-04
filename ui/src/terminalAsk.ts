import type { ChatEvent } from '@shared/types';

// Whether Claude asks for something to be done in the terminal ("run this in your terminal", "responda no terminal"):
// the chat highlights its "Open in a terminal" button. Plain text matching, English and Portuguese; a false hit only
// highlights a button that is there anyway.

// English "no terminal" ("there is no terminal attached") is not the Portuguese "no terminal".
const NOT_ENGLISH_NO = String.raw`(?<!\b(?:is|are|was|were|has|have|had|with|found|got|there's)\s)`;
// "terminal" naming something else: the app's terminal mode or theme, a pane, an emulator; "No terminal was found".
const NOT_A_NOUN = String.raw`(?!-|\s+(?:mode|theme|pane|view|screen|emulator|program|app|was|is|found|available|attached|installed)\b)`;

const PATTERNS: RegExp[] = [
  // English: in / on / from / into / inside the (your, a, this) terminal; open a terminal.
  new RegExp(String.raw`\b(?:in|on|from|into|inside)\s+(?:the|your|a|this)\s+terminal\b${NOT_A_NOUN}`, 'i'),
  new RegExp(String.raw`\bopen\s+(?:a|the|your)\s+(?:new\s+)?terminal\b${NOT_A_NOUN}`, 'i'),
  // Portuguese: no / na / num / pelo terminal (also "no seu terminal"), em um terminal, abra um terminal, janela do terminal.
  new RegExp(String.raw`${NOT_ENGLISH_NO}\b(?:no|na|num|numa|pelo|pela)\s+(?:seu\s+|teu\s+)?terminal\b${NOT_A_NOUN}`, 'i'),
  new RegExp(String.raw`\bem\s+(?:um|seu|teu)\s+terminal\b${NOT_A_NOUN}`, 'i'),
  new RegExp(String.raw`\babra\s+(?:um|o|seu|teu)\s+(?:novo\s+)?terminal\b${NOT_A_NOUN}`, 'i'),
  /\bjanela\s+do\s+terminal\b/i,
];

export function asksForTerminal(text: string): boolean {
  return PATTERNS.some((re) => re.test(text));
}

/**
 * Whether Claude's last reply asks for the terminal. Tool actions, notices, recaps and agent messages after it do
 * not count; a later message from the user (the request was answered, or moved on) clears it.
 */
export function lastReplyAsksForTerminal(events: readonly ChatEvent[]): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.kind === 'user') return false;
    if (e.kind === 'assistant') return asksForTerminal(e.text);
  }
  return false;
}
