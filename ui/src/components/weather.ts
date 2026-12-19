// The weather scene background (spec 2026-12-07-weather-background): the sky clouds over as the session's
// context fills up. Pure data here; WeatherScene.tsx draws it.

import { sceneStage, type SceneStage } from './scene';

export { isDaytime, seeded, STAGE_FROM } from './scene';

/** 0 clear, 1 cloudy, 2 light rain, 3 heavy rain, 4 storm. */
export type WeatherStage = SceneStage;

/** The weather for a context percentage (the shared scene stages). */
export const weatherStage = sceneStage;

/** Top and bottom colours of the sky for each stage. */
export const SKY: Record<'day' | 'night', [string, string][]> = {
  day: [
    ['#3f8fdd', '#a9d6fb'],
    ['#7fa3c2', '#d2dfe9'],
    ['#6f7f8f', '#adb8c2'],
    ['#47525f', '#78838f'],
    ['#262c35', '#4d5662'],
  ],
  night: [
    ['#0a1633', '#24396b'],
    ['#18203a', '#36425a'],
    ['#121823', '#2a3240'],
    ['#0c1017', '#1d242f'],
    ['#06080c', '#141921'],
  ],
};

/** Cloud colour for each stage (clear has none). */
export const CLOUD_COLOR: Record<'day' | 'night', string[]> = {
  day: ['#ffffff', '#f1f4f7', '#c6ccd3', '#8a939e', '#5d6570'],
  night: ['#3b4a6b', '#465169', '#3c4454', '#2e3542', '#222732'],
};

/** How many clouds and raindrops each stage shows, and how bright the sun, the moon and the stars are. */
export const CLOUDS = [0, 3, 5, 6, 8] as const;
export const DROPS = [0, 0, 45, 150, 220] as const;
/** The sun still shines in full when it is cloudy (the first cloud moves off it); it hides from the light rain. */
export const SUN = [1, 1, 0, 0, 0] as const;
export const MOON = [1, 0.6, 0, 0, 0] as const;
export const STARS = [1, 0.4, 0, 0, 0] as const;

/** Cloud places: left in % of the width, top in px, scale. The first ones show first; see cloudSpot. */
export const CLOUD_SPOTS: [number, number, number][] = [
  [62, 30, 1],
  [12, 64, 1.1],
  [80, 96, 0.9],
  [34, 14, 1.3],
  [-4, 4, 1.4],
  [50, 82, 1],
  [88, 0, 1.2],
  [22, 110, 0.85],
];

/** Where the cloudy stage moves its first cloud, clear of the sun. */
const CLOUDY_FIRST: [number, number, number] = [36, 64, 1];

/** The place of cloud `k` at a stage: in the cloudy stage the first cloud stands aside so the sun shows. */
export const cloudSpot = (k: number, stage: WeatherStage): [number, number, number] => (stage === 1 && k === 0 ? CLOUDY_FIRST : CLOUD_SPOTS[k]);

export type BalloonColor = 'green' | 'yellow' | 'red';

/** Fill colour of the balloon for a 5-hour usage stage: green below 50% (default limits), yellow to 85%, red above. */
export const balloonColor = (usageStage: SceneStage): BalloonColor => (usageStage >= 3 ? 'red' : usageStage === 2 ? 'yellow' : 'green');

export const BALLOON_FILL: Record<BalloonColor, string> = { green: '#22c55e', yellow: '#f5b400', red: '#e5383b' };

/** How much of the balloon is filled, 0 to 1: the 5-hour usage itself. */
export const balloonFill = (used: number): number => Math.max(0, Math.min(100, used)) / 100;
