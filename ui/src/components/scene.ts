// What every scene background shares (specs 2026-12-07-weather-background, 2026-12-07-city-background,
// 2026-12-10-scene-signals): five stages, the view a scene draws (its parts and reactions), day or night on the
// clock, and fixed pseudo-random numbers.

import type { OverviewState } from '../overview';

/** 0 to 4, from a calm scene to the wildest one. */
export type SceneStage = 0 | 1 | 2 | 3 | 4;

/** The default first context percentage of each stage after the first; 80 and 90 match the context pie's warn and danger. */
export const STAGE_FROM = [45, 65, 80, 90] as const;

/** The stage of a value (a percentage) against four limits; no value (unknown) is the first stage. */
export function stageOf(value: number | undefined, limits: readonly number[] = STAGE_FROM): SceneStage {
  if (value === undefined || !Number.isFinite(value)) return 0;
  let stage = 0;
  for (const from of limits) if (value >= from) stage++;
  return Math.min(4, stage) as SceneStage;
}

/** The stage for a context percentage at the default limits. */
export const sceneStage = (pct: number | undefined): SceneStage => stageOf(pct);

export type ModelFamily = 'opus' | 'sonnet' | 'haiku' | 'fable';

/** The families a scene without its own Fable drawing knows: Fable is drawn as Opus. */
export type DrawnFamily = Exclude<ModelFamily, 'fable'>;
export const drawnFamily = (model: ModelFamily | undefined): DrawnFamily | undefined => (model === 'fable' ? 'opus' : model);

/** The 5-hour usage drawn as a resource that empties (the piggy bank, the coffee pot). */
export type UsagePart = {
  stage: SceneStage;
  /** The 5-hour usage itself, 0 to 100 (the weather balloon fills up to it). */
  used: number;
  /** How full the resource is, from 1 to 0 (see usageLevel). */
  level: number;
  /** When the 5-hour window starts again (shown when it is empty). */
  resetsAt: string;
};

/**
 * What a scene draws (spec 2026-12-10-scene-signals), already filtered by the scene settings: each driver moves
 * its own part (context the stages, agents the extra workers, the 5-hour usage a resource), and the reactions
 * play on top. A part whose driver is off, or a reaction switched off, arrives calm (0, false, null).
 */
export type SceneView = {
  /** Context part. */
  stage: SceneStage;
  /** Working subagents, drawn as extra workers. */
  agents: number;
  /** The 5-hour usage resource; null when its driver is off or no usage is recorded. */
  usage: UsagePart | null;
  /** What Claude is doing. */
  mood: OverviewState;
  /** A compaction just ran: the scene cleans up for a few seconds. */
  compacting: boolean;
  /** Family of the last reply's model: each scene draws it its own way (the balloon, the computer, the fish…). */
  model?: ModelFamily;
  /** Effort high, xhigh or max: the main character concentrates. */
  effortHigh: boolean;
  /** A question, a permission or "needs input" waiting for the author. */
  waiting: boolean;
  /** The prompt cache has gone cold: the scene dims and shows its own cold (snow, frost, a fogged window). */
  cold: boolean;
  /** Messages from the app in the queue. */
  queued: number;
  /** The running turn started over 10 minutes ago (the office and the mine show it). */
  longTurn: boolean;
};

export const CALM_VIEW: SceneView = {
  stage: 0,
  agents: 0,
  usage: null,
  mood: 'stopped',
  compacting: false,
  effortHigh: false,
  waiting: false,
  cold: false,
  queued: 0,
  longTurn: false,
};

/** A calm view with some fields set (tests, previews). */
export const sceneView = (over: Partial<SceneView> = {}): SceneView => ({ ...CALM_VIEW, ...over });

const LEVELS = [1, 0.75, 0.5, 0.15, 0] as const;
/** How full the 5-hour resource is at a usage stage: full, three quarters, half, low, empty. */
export const usageLevel = (stage: SceneStage): number => LEVELS[stage];

/** A usage at the middle of each stage at the default limits (tests and previews): 10, 35, 65, 90 and 100%. */
export const USED_AT_STAGE = [10, 35, 65, 90, 100] as const;

/** Day from 6:00 to 17:59 on the computer's clock, night otherwise. */
export const isDaytime = (d: Date): boolean => d.getHours() >= 6 && d.getHours() < 18;

/** A fixed pseudo-random number in [0, 1) for a seed, so a scene looks the same on every render. */
export function seeded(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}
