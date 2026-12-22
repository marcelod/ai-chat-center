import type { Question } from '@shared/types';

/**
 * What call mode reads aloud (spec 2026-12-22-voice-call-mode): a reply's Markdown turned into plain sentences,
 * without what only makes sense on screen, and the match of a spoken answer to a question's options.
 */

/** The short phrases said in place of what is not read. Come from the locale (`ui.call.read.*`). */
export type ReadPhrases = {
  code: string;
  table: string;
  image: string;
  link: string;
  more: string;
};

/** Read at most this many paragraphs (each list item counts, headings do not) and characters, then say the rest is on screen. */
export const MAX_READ_PARAGRAPHS = 5;
export const MAX_READ_CHARS = 700;

const FENCE = /^\s*(```|~~~)/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
/** A path or a file name with folders: two slashes or more (`/home/x/y`, `src/a/b.ts`, `~/a/b`). */
const PATH = /(?:~|\.{1,2})?(?:\/[\w.@+-]+){2,}\/?|\b[\w.@+-]+(?:\/[\w.@+-]+){2,}\/?/g;
const URL = /\bhttps?:\/\/\S+/g;

const lastSegment = (p: string) => p.replace(/\/+$/, '').split('/').pop() ?? p;

/** Inline Markdown of one line to plain words. */
function inline(line: string, say: ReadPhrases): string {
  return (
    line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ` ${say.image} `)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<(https?:\/\/[^>]+)>/g, ` ${say.link} `)
      .replace(URL, ` ${say.link} `)
      .replace(/`([^`]+)`/g, '$1')
      // a long path is read as its file name (the folder is on screen)
      .replace(PATH, (p) => lastSegment(p))
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
      .replace(/~~(.+?)~~/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Ends a spoken line with a full stop when it has no punctuation, so the voice pauses between items. */
const stop = (s: string) => (/[.!?…:;]$/.test(s) ? s : `${s}.`);

/**
 * The reply as it is read aloud: paragraphs of plain sentences, a short phrase for each code block, table and image,
 * cut after MAX_READ_PARAGRAPHS paragraphs or about MAX_READ_CHARS characters with "the rest is on screen".
 */
export function speakableReply(markdown: string, say: ReadPhrases): string {
  const blocks: { text: string; heading?: true }[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ text: para.map(stop).join(' ') });
    para = [];
  };
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (FENCE.test(raw)) {
      flush();
      const fence = raw.trim().slice(0, 3);
      while (++i < lines.length && !lines[i].trim().startsWith(fence));
      if (blocks.at(-1)?.text !== stop(say.code)) blocks.push({ text: stop(say.code) });
      continue;
    }
    if (TABLE_ROW.test(raw)) {
      flush();
      while (i + 1 < lines.length && TABLE_ROW.test(lines[i + 1])) i++;
      blocks.push({ text: stop(say.table) });
      continue;
    }
    if (!raw.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)) {
      flush();
      continue;
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+/.test(raw);
    const text = inline(raw.replace(/^\s*#{1,6}\s+/, '').replace(/^\s*>\s?/, '').replace(/^\s*(?:[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, ''), say);
    if (!text) continue;
    // headings and list items are paragraphs of their own: each one counts toward the cut
    if (/^\s*#/.test(raw)) {
      flush();
      blocks.push({ text: stop(text), heading: true });
    } else if (item) {
      flush();
      blocks.push({ text: stop(text) });
    } else para.push(text);
  }
  flush();

  const out: string[] = [];
  let chars = 0;
  let paragraphs = 0;
  for (const b of blocks) {
    if (paragraphs >= MAX_READ_PARAGRAPHS || (out.length > 0 && chars + b.text.length > MAX_READ_CHARS)) {
      out.push(stop(say.more));
      break;
    }
    if (out.length === 0 && b.text.length > MAX_READ_CHARS) {
      // one long first paragraph: up to its last sentence (or word) that fits
      const head = b.text.slice(0, MAX_READ_CHARS);
      const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
      out.push(end > MAX_READ_CHARS / 3 ? head.slice(0, end + 1) : `${head.slice(0, head.lastIndexOf(' '))}…`);
      out.push(stop(say.more));
      break;
    }
    out.push(b.text);
    chars += b.text.length;
    if (!b.heading) paragraphs++;
  }
  return out.join(' ');
}

/** Lower case, no accents, no punctuation, single spaces: how spoken and written words are compared. */
export const normalize = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Number words (both languages, normalised) for options 1 to 6. */
const NUMBERS: Record<string, number> = {
  um: 1, uma: 1, primeiro: 1, primeira: 1, one: 1, first: 1,
  dois: 2, duas: 2, segundo: 2, segunda: 2, two: 2, second: 2,
  tres: 3, terceiro: 3, terceira: 3, three: 3, third: 3,
  quatro: 4, quarto: 4, quarta: 4, four: 4, fourth: 4,
  cinco: 5, quinto: 5, quinta: 5, five: 5, fifth: 5,
  seis: 6, sexto: 6, sexta: 6, six: 6, sixth: 6,
};
/** Words around a number that do not change it: "a opção 2", "option two", "the first one". */
const FILLER = new Set(['a', 'o', 'e', 'opcao', 'alternativa', 'numero', 'option', 'number', 'the', 'one', 'and', 'quero', 'escolho', 'pick', 'choose']);

/** The option numbers (1-based) said in the answer: digits anywhere, number words only in a short answer of numbers. */
function spokenNumbers(words: string[], count: number): number[] {
  const out: number[] = [];
  for (const w of words) {
    if (/^\d+$/.test(w)) out.push(Number(w));
  }
  const onlyNumbers = words.every((w) => FILLER.has(w) || NUMBERS[w] !== undefined || /^\d+$/.test(w));
  if (onlyNumbers) {
    // "one" is a number only on its own ("the second one" is option 2)
    const said = words.filter((w) => NUMBERS[w] !== undefined && w !== 'one').map((w) => NUMBERS[w]);
    if (said.length === 0 && out.length === 0 && words.includes('one')) said.push(1);
    out.push(...said);
  }
  return [...new Set(out)].filter((n) => n >= 1 && n <= count);
}

/**
 * The options a spoken answer picks, by number ("2", "opção dois", "the first") or by label, ignoring case and accents.
 * One option for a single choice (null when none or more than one fit); one or more for a multiple choice.
 */
export function matchOptions(spoken: string, q: Pick<Question, 'options' | 'multiSelect'>): string[] | null {
  const said = normalize(spoken);
  if (!said) return null;
  const labels = q.options.map((o) => normalize(o.label));
  const words = said.split(' ');
  const picked = new Set<number>();
  // the whole answer is a label
  const whole = labels.indexOf(said);
  if (whole >= 0) picked.add(whole);
  else {
    for (const n of spokenNumbers(words, labels.length)) picked.add(n - 1);
    // a label said inside the answer ("quero a opção revisar primeiro"), as whole words
    const padded = ` ${said} `;
    const inside = labels.map((l, i) => (l && padded.includes(` ${l} `) ? i : -1)).filter((i) => i >= 0);
    // a longer label that contains a shorter one wins ("sim, sempre" over "sim")
    for (const i of inside) if (!inside.some((j) => j !== i && labels[j].length > labels[i].length && labels[j].includes(labels[i]))) picked.add(i);
    // a short answer that is the start of one label only ("revisar" for "Revisar primeiro")
    if (picked.size === 0 && said.length >= 3) {
      const starts = labels.map((l, i) => (l.startsWith(`${said} `) ? i : -1)).filter((i) => i >= 0);
      if (starts.length === 1) picked.add(starts[0]);
    }
  }
  const list = [...picked].sort((a, b) => a - b).map((i) => q.options[i].label);
  if (list.length === 0) return null;
  if (!q.multiSelect && list.length > 1) return null;
  return list;
}

/** The phrases a question is read with. Come from the locale (`ui.call.question.*`). */
export type QuestionPhrases = {
  /** "{n} options:" style lead before the list. */
  options: (n: number) => string;
  /** "Option {n}: {label}." */
  option: (n: number, label: string) => string;
  /** How to answer (single or multiple choice). */
  howTo: (multi: boolean) => string;
};

/** A question as it is read aloud: the question, each option with its number, and how to answer. */
export function speakableQuestion(q: Question, say: QuestionPhrases): string {
  const parts = [stop(q.question.trim()), say.options(q.options.length)];
  q.options.forEach((o, i) => parts.push(stop(say.option(i + 1, o.label.trim()))));
  parts.push(say.howTo(Boolean(q.multiSelect)));
  return parts.join(' ');
}
