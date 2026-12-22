// Reading Claude Code's screen for a side question (`/btw`), from the rendered rows. Claude Code 2.1.355 shows one in
// two ways: the side chat, a panel right of a `│` with its own input, or (with that built-in plugin off) an overlay
// under a `▔` rule in place of the prompt. Screens in test/fixtures/claude-code/2.1.355/side-question. Anything these
// rules do not name reads as "not at the prompt", and then nothing is typed.

export interface ScreenRows {
  rows: string[];
  /** The same rows with the dim cells blank: the grey placeholder of an empty prompt is dim, typed text is not. */
  solid: string[];
}

export interface SidePanelRead {
  kind: 'chat' | 'overlay';
  /** The keys go to it, not to the prompt (always so for the overlay). */
  focused: boolean;
  /** Still answering; false once it is done. */
  answering: boolean;
  /** Someone typed in the panel's own input. */
  typed: boolean;
  /** The side chat: the question (unless scrolled away) and the answer. The overlay: the question, maybe cut with `…`. */
  body: string;
  /** The overlay's answer, which it sets apart. */
  answer?: string;
  /** The overlay shows only the start of a longer answer (it offers to scroll). */
  cut?: boolean;
}

export interface SideScreen {
  /** `prompt`: the prompt box is there and takes the keys. `dialog`: Claude Code asks for something. */
  at: 'prompt' | 'dialog' | 'other';
  /** The unsent text in the prompt box ('' when empty). */
  text: string;
  panel: SidePanelRead | null;
}

const RULE = /^─{8,}[^│]*$/;
const MENU_CURSOR = /^\s+❯\s/;
const MENU_ROWS = 15;
/** A dialog that opened while the prompt held text waits for that text to go. */
const HELD = /Send or clear your message to answer/;

/** The prompt box: rows [top, bottom] are its rules. The last pair on screen, with `❯` right under the top one. */
function promptBox(rows: string[]): { top: number; bottom: number } | null {
  for (let bottom = rows.length - 1; bottom >= 2; bottom--) {
    if (!RULE.test(rows[bottom])) continue;
    for (let top = bottom - 1; top >= 0; top--) if (RULE.test(rows[top])) return /^❯(?:\s|$)/.test(rows[top + 1] ?? '') && top + 1 < bottom ? { top, bottom } : null;
    return null;
  }
  return null;
}

/** Array.findLastIndex, which this TypeScript target does not know. */
function lastRow(rows: string[], is: (r: string) => boolean): number {
  for (let i = rows.length - 1; i >= 0; i--) if (is(rows[i])) return i;
  return -1;
}

const CHAT_INPUT = /│ ❯(?:\s|$)/;
const PANEL_RULE = /│─{8,}\s*$/;

function readChat(s: ScreenRows): SidePanelRead | null {
  const { rows } = s;
  for (let i = rows.length - 2; i >= 1; i--) {
    const col = rows[i].search(CHAT_INPUT);
    if (col < 0 || rows[i - 1].search(PANEL_RULE) !== col || rows[i + 1].search(PANEL_RULE) !== col) continue;
    const hint = rows[i + 2]?.slice(col + 1) ?? '';
    const focused = /ctrl\+x x to close/.test(hint);
    if (!focused && !/to type here/.test(hint)) return null;
    const lines: string[] = [];
    for (let r = i - 2; r >= 0; r--) {
      // An emoji of several characters left of the panel moves its edge right in that row's text.
      const edge = rows[r].indexOf('│', col);
      if (edge < 0 || edge > col + 12) break;
      // The panel's own close button, on its first row.
      lines.unshift(rows[r].slice(edge + 1).replace(/\s✕\s*$/, '').trim());
    }
    const body = lines.filter((r) => r && !/^(?:↑ \d+ more)?(?: · )?(?:↓ \d+ more)?$/.test(r));
    // The placeholder is dim only while the panel has the keys.
    const typed = !/^(?:Ask a side question)?$/.test(s.solid[i].slice(col + 3).replace('⏎', '').trim());
    return { kind: 'chat', focused, answering: /esc to stop/.test(hint) || /^\S? ?Answering…$/.test(body[body.length - 1] ?? ''), typed, body: body.join('\n') };
  }
  return null;
}

function readOverlay(rows: string[]): SidePanelRead | null {
  const top = lastRow(rows, (r) => /^▔{20,}/.test(r));
  if (top < 0) return null;
  const foot = lastRow(rows, (r) => /^\s.*\besc to close\b/.test(r));
  // The questions of this session, the last one being answered, then an empty row and the answer.
  let start = top + 1;
  while (start < foot && !rows[start].trim()) start++;
  let end = start;
  while (end < foot && rows[end].trim()) end++;
  const asked = lastRow(rows.slice(start, end), (r) => /^\s*\/btw\s/.test(r));
  if (foot <= top || asked < 0) return null;
  const text = (from: number, to: number) => rows.slice(from, to).map((r) => r.replace(/\s[↑↓]$/, '').trim()).filter(Boolean);
  // Shown last while a permission waits behind the overlay: neither the answer nor the end of "Answering…".
  const answer = text(end, foot).filter((r) => !/^A request is waiting for your answer\b/.test(r));
  return {
    kind: 'overlay',
    focused: true,
    answering: /^\S? ?Answering…$/.test(answer[answer.length - 1] ?? ''),
    typed: false,
    body: text(start + asked, end).join('\n').replace(/^\/btw /, ''),
    answer: answer.join('\n'),
    cut: /to scroll\b/.test(rows[foot]),
  };
}

export function readSideScreen(s: ScreenRows): SideScreen {
  const { rows, solid } = s;
  const overlay = readOverlay(rows);
  if (overlay) return { at: 'other', text: '', panel: overlay };
  const panel = readChat(s);
  const box = promptBox(rows);
  if (!box) return { at: rows.some((r) => MENU_CURSOR.test(r)) ? 'dialog' : 'other', text: '', panel };
  const text = solid
    .slice(box.top + 1, box.bottom)
    .map((r, i) => (i === 0 ? r.replace(/^❯/, '') : r))
    .join('\n')
    .trim()
    // The hint Claude Code adds after a bare `/btw `, which is not always dim.
    .replace(/^\/btw\s+\[question\]$/, '/btw');
  const above = rows.slice(Math.max(0, box.top - MENU_ROWS), box.top);
  if (above.some((r) => HELD.test(r))) return { at: 'dialog', text, panel };
  if ([...above, ...rows.slice(box.bottom + 1)].some((r) => MENU_CURSOR.test(r))) return { at: 'other', text, panel };
  return { at: 'prompt', text, panel };
}

/** Text as compared with the screen: no spaces (the screen wraps) and no invisible characters (it drops them). */
export const squash = (s: string) => s.replace(/[\s\p{Cf}\u{fe00}-\u{fe0f}]/gu, '');

/** Letters and digits only: what is left the same by the screen's drawing of Markdown and by its wrapping. */
const glyphs = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const share = (part: string[], whole: Set<string>) => (part.length ? part.filter((w) => whole.has(w)).length / part.length : 0);

/** What the panel shows of the answer. */
export const panelAnswer = (p: SidePanelRead, question: string): string => p.answer ?? shownAnswer(p.body, question);

/** Whether the panel shows `question`, as far as it can be seen. */
export function showsQuestion(p: SidePanelRead, question: string): boolean {
  if (p.kind === 'chat') return shownAnswer(p.body, question) !== p.body;
  const seen = squash(p.body);
  return seen.endsWith('…') ? squash(question).startsWith(seen.slice(0, -1)) : seen === squash(question);
}

/** The side chat after the last `question` (all of it when the question scrolled away). */
function shownAnswer(body: string, question: string): string {
  // The question follows a `❯`, under a row with the names of the threads when there are several.
  const starts = [0, ...[...body.matchAll(/^❯/gm)].map((m) => m.index)].reverse();
  for (const at of starts) {
    const rest = afterQuestion(body.slice(at), question);
    if (rest !== null) return rest;
  }
  return body;
}

function afterQuestion(body: string, question: string): string | null {
  const q = squash(question);
  const from = body.replace(/^❯\s*/, '');
  let seen = '';
  for (let i = 0; i < from.length && seen.length < q.length; i++) {
    seen += squash(from[i]);
    if (!q.startsWith(seen)) return null;
    if (seen.length === q.length) return from.slice(i + 1);
  }
  return null;
}

/**
 * Whether `text` (handed over by the hook) is the answer the panel shows, and not a prompt suggestion or a recap that
 * ended meanwhile. The panel draws Markdown, breaks lines and shows part of a long answer: what it shows must be
 * in `text`, and either a good part of it or how `text` starts. With little room left, a `cut` answer may show only a
 * few short lines: then they are enough when `text` starts with exactly them.
 */
export function isShownAnswer(shown: string, text: string, cut = false): boolean {
  const a = glyphs(shown);
  const b = glyphs(text);
  if (!a || !b) return !a && !b && squash(shown).includes(squash(text));
  if (a === b || (a.length >= 40 && b.includes(a)) || (cut && b.startsWith(a))) return true;
  const sw = words(shown);
  const tw = words(text);
  if (share(sw, new Set(tw)) < 0.8) return false;
  return sw.length >= 12 || share(tw.slice(0, 12), new Set(sw)) >= 0.8;
}
