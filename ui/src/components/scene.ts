// What every scene background shares (specs 2026-12-07-weather-background, 2026-12-07-city-background): five
// stages from the context percentage, day or night on the clock, and fixed pseudo-random numbers.

/** 0 to 4, from a calm scene to the wildest one. */
export type SceneStage = 0 | 1 | 2 | 3 | 4;

/** The first context percentage of each stage after the first; 80 and 90 match the context pie's warn and danger. */
export const STAGE_FROM = [45, 65, 80, 90] as const;

/** The stage for a context percentage; no percentage (context unknown) is the first stage. */
export function sceneStage(pct: number | undefined): SceneStage {
  if (pct === undefined || !Number.isFinite(pct)) return 0;
  let stage = 0;
  for (const from of STAGE_FROM) if (pct >= from) stage++;
  return stage as SceneStage;
}

/** Day from 6:00 to 17:59 on the computer's clock, night otherwise. */
export const isDaytime = (d: Date): boolean => d.getHours() >= 6 && d.getHours() < 18;

/** A fixed pseudo-random number in [0, 1) for a seed, so a scene looks the same on every render. */
export function seeded(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}
