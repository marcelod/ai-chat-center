// The aquarium scene background (spec 2026-12-08-aquarium-background): the water clouds over and the algae grow
// as the session's context fills up, the fish show what Claude is doing, and a jar of fish food empties with the
// account's 5-hour usage. Pure data here; AquariumScene.tsx draws it.

import type { Usage } from '@shared/types';
import type { OverviewState } from '../overview';
import { fiveHourUsed } from './desk';
import { seeded, type SceneStage } from './scene';

/** Water from top to bottom, for each stage, by day and by night (only the tank's light). */
export const WATER: Record<'day' | 'night', [string, string][]> = {
  day: [['#5ec8f2', '#1f8fc9'], ['#5cbfd8', '#2389a8'], ['#5fae9c', '#2b7a6a'], ['#7a9a6a', '#4a6a44'], ['#6b7a4a', '#3a4428']],
  night: [['#123c5e', '#071d33'], ['#13405a', '#082033'], ['#173f3a', '#0a221f'], ['#26352a', '#111a14'], ['#232617', '#0e100a']],
};
/** How murky the water is over everything, for each stage. */
export const MURK = [0, 0.05, 0.12, 0.25, 0.42] as const;

const FISH_COLORS: [string, string][] = [['#ff8c42', '#ffd166'], ['#ef476f', '#ffd1dc'], ['#4cc9f0', '#caf0f8'], ['#ffd166', '#fff3c4'], ['#9d4edd', '#e0c3fc'], ['#06d6a0', '#c7f9e8'], ['#f72585', '#ffc8dd']];
const FISH = [3, 4, 5, 6, 7] as const;
const ALGAE = [0, 6, 12, 18, 24] as const;
const ALGAE_H = [0, 30, 60, 110, 170] as const;

export type Fish = {
  color: string;
  light: string;
  width: number;
  /** Height in the water, percent from the top. */
  top: number;
  /** One crossing there and back, in seconds; spread along the way by a negative delay. */
  duration: number;
  delay: number;
};

export type Algae = { left: number; height: number; delay: number };

export type AquariumModel = {
  stage: SceneStage;
  time: 'day' | 'night';
  /** What Claude is doing: the fish swim fast (working), come to the glass (waiting) or swim slowly (stopped). */
  mood: OverviewState;
  fish: Fish[];
  algae: Algae[];
  /** Bubbles from the filter and the ornament. */
  bubbles: number;
  rays: boolean;
  dirtySand: boolean;
  snail: boolean;
  /** From 80% a diver comes in to clean; at 90% he swims away fast. */
  diver: 'cleaning' | 'fleeing' | null;
  /** At 90%: the kraken, the Loch Ness monster and the glass cracking. */
  swamp: boolean;
};

export function aquariumModel(stage: SceneStage, day: boolean, mood: OverviewState): AquariumModel {
  const working = mood === 'working';
  const fish: Fish[] = Array.from({ length: FISH[stage] }, (_, k) => {
    const [color, light] = FISH_COLORS[k % FISH_COLORS.length];
    const duration = working ? 10 + seeded(k + 120) * 4 : 26 + seeded(k + 120) * 12;
    return { color, light, width: 26 + Math.round(seeded(k + 100) * 12), top: 34 + Math.round(seeded(k + 140) * 40), duration, delay: seeded(k + 160) * duration };
  });
  const algae: Algae[] = Array.from({ length: ALGAE[stage] }, (_, k) => ({
    left: Math.round(seeded(k + 30) * 96),
    height: Math.round(20 + seeded(k + 50) * ALGAE_H[stage]),
    delay: seeded(k) * 3,
  }));
  return {
    stage,
    time: day ? 'day' : 'night',
    mood,
    fish,
    algae,
    bubbles: working ? 14 : mood === 'stopped' ? 4 : 7,
    rays: day && stage <= 2,
    dirtySand: stage >= 3,
    snail: stage >= 2,
    diver: stage === 4 ? 'fleeing' : stage === 3 ? 'cleaning' : null,
    swamp: stage === 4,
  };
}

/** The jar of fish food: how full (0–100) and, when empty, when the 5-hour window starts again. */
export type Food = { left: number; empty: boolean; resetsAt: string };

export function foodModel(usage: Usage | undefined, now: number): Food | null {
  const five = fiveHourUsed(usage, now);
  if (!five) return null;
  return { left: 100 - five.used, empty: five.used >= 100, resetsAt: five.resetsAt };
}
