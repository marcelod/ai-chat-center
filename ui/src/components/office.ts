// The office scene background (spec 2026-12-10-scene-signals): people at desks, one for the conversation (the
// orange shirt) and one per working subagent; the room gets messier with the context stages, the coffee pot
// empties with the 5-hour usage, the wall board shows the model, and the reactions play on top (scene review
// 0.11.12: one monitor size, the model on the board, the coffee machine on a counter, snow for a cold cache).
// Pure data here; OfficeScene.tsx draws it.

import type { ModelFamily, SceneStage, SceneView } from './scene';
import { seeded } from './scene';
import { crewSize, moodPace, resourceOf, type Resource } from './crew';

/** The design is 600 units tall; the floor starts at 390 and the room is as wide as the box allows. */
export const OFFICE_H = 600;
export const FLOOR_TOP = 390;

/**
 * How far down the 600-unit room sits in a taller box (a phone in portrait): a little above the middle, so the
 * desks stay clear of the newest messages at the bottom; the wall above and the floor below grow.
 */
export const officeOffset = (height: number): number => Math.max(0, Math.round((height - OFFICE_H) * 0.4));
/** Desk rows from the back (smaller) to the front, with the lanes walkers use between them. */
export const ROWS = [
  { y: 452, s: 1.2 },
  { y: 522, s: 1.4 },
  { y: 596, s: 1.6 },
] as const;
export const LANES = [
  { y: 486, s: 1.3 },
  { y: 558, s: 1.5 },
] as const;
export const COLS = 4;
/** The conversation's desk: the middle row, nearest the right edge (clear of Claude's wide replies). */
export const MAIN_DESK = 4;
/** Which desk each person takes, from the right side of the room to the left. Desk index = row * COLS + column. */
export const DESK_ORDER = [4, 8, 0, 5, 9, 1, 6, 10, 2, 7, 11, 3] as const;

/**
 * The wall board's chart: one per model family (Opus rising bars, Sonnet a line, Haiku a small donut); Fable has
 * no drawing of its own and shows Opus's bars under its own name. No model (or one the app does not know) leaves
 * the board with sticky notes and a to-do list, no name.
 */
export type BoardChart = 'bars' | 'line' | 'donut' | 'notes';
export type OfficeBoard = { name?: string; chart: BoardChart };
export const BOARD: Record<ModelFamily, Required<OfficeBoard>> = {
  opus: { name: 'Opus', chart: 'bars' },
  sonnet: { name: 'Sonnet', chart: 'line' },
  haiku: { name: 'Haiku', chart: 'donut' },
  fable: { name: 'Fable', chart: 'bars' },
};
const NO_BOARD: OfficeBoard = { chart: 'notes' };

export type SeatPose = 'type' | 'rest' | 'raise' | 'panic';
export type WalkPose = 'carry' | 'run' | 'panic';

export type OfficePerson =
  | { id: number; main: boolean; at: 'desk'; desk: number; pose: SeatPose; sweat: boolean }
  | { id: number; main: false; at: 'floor'; lane: 0 | 1; pose: WalkPose; speed: number; sweat: boolean };

export type OfficeDesk = {
  index: number;
  /** Who sits there (a person's id), if anyone. */
  occupant: number | null;
  mug: boolean;
  /** Sheets in the paper stack. */
  stack: number;
  /** The desk phone rings (with a "!" at stage 2+, a "?" on the main desk while waiting). */
  ringing: boolean;
  /** An empty desk whose monitor fell over in the chaos. */
  knocked: boolean;
  /** Paper coffee cups piled on the main desk during a long turn. */
  cups: number;
};

export type Scrap = { x: number; y: number; turn: number };

export type OfficeModel = {
  stage: SceneStage;
  time: 'day' | 'night';
  people: OfficePerson[];
  desks: OfficeDesk[];
  /** Typing speed: fast with high effort or from stage 3, still at rest. */
  typing: 'fast' | 'normal' | 'still';
  /** Walkers' and typing animation speed for what Claude is doing. */
  pace: number;
  /** Focus lines around the main person (high effort). */
  focus: boolean;
  /** The main person raises a hand with a "?" and the main desk's phone rings. */
  waiting: boolean;
  /** A compaction: the cleaner sweeps in from the door and the clutter is gone. */
  cleaner: boolean;
  longTurn: boolean;
  /** Papers on the floor (x as a fraction of the room width, y in design units). */
  floor: Scrap[];
  /** Papers flying across the room. */
  flying: number;
  lights: 'steady' | 'flicker' | 'strobe';
  plant: 'green' | 'wilted' | 'fallen';
  clockSpin: 'normal' | 'fast' | 'wild';
  alarm: boolean;
  fire: boolean;
  /** The coffee pot (5-hour usage); none when that driver is off. */
  coffee: Resource | null;
  /** Steam over the pot while the room is calm and there is coffee left (no pot, no steam: usage off). */
  steam: boolean;
  /** The model's name and chart on the wall board. */
  board: OfficeBoard;
  /** A cold cache: snow falls outside the window and piles on the sill. */
  snow: boolean;
};

const FLOOR_PAPERS = [0, 0, 2, 7, 14] as const;
const FLYING = [0, 0, 0, 12, 26] as const;
const WALK_SPEED = [0, 0, 55, 110, 150] as const;

/** Whether person i walks around instead of sitting (never the conversation's person). */
function walks(i: number, stage: SceneStage): boolean {
  if (i === 0) return false;
  if (stage === 4) return true;
  if (stage === 3) return i % 2 === 1;
  if (stage === 2) return i % 4 === 3;
  return false;
}

export function officeModel(view: SceneView, day: boolean): OfficeModel {
  const { stage } = view;
  const n = crewSize(view);
  const working = view.mood === 'working';
  const tidy = view.compacting;
  const speed = moodPace(view.mood);
  const people: OfficePerson[] = [];
  const occupant = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const sweat = stage >= 3 || (view.longTurn && working);
    if (walks(i, stage)) {
      const pose: WalkPose = stage === 4 ? 'panic' : stage === 3 ? 'run' : 'carry';
      people.push({ id: i, main: false, at: 'floor', lane: (i % 2) as 0 | 1, pose, speed: Math.round((WALK_SPEED[stage] + seeded(i) * 30) * speed), sweat });
      continue;
    }
    const desk = DESK_ORDER[i];
    occupant.set(desk, i);
    let pose: SeatPose = working ? 'type' : 'rest';
    if (i === 0 && stage === 4) pose = 'panic';
    if (i === 0 && view.waiting) pose = 'raise';
    people.push({ id: i, main: i === 0, at: 'desk', desk, pose, sweat: i === 0 ? sweat || view.longTurn : sweat });
  }
  const desks: OfficeDesk[] = Array.from({ length: ROWS.length * COLS }, (_, index) => {
    const who = occupant.get(index) ?? null;
    const main = index === MAIN_DESK;
    return {
      index,
      occupant: who,
      mug: !tidy && stage >= 1 && seeded(index + 50) > 0.35,
      stack: !tidy && stage >= 2 ? 2 + stage * 2 : 0,
      // the main desk's phone rings only for a question, so its monitor and the "?" stay clear
      ringing: main ? view.waiting : stage >= 2 && seeded(index + 70) > 0.55,
      knocked: who === null && stage >= 3 && seeded(index + 90) > 0.45,
      cups: main && view.longTurn ? 3 : 0,
    };
  });
  const floor: Scrap[] = tidy
    ? []
    : Array.from({ length: FLOOR_PAPERS[stage] }, (_, k) => ({
        x: Math.round((0.04 + seeded(k + 120) * 0.92) * 1000) / 1000,
        y: Math.round(FLOOR_TOP + 30 + seeded(k + 140) * 170),
        turn: Math.round((seeded(k + 160) - 0.5) * 120),
      }));
  const coffee = resourceOf(view.usage);
  return {
    stage,
    time: day ? 'day' : 'night',
    people,
    desks,
    typing: !working ? 'still' : view.effortHigh || stage >= 3 ? 'fast' : 'normal',
    pace: speed,
    focus: view.effortHigh,
    waiting: view.waiting,
    cleaner: view.compacting,
    longTurn: view.longTurn,
    floor,
    flying: tidy ? 0 : FLYING[stage],
    lights: stage === 4 ? 'strobe' : stage === 3 ? 'flicker' : 'steady',
    plant: stage === 4 ? 'fallen' : stage === 3 ? 'wilted' : 'green',
    clockSpin: stage === 4 ? 'wild' : stage === 3 ? 'fast' : 'normal',
    alarm: stage === 4,
    fire: stage === 4,
    coffee,
    steam: stage <= 1 && !!coffee && !coffee.empty,
    board: (view.model && BOARD[view.model]) || NO_BOARD,
    snow: view.cold,
  };
}

/** Where each desk stands for a room `width` units wide: columns from the right edge, closer on a narrow box. */
const deskGap = (width: number) => Math.max(100, Math.min(215, (Math.min(width, 960) - 120) / COLS));
const deskRight = (width: number) => width - 70;

export function deskLayout(width: number): { x: number; y: number; s: number }[] {
  const gap = deskGap(width);
  const right = deskRight(width);
  const out: { x: number; y: number; s: number }[] = [];
  ROWS.forEach((r, ri) => {
    for (let c = 0; c < COLS; c++) out.push({ x: Math.round(right - c * gap - (ri % 2) * gap * 0.22), y: r.y, s: r.s });
  });
  return out;
}

/** The back-wall window panes run from WINDOW_TOP to WINDOW_BOTTOM (design units), with the sill just below. */
export const WINDOW_TOP = 46;
export const WINDOW_BOTTOM = 204;
/** The wall board's width; it hangs under the clock, its left edge `width - BOARD_RIGHT`. */
export const BOARD_W = 118;
export const BOARD_RIGHT = 126;

/**
 * The back wall for a room `width` units wide: the door on the left, windows, the coffee counter, the printer, and
 * the clock with the board under it on the right. `counter` is the coffee counter's centre.
 */
export function wallLayout(width: number): { door: number; cooler: number | null; windows: { x: number; w: number }[]; plant: number; counter: number; printer: number; clock: number; board: number } {
  const gap = deskGap(width);
  const right = deskRight(width);
  // the coffee counter, the plant and the printer stand in the gaps between the back row's desks
  const counter = Math.round(right - gap * 0.5 - 13);
  const printer = Math.round(right - gap * 1.5);
  const door = Math.max(16, width - 960);
  const cooler = width >= 640 ? door + 96 : null;
  // a bigger window than before (scene review 0.11.12): it starts closer to the door and is up to 240 wide
  const start = (cooler ?? door + 60) + 30;
  const end = width - 148;
  let count = Math.max(1, Math.floor((end - start + 40) / 230));
  let w = Math.min(240, (end - start - 40 * (count - 1)) / count);
  if (w < 110) {
    count = 1;
    w = Math.max(96, Math.min(240, end - start));
  }
  const windows = Array.from({ length: count }, (_, k) => ({ x: Math.round(start + k * (w + 40)), w: Math.round(w) }));
  return { door, cooler, windows, plant: Math.round(right - gap * 2.5), counter, printer, clock: width - 52, board: width - BOARD_RIGHT };
}
