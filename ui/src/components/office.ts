// The office scene background (spec 2026-12-10-scene-signals): people at desks, one for the conversation (the
// orange shirt) and one per working subagent; the room gets messier with the context stages, the coffee pot
// empties with the 5-hour usage, and the reactions play on top. Pure data here; OfficeScene.tsx draws it.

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

export type MonitorSize = 'large' | 'medium' | 'small';
export const MONITOR: Record<ModelFamily, MonitorSize> = { opus: 'large', sonnet: 'medium', haiku: 'small', fable: 'large' };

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
  monitor: MonitorSize;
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
  /** Steam over the coffee while the room is calm and there is coffee left. */
  steam: boolean;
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
      monitor: main && view.model ? MONITOR[view.model] : 'medium',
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
    steam: stage <= 1 && !(coffee?.empty ?? false),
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

/** The back wall for a room `width` units wide: the door on the left, windows, the coffee cabinet, the printer and the clock on the right. */
export function wallLayout(width: number): { door: number; cooler: number | null; windows: { x: number; w: number }[]; plant: number; cabinet: number; printer: number; clock: number } {
  const gap = deskGap(width);
  const right = deskRight(width);
  // the cabinet, the plant and the printer stand in the gaps between the back row's desks
  const cabinet = Math.round(right - gap * 0.5 - 6);
  const printer = Math.round(right - gap * 1.5);
  const door = Math.max(16, width - 960);
  const cooler = width >= 640 ? door + 96 : null;
  const start = (cooler ?? door + 60) + 70;
  const end = width - 150;
  let count = Math.max(1, Math.floor((end - start + 40) / 230));
  let w = Math.min(190, (end - start - 40 * (count - 1)) / count);
  if (w < 110) {
    count = 1;
    w = Math.max(96, Math.min(190, end - start));
  }
  const windows = Array.from({ length: count }, (_, k) => ({ x: Math.round(start + k * (w + 40)), w: Math.round(w) }));
  return { door, cooler, windows, plant: Math.round(right - gap * 2.5), cabinet, printer, clock: width - 52 };
}
