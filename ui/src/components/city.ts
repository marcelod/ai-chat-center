// The city scene background (spec 2026-12-07-city-background): a village that grows into a packed metropolis,
// then an alien invasion, as the session's context fills up. Pure data here; CityScene.tsx draws it.
//
// The skyline is built from blocks 300 px wide laid side by side (odd blocks mirrored), so it fills any width;
// the one-off pieces (crane, LED screen, UFO, monster) sit in one block towards the right, where only the user's
// short messages are, not Claude's wide replies on the left. Vehicles and people cross the whole width.

import { seeded, type SceneStage } from './scene';

export const BLOCK = 300;
/** Height of the road and the sidewalk on top of it; buildings stand on the sidewalk. */
export const ROAD = 44;
export const GROUND = 50;

type Time = 'day' | 'night';

/** How far a vehicle or a person travels across `blocks` blocks (px), from off the left edge to off the right. */
export const travelWidth = (blocks: number) => blocks * BLOCK + 80;

export const SKY: Record<Time, [string, string][]> = {
  day: [
    ['#8ec9f5', '#e3f3ff'],
    ['#7fbbe8', '#dceefa'],
    ['#79a9cf', '#d6e2ea'],
    ['#9aa3a8', '#ddd0b8'],
    ['#5b3f8c', '#e08ac0'],
  ],
  night: [
    ['#0a1633', '#24396b'],
    ['#0d1a3a', '#2a3b66'],
    ['#121a33', '#33395e'],
    ['#1a1530', '#4a3550'],
    ['#1a0b33', '#3d1a5e'],
  ],
};

/** Buildings of a block: left, width, height (px), first stage. */
const BUILDINGS: [number, number, number, SceneStage][] = [
  [92, 36, 72, 0],
  [62, 34, 98, 1],
  [204, 40, 84, 1],
  [126, 28, 62, 1],
  [0, 30, 132, 2],
  [166, 32, 150, 2],
  [262, 34, 122, 2],
  [40, 26, 176, 3],
  [104, 32, 192, 3],
  [236, 28, 172, 3],
  [138, 24, 214, 4],
  [282, 18, 160, 4],
];
/** Houses of a block: left, width, wall height, wall colour, roof colour. */
const HOUSES: [number, number, number, string, string][] = [
  [18, 40, 28, '#e9c46a', '#b5523b'],
  [152, 44, 30, '#f4a6a6', '#7a4a3a'],
  [232, 38, 26, '#a8d5ba', '#5b4b8a'],
];
const TREES = [64, 196, 276];
const LAMPS = [20, 110, 200, 280];

/** Vehicles per lane, people on the sidewalk. */
export const PER_LANE = [1, 2, 3, 4, 5] as const;
export const PEOPLE = [0, 0, 0, 5, 9] as const;

const PALETTE = ['#e63946', '#3a86ff', '#ffbe0b', '#2a9d8f', '#f1faee', '#8338ec', '#fb5607', '#06d6a0', '#ef476f', '#118ab2', '#ff006e'];
const SHIRTS = ['#e63946', '#3a86ff', '#ffbe0b', '#06d6a0', '#8338ec', '#fb5607'];
const SKINS = ['#f1c27d', '#8d5524', '#e0ac69', '#c68642'];
const WALL_DAY = ['#c9d3dd', '#b7c2cd', '#d8dee6', '#a9b6c3', '#cfc6bb'];
const WALL_NIGHT = ['#262c3a', '#2d3446', '#222836', '#303850', '#2a2a3a'];

export type DarkWindow = { left: number; top: number; flick?: { duration: number; delay: number } };
export type Building = { left: number; width: number; height: number; wall: string; window: string; dark: DarkWindow[] };
export type House = { left: number; width: number; height: number; wall: string; roof: string; window: string; flick: boolean };
export type Vehicle = { kind: 'car' | 'bus' | 'moto'; forward: boolean; color: string; rider?: string; duration: number; delay: number; lights: boolean };
export type Person = { bottom: number; duration: number; delay: number; reverse: boolean; skin: string; shirt: string };

export type CityModel = {
  stage: SceneStage;
  time: Time;
  /** Blocks laid side by side. */
  blocks: number;
  /** The block that holds the one-off pieces, and whether it is mirrored like its buildings. */
  special: { block: number; mirror: boolean };
  sky: [string, string];
  stars: { left: number; top: number; size: number; opacity: number }[];
  sun: boolean;
  moon: boolean;
  buildings: Building[];
  houses: House[];
  trees: { left: number; leaf: string }[];
  lamps: number[];
  vehicles: Vehicle[];
  people: Person[];
  crane: boolean;
  smog: boolean;
  heli: boolean;
  plane: boolean;
  invasion: boolean;
  road: string;
  sidewalk: string;
};

/**
 * The block for the one-off pieces: the last one wholly on screen (the second from the end, as the last may be
 * cut by the edge) from three blocks up; on a narrow screen the first.
 */
export function specialBlock(blocks: number): { block: number; mirror: boolean } {
  const block = blocks >= 3 ? blocks - 2 : 0;
  return { block, mirror: block % 2 === 1 };
}

/** Dark windows of a building at night: about half, and one in ten goes on and off over time. */
function darkWindows(seed: number, width: number, height: number): DarkWindow[] {
  const out: DarkWindow[] = [];
  const cols = Math.floor((width - 4) / 10);
  const rows = Math.floor((height - 10) / 12);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const v = seeded(seed + r * 7 + q * 13);
      if (v < 0.45) out.push({ left: 10 * q + 4, top: 12 * r + 5 });
      else if (v > 0.9) out.push({ left: 10 * q + 4, top: 12 * r + 5, flick: { duration: 9 + seeded(v * 99) * 14, delay: seeded(v * 77) * 20 } });
    }
  return out;
}

/** Everything the city shows for a stage, at day or night, over `blocks` blocks of 300 px. */
export function cityModel(stage: SceneStage, day: boolean, blocks: number): CityModel {
  const time: Time = day ? 'day' : 'night';
  const n = Math.max(1, Math.min(8, Math.round(blocks)));
  const windowColor = day ? '#e9f3fb' : '#ffd76a';

  const buildings: Building[] = [];
  const houses: House[] = [];
  const trees: { left: number; leaf: string }[] = [];
  const lamps: number[] = [];
  for (let b = 0; b < n; b++) {
    const mirror = b % 2 === 1;
    const at = (x: number, w: number) => b * BLOCK + (mirror ? BLOCK - x - w : x);
    BUILDINGS.filter(([, , , from]) => from <= stage)
      .sort((p, q) => q[2] - p[2]) // taller ones behind
      .forEach(([x, w, h], k) => {
        const walls = day ? WALL_DAY : WALL_NIGHT;
        const wall = walls[(k + x + b) % walls.length];
        buildings.push({ left: at(x, w), width: w, height: h, wall, window: windowColor, dark: day ? [] : darkWindows(b * 1000 + x * 31 + h, w, h) });
      });
    HOUSES.slice(0, stage >= 3 ? 1 : 3).forEach(([x, w, h, wall, roof], k) => {
      const lit = day || (k + b) % 3 !== 1;
      houses.push({
        left: at(x, w),
        width: w,
        height: h,
        wall: day ? wall : '#3b3f52',
        roof: day ? roof : '#3a2f3f',
        window: day ? '#8fc3e8' : lit ? '#ffd76a' : '#262a38',
        flick: !day && (k + b) % 3 === 2,
      });
    });
    if (stage <= 2) TREES.slice(0, 3 - stage).forEach((x) => trees.push({ left: at(x, 22), leaf: day ? '#4caf50' : '#1f4d2a' }));
    if (!day) (stage === 0 ? LAMPS.slice(0, 1) : LAMPS).forEach((x) => lamps.push(at(x, 3)));
  }

  const jam = stage >= 3;
  // Vehicles and people cross the whole width (plus 80 px off each side) at the same speed whatever the width.
  const span = travelWidth(n) / 400;
  const vehicles: Vehicle[] = [];
  for (const forward of [true, false]) {
    const count = stage === 0 && !forward ? 0 : PER_LANE[stage] * n;
    const duration = (jam ? 16 : forward ? 8 : 9) * span;
    for (let j = 0; j < count; j++) {
      const k = (forward ? 0 : 50) + j;
      const bus = stage >= 1 && forward && j % 12 === 1;
      const moto = !bus && ((stage >= 2 && !forward && j % 6 === 2) || (stage >= 3 && j % 6 === (forward ? 3 : 0)));
      vehicles.push({
        kind: bus ? 'bus' : moto ? 'moto' : 'car',
        forward,
        color: bus ? '#f4b400' : PALETTE[(k * 5 + stage) % PALETTE.length],
        rider: moto ? SHIRTS[k % SHIRTS.length] : undefined,
        duration,
        delay: (j / count) * duration,
        lights: !day,
      });
    }
  }

  const people: Person[] = Array.from({ length: PEOPLE[stage] * n }, (_, k) => {
    const run = stage === 4;
    const duration = (run ? 3 + seeded(k + 300) * 2 : 9 + seeded(k + 300) * 5) * span;
    return {
      bottom: ROAD + (k % 3),
      duration,
      delay: seeded(k + 400) * duration,
      reverse: run ? k % 4 === 3 : k % 2 === 1,
      skin: SKINS[k % SKINS.length],
      shirt: SHIRTS[k % SHIRTS.length],
    };
  });

  const stars =
    day || stage > 1
      ? []
      : Array.from({ length: (stage === 0 ? 22 : 10) * n }, (_, k) => ({
          left: seeded(k + 50) * 100,
          top: seeded(k + 70) * 60,
          size: seeded(k + 90) > 0.7 ? 2 : 1.4,
          opacity: 0.5 + seeded(k + 9) * 0.5,
        }));

  return {
    stage,
    time,
    blocks: n,
    special: specialBlock(n),
    sky: SKY[time][stage],
    stars,
    sun: day && stage <= 2,
    moon: !day && stage <= 2,
    buildings,
    houses,
    trees,
    lamps,
    vehicles,
    people,
    crane: stage === 2,
    smog: stage === 3,
    heli: stage >= 3,
    plane: stage === 4,
    invasion: stage === 4,
    road: day ? '#4a4f5a' : '#1d2129',
    sidewalk: day ? '#c9ccd2' : '#3a3f4c',
  };
}
