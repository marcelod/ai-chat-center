import { useEffect, useState } from 'react';

/**
 * Side-by-side conversations: at most two, one left and one right, with a divider between them. What is
 * remembered per browser (like the other UI prefs): the two conversations and the divider's place.
 */

/** The drag of a conversation from the list (its session id); attachments dragged onto the composer are files. */
export const SESSION_MIME = 'application/x-acc-session';

/** The narrowest a half may be; below twice this (plus the divider) only one conversation shows. */
export const MIN_HALF = 360;
/** The room the list takes beside the conversation (md and up), open and collapsed. */
const LIST_WIDTH = 360;
const LIST_COLLAPSED = 72;
/** Tailwind's md breakpoint: below it the list and the conversation take turns on the whole screen. */
const MD = 768;

const PAIR_KEY = 'acc.split';
const RATIO_KEY = 'acc.splitRatio';

export type StoredSplit = { left: string; right: string; active: 'left' | 'right' };

export function readSplit(): StoredSplit | null {
  try {
    const v = JSON.parse(localStorage.getItem(PAIR_KEY) ?? 'null') as Partial<StoredSplit> | null;
    if (!v || typeof v.left !== 'string' || typeof v.right !== 'string' || v.left === v.right) return null;
    return { left: v.left, right: v.right, active: v.active === 'right' ? 'right' : 'left' };
  } catch {
    return null;
  }
}

export function saveSplit(s: StoredSplit | null): void {
  try {
    if (s) localStorage.setItem(PAIR_KEY, JSON.stringify(s));
    else localStorage.removeItem(PAIR_KEY);
  } catch {
    /* storage unavailable: the split only lasts for this page */
  }
}

/** The left half's share of the width, 0.5 when none was stored. */
export function readRatio(): number {
  try {
    const n = Number(localStorage.getItem(RATIO_KEY));
    return Number.isFinite(n) && n > 0 && n < 1 ? n : 0.5;
  } catch {
    return 0.5;
  }
}

export function saveRatio(r: number): void {
  try {
    localStorage.setItem(RATIO_KEY, String(Math.round(r * 1000) / 1000));
  } catch {
    /* storage unavailable */
  }
}

/** The bounds of the left half's share so that both halves keep MIN_HALF in `width`. */
export function ratioBounds(width: number): { min: number; max: number } {
  if (width <= 2 * MIN_HALF) return { min: 0.5, max: 0.5 };
  const min = MIN_HALF / width;
  return { min, max: 1 - min };
}

export const clampRatio = (r: number, width: number): number => {
  const { min, max } = ratioBounds(width);
  return Math.min(max, Math.max(min, r));
};

/** The width the conversation area gets in a window `viewport` wide. */
export function mainWidth(viewport: number, collapsedList: boolean): number {
  return viewport >= MD ? viewport - (collapsedList ? LIST_COLLAPSED : LIST_WIDTH) : viewport;
}

/** Two halves fit side by side. */
export const fitsTwo = (width: number): boolean => width >= 2 * MIN_HALF;

/** The window's inner width, following resizes. */
export function useViewportWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/** A drag that carries a conversation of the list. */
export const carriesSession = (dt: DataTransfer | null | undefined): boolean => Array.from(dt?.types ?? []).includes(SESSION_MIME);
