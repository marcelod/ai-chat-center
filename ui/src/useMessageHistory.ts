// ↑ and ↓ in the message field walk the messages the author sent in the conversation, like a shell
// (spec 2026-12-01-composer-history).
import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { splitAttachments } from '@shared/attachments';
import type { ChatEvent } from '@shared/types';

/**
 * The texts the author sent in a conversation, oldest first: user messages typed in the terminal or sent from
 * the app, then the ones still queued. `!` shell commands are left out (sent again from the app they would be
 * a prompt, not a shell command), and so are attachments (only the text comes back) and empty texts.
 * Consecutive repeats count once.
 */
export function sentHistory(events: readonly ChatEvent[], queued: readonly { text: string }[] = []): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const text = splitAttachments(raw).text.trim();
    if (text && out[out.length - 1] !== text) out.push(text);
  };
  for (const e of events) if (e.kind === 'user' && !e.shell) add(e.text);
  for (const m of queued) add(m.text);
  return out;
}

type Options = {
  entries: readonly string[];
  text: string;
  setText: (text: string) => void;
  ref: RefObject<HTMLTextAreaElement | null>;
  /** The conversation: history and the put-aside draft start over when it changes. */
  resetKey: string;
  /** The textarea's line height and vertical padding, to tell whether a line wraps. */
  lineHeight: number;
  padding: number;
};

/** The text wraps onto more lines than it has: the caret's logical line no longer says where it is on screen. */
function wraps(el: HTMLTextAreaElement, text: string, lineHeight: number, padding: number): boolean {
  const lines = text.split('\n').length;
  return el.scrollHeight - 2 * padding > lines * lineHeight + lineHeight / 2;
}

/**
 * History for the message field. `onKeyDown` returns true when it took the key. ↑ acts only with the caret on
 * the first line, ↓ only on the last (when the text wraps: at its very start or end), so moving in a long text
 * is not disturbed; while an entry is shown untouched with the caret at its end, ↑ and ↓ keep walking.
 * Typing in a shown entry makes it the new draft. `draftFor(text)` is what to keep as the conversation's
 * draft: the text typed before ↑, not the entry being shown.
 */
export function useMessageHistory({ entries, text, setText, ref, resetKey, lineHeight, padding }: Options) {
  // Index in `entries` of the shown entry (-1: none), the text it showed, and the draft put aside.
  const pos = useRef(-1);
  const shown = useRef<string | null>(null);
  const draft = useRef('');
  const caretToEnd = useRef(false);

  // Another conversation: start over (the composer is also remounted per conversation).
  useLayoutEffect(() => {
    pos.current = -1;
    shown.current = null;
    draft.current = '';
  }, [resetKey]);

  useLayoutEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = ref.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
  }, [text, ref]);

  const show = (next: number) => {
    const value = next < 0 ? draft.current : entries[next];
    pos.current = next;
    shown.current = next < 0 ? null : value;
    caretToEnd.current = true;
    setText(value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return false;
    const el = e.currentTarget;
    const value = el.value;
    if (!(pos.current >= 0 && pos.current < entries.length && shown.current === value)) {
      // Not browsing, or the shown entry was edited: what is in the box is the draft now.
      pos.current = -1;
      shown.current = null;
    }
    const atEnd = el.selectionStart === value.length && el.selectionEnd === value.length;
    const walking = pos.current >= 0 && atEnd;
    const wrapped = wraps(el, value, lineHeight, padding);
    if (e.key === 'ArrowUp') {
      const onFirst = wrapped ? el.selectionStart === 0 && el.selectionEnd === 0 : !value.slice(0, el.selectionStart).includes('\n');
      if (!walking && !onFirst) return false;
      const next = pos.current < 0 ? entries.length - 1 : pos.current - 1;
      if (next < 0) return false;
      if (pos.current < 0) draft.current = value;
      e.preventDefault();
      show(next);
      return true;
    }
    if (pos.current < 0) return false;
    const onLast = wrapped ? atEnd : !value.slice(el.selectionEnd).includes('\n');
    if (!walking && !onLast) return false;
    e.preventDefault();
    show(pos.current + 1 < entries.length ? pos.current + 1 : -1);
    return true;
  };

  const draftFor = useCallback((current: string) => (pos.current >= 0 && shown.current === current ? draft.current : current), []);

  return { onKeyDown, draftFor };
}
