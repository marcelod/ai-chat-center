// The desk scene background (spec 2026-12-07-desk-background): a desk that gets messier as the session's
// context fills up, a window with the weather scene's sky, and a piggy bank that empties as the account's
// 5-hour usage grows. Pure data here; DeskScene.tsx draws it.

import type { Usage } from '@shared/types';
import { seeded, type SceneStage } from './scene';

/** Width of the group on the right that holds the window, the laptop and the piggy bank. */
export const GROUP_W = 300;
/** Height of the desk: its front up to 46 px, its top up to 90 px. */
export const DESK_TOP = 90;

export type Litter = { kind: 'paper' | 'ball' | 'pen'; left: number; bottom: number; turn: number; color: string };

export type DeskModel = {
  stage: SceneStage;
  time: 'day' | 'night';
  /** Sticky notes on the wall. */
  notes: number;
  /** Things on the desk, each from its stage on. */
  papers: boolean;
  pens: boolean;
  pizza: boolean;
  stack: boolean;
  /** The plant wilts from 80%. */
  wilted: boolean;
  /** Steam over the coffee while the desk is still tidy. */
  steam: boolean;
  /** The last stage: coffee spilled, the laptop's alert and smoke, papers flying, the cat, the clock spinning. */
  chaos: boolean;
  /** Papers and paper balls along the rest of the desk, to the left of the group (percent of the width). */
  litter: Litter[];
};

const NOTES = [0, 1, 3, 6, 9] as const;
const LITTER = [0, 2, 4, 7, 10] as const;
const PENS = ['#2b6cb0', '#e63946', '#2a9d8f'];

export function deskModel(stage: SceneStage, day: boolean): DeskModel {
  const litter: Litter[] = Array.from({ length: LITTER[stage] }, (_, k) => {
    const r = seeded(k + 40);
    const kind: Litter['kind'] = k % 3 === 0 ? 'paper' : k % 3 === 1 ? 'ball' : 'pen';
    return {
      kind,
      left: Math.round(4 + ((k * 37) % 56) + r * 4),
      bottom: Math.round(50 + seeded(k + 60) * 18),
      turn: Math.round((seeded(k + 80) - 0.5) * 30),
      color: PENS[k % PENS.length],
    };
  });
  return {
    stage,
    time: day ? 'day' : 'night',
    notes: NOTES[stage],
    papers: stage >= 1,
    pens: stage >= 2,
    pizza: stage >= 3,
    stack: stage >= 3,
    wilted: stage >= 3,
    steam: stage <= 1,
    chaos: stage === 4,
    litter,
  };
}

/**
 * The account's 5-hour usage (0–100) for the scenes that show it, and when its window restarts. A window whose
 * reset time has passed started again at 0%. None when no usage is recorded (the status line wrapper is off) or
 * the status line stopped updating (detached).
 */
export function fiveHourUsed(usage: Usage | undefined, now: number): { used: number; resetsAt: string } | null {
  const w = usage?.fiveHour;
  if (!w || usage?.detached) return null;
  const live = Date.parse(w.resetsAt) > now;
  return { used: live ? Math.min(100, Math.max(0, w.usedPercentage)) : 0, resetsAt: w.resetsAt };
}

export type Piggy = {
  /** Coins in the two stacks next to it, 16 when the 5-hour window is unused. */
  coins: number;
  mood: 'happy' | 'sad' | 'broken';
  /** When broken: when the 5-hour window starts again. */
  resetsAt?: string;
};

/**
 * The piggy bank for the account's 5-hour usage: full at 0%, crying with one coin left under 15% remaining,
 * broken at the limit. A window whose reset time has passed started again at 0%. No usage recorded (the status
 * line wrapper is off) or a status line that stopped updating: no piggy bank.
 */
export function piggyModel(usage: Usage | undefined, now: number): Piggy | null {
  const five = fiveHourUsed(usage, now);
  if (!five) return null;
  const { used, resetsAt } = five;
  if (used >= 100) return { coins: 0, mood: 'broken', resetsAt };
  const left = 100 - used;
  const sad = left < 15;
  return { coins: Math.max(sad ? 1 : 0, Math.round((left / 100) * 16)), mood: sad ? 'sad' : 'happy' };
}
