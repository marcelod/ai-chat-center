import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ChatEvent } from '@shared/types';
import { eventText, fold } from '@shared/search';

// Find in the open conversation, like the browser's Ctrl+F: every occurrence of the text is highlighted
// (CSS Custom Highlight API, so the rendered Markdown is never touched) and ↑/↓ move between them.
// Case and accents are ignored, as in the hub's search. Text split by formatting (half bold) is not found,
// nor text inside buttons or hidden parts (a collapsed agent message shows only its first line).

const ALL = 'acc-search';
const CURRENT = 'acc-search-current';

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
type HighlightCtor = new (...ranges: Range[]) => unknown;

function registry(): { reg: HighlightRegistry; Highlight: HighlightCtor } | null {
  const reg = (globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined)?.highlights;
  const Highlight = (globalThis as unknown as { Highlight?: HighlightCtor }).Highlight;
  return reg && Highlight ? { reg, Highlight } : null;
}

function clearHighlights(): void {
  const r = registry();
  r?.reg.delete(ALL);
  r?.reg.delete(CURRENT);
}

/** Ranges of every occurrence of `query` in the text under `root`, in document order. */
export function findRanges(root: HTMLElement, query: string): Range[] {
  const q = fold(query.trim());
  if (!q) return [];
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      (n.parentElement?.closest('button, input, textarea, [aria-hidden="true"], [data-no-find]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const raw = node.data;
    // fold() keeps one char per char for the usual letters; when it does not, match without removing accents.
    let text = fold(raw);
    let needle = q;
    if (text.length !== raw.length) {
      text = raw.toLowerCase();
      needle = query.trim().toLowerCase();
      if (text.length !== raw.length) continue;
    }
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) {
      const r = document.createRange();
      r.setStart(node, at);
      r.setEnd(node, at + needle.length);
      ranges.push(r);
    }
  }
  return ranges;
}

/** Folded searchable text of each event, computed once per event object. */
const foldedText = new WeakMap<ChatEvent, string | null>();

/**
 * Indexes of the events whose text has `query` (case and accents ignored), searched in the data: the part of a
 * long conversation that is not rendered (spec 2026-12-01-perf-long-chat) is searched this way.
 */
export function eventHits(events: ChatEvent[], query: string): number[] {
  const q = fold(query.trim());
  if (!q) return [];
  const out: number[] = [];
  events.forEach((e, i) => {
    let text = foldedText.get(e);
    if (text === undefined) {
      const raw = eventText(e);
      text = raw === null ? null : fold(raw);
      foldedText.set(e, text);
    }
    if (text?.includes(q)) out.push(i);
  });
  return out;
}

/** `value` once it stopped changing for `ms`; null (search closed or too short) passes at once. */
export function useDebounced<V>(value: V | null, ms: number): V | null {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (value === null) {
      setSettled(null);
      return;
    }
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return value === null ? null : settled;
}

/**
 * The rendered part of a long conversation (spec 2026-12-01-perf-long-chat): events `first` to `end` (end
 * excluded) of the whole list, whose `hits` (indexes, ascending, see eventHits) are searched in the data.
 * `reveal(i)` renders event i; each rendered event's element carries its index in `data-ev`.
 */
export type Rendered = { hits: number[]; first: number; end: number; reveal: (index: number) => void };

/** What to select once the ranges are found again after a `reveal`. */
type Pending = { kind: 'newest' } | { kind: 'oldest' } | { kind: 'before' | 'after'; ev: number } | null;

/** The index of the event a range is in (a queued message, after all events: Infinity). */
function eventIndexOf(r: Range): number {
  const el = r.startContainer.parentElement?.closest('[data-ev]') as HTMLElement | null | undefined;
  const n = Number(el?.dataset.ev);
  return el && Number.isFinite(n) ? n : Infinity;
}

/** Hits before and after the rendered part. */
function outside(p: Rendered | undefined): { older: number[]; newer: number[] } {
  if (!p) return { older: [], newer: [] };
  return { older: p.hits.filter((i) => i < p.first), newer: p.hits.filter((i) => i >= p.end) };
}

/**
 * `query` null or shorter than the minimum: nothing is searched. `version` changes when the content does
 * (new events, another part rendered), so the ranges are found again. Starts at the newest occurrence (the
 * bottom of the chat). With `rendered`, an occurrence outside the rendered part is rendered when the search
 * gets to it (a new text, ↑ from the oldest rendered occurrence, ↓ from the newest).
 */
export function useFindInChat(root: RefObject<HTMLElement | null>, query: string | null, version: unknown, rendered?: Rendered) {
  const ranges = useRef<Range[]>([]);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState(0);
  const lastQuery = useRef<string | null>(null);
  const pending = useRef<Pending>(null);
  const part = useRef(rendered);
  part.current = rendered;

  const show = useCallback((i: number, scroll: boolean) => {
    const r = registry();
    const target = ranges.current[i];
    if (r) {
      r.reg.set(ALL, new r.Highlight(...ranges.current));
      if (target) r.reg.set(CURRENT, new r.Highlight(target));
      else r.reg.delete(CURRENT);
    }
    if (scroll && target) target.startContainer.parentElement?.scrollIntoView?.({ block: 'center' });
  }, []);

  /** The selected occurrence, also read by `step` between renders. */
  const at = useRef(0);
  const select = useCallback(
    (i: number, scroll: boolean) => {
      at.current = Math.max(i, 0);
      setCurrent(at.current);
      show(at.current, scroll);
    },
    [show],
  );

  /** Selects what `pending` asks for, or renders the part that has it (the effect runs again then). */
  const settle = useCallback((): void => {
    const found = ranges.current;
    const p = pending.current;
    const { older, newer } = outside(part.current);
    const reveal = part.current?.reveal;
    if (!p) return select(Math.min(at.current, found.length - 1), false);
    if (p.kind === 'newest' || p.kind === 'oldest') {
      // An occurrence further out than the rendered part, or a text found only outside it: render that part.
      const far = p.kind === 'newest' ? newer.at(-1) : older[0];
      const next = far ?? (found.length === 0 ? older.at(-1) : undefined);
      if (next !== undefined && reveal) return reveal(next);
      pending.current = null;
      return select(p.kind === 'newest' ? found.length - 1 : 0, true);
    }
    const idx = found.map(eventIndexOf);
    if (p.kind === 'before') {
      let i = idx.length - 1;
      while (i >= 0 && idx[i] >= p.ev) i--;
      if (i >= 0) {
        pending.current = null;
        return select(i, true);
      }
      if (older.length > 0 && reveal) return reveal(older[older.length - 1]);
      pending.current = { kind: 'newest' }; // none before it: wraps around to the newest
      return settle();
    }
    const i = idx.findIndex((n) => n > p.ev);
    if (i >= 0) {
      pending.current = null;
      return select(i, true);
    }
    if (newer.length > 0 && reveal) return reveal(newer[0]);
    pending.current = { kind: 'oldest' }; // none after it: wraps around to the oldest
    return settle();
  }, [select]);

  useLayoutEffect(() => {
    if (!query || !root.current) {
      ranges.current = [];
      setTotal(0);
      lastQuery.current = null;
      pending.current = null;
      clearHighlights();
      return;
    }
    ranges.current = findRanges(root.current, query);
    setTotal(ranges.current.length);
    // A new text goes to the newest occurrence; new messages keep the place (clamped).
    if (lastQuery.current !== query) pending.current = { kind: 'newest' };
    lastQuery.current = query;
    settle();
  }, [root, query, version, settle]);

  useLayoutEffect(() => clearHighlights, []);

  const step = useCallback(
    (delta: 1 | -1) => {
      const n = ranges.current.length;
      const { older, newer } = outside(part.current);
      if (n === 0 && older.length === 0 && newer.length === 0) return;
      if (n > 0 && (delta < 0 ? at.current > 0 : at.current < n - 1)) return select(at.current + delta, true);
      // Past the oldest or the newest rendered occurrence: the next one may be outside the rendered part.
      const edge = n > 0 ? eventIndexOf(ranges.current[delta < 0 ? 0 : n - 1]) : delta < 0 ? Infinity : -Infinity;
      pending.current = { kind: delta < 0 ? 'before' : 'after', ev: edge };
      settle();
    },
    [select, settle],
  );

  const { older, newer } = outside(rendered);
  return { total, current, more: older.length > 0 || newer.length > 0, next: () => step(1), previous: () => step(-1) };
}
