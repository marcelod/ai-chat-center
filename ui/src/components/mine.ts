// The mine scene background (spec 2026-12-10-scene-signals): a cut through the mountain with three tunnels and
// a shaft; one miner for the conversation (the orange helmet) and one per working subagent. The tunnels get more
// dangerous with the context stages, the shaft lantern's oil runs down with the 5-hour usage, and the reactions
// play on top. Pure data here; MineScene.tsx draws it.

import type { ModelFamily, SceneStage, SceneView } from './scene';
import { seeded } from './scene';
import { crewSize, moodPace, resourceOf, type Resource } from './crew';

/** Height of the sky above the mountain (design units). */
export const SURFACE = 128;
/** Height of a tunnel, floor to roof. */
export const TUNNEL_H = 78;
/** Miners per tunnel. */
export const SPOTS = 4;

export type MineTool = 'drill' | 'pickaxe' | 'hammer';
export const TOOL: Record<ModelFamily, MineTool> = { opus: 'drill', sonnet: 'pickaxe', haiku: 'hammer', fable: 'drill' };

export type MinerPose = 'swing' | 'rest' | 'walk' | 'run' | 'flee';

export type Miner = {
  id: number;
  main: boolean;
  /** 0 the top tunnel, 2 the bottom one. */
  tunnel: 0 | 1 | 2;
  /** Place at the rock face, 0 nearest the face; null for a walker. */
  spot: number | null;
  pose: MinerPose;
  /** Walking speed (design units a second), 0 at the face. */
  speed: number;
  sweat: boolean;
  /** What the miner digs with: the main miner's follows the model, the agents always have a pickaxe. */
  tool: MineTool;
};

export type MineModel = {
  stage: SceneStage;
  time: 'day' | 'night';
  miners: Miner[];
  /** The main miner's tool, from the model family (a pickaxe when unknown); the agents always dig with a pickaxe. */
  tool: MineTool;
  /** A cold cache: snow on the hills, the ground and the mouth of the shaft (static, in the cached mountain). */
  snow: boolean;
  /** Swing lines behind the tools (high effort), and faster swings. */
  swingLines: boolean;
  /** Swing speed: fast with high effort, slow at rest. */
  swing: number;
  /** The shaft bell rings with a "?" over the main miner. */
  bell: boolean;
  /** Ore carts on the rails. */
  carts: number;
  /** A compaction: a cart takes the rubble to the shaft, and the piles are gone. */
  haul: boolean;
  /** Rubble piles by the miners, bigger at each stage (0 when cleared). */
  rubble: number;
  /** Stones and drops falling from the roof. */
  stones: number;
  drops: number;
  crookedProps: boolean;
  dust: boolean;
  lanterns: 'steady' | 'flicker' | 'strobe';
  /** The red warning light at each tunnel's mouth. */
  warning: boolean;
  /** The bottom tunnel floods. */
  flood: boolean;
  longTurn: boolean;
  /** The shaft lantern's oil (5-hour usage); none when that driver is off. */
  oil: Resource | null;
  /** The headframe wheel turns faster in the chaos. */
  wheel: number;
};

const CARTS = [0, 1, 2, 2, 3] as const;
const STONES = [0, 0, 5, 12, 22] as const;
const DROPS = [0, 0, 4, 8, 12] as const;
const RUBBLE = [1, 1, 2, 3, 3] as const;
const WALK_SPEED = [0, 0, 50, 110, 160] as const;

function walks(i: number, stage: SceneStage): boolean {
  if (stage === 4) return true;
  if (i === 0) return false;
  if (stage === 3) return i % 2 === 1;
  if (stage === 2) return i % 4 === 3;
  return false;
}

export function mineModel(view: SceneView, day: boolean): MineModel {
  const { stage } = view;
  const n = crewSize(view);
  const working = view.mood === 'working';
  const speed = moodPace(view.mood);
  const mainTool: MineTool = view.model ? TOOL[view.model] : 'pickaxe';
  const miners: Miner[] = [];
  for (let i = 0; i < n; i++) {
    const tool: MineTool = i === 0 ? mainTool : 'pickaxe';
    const tunnel = (i % 3) as 0 | 1 | 2;
    const sweat = stage >= 3 || (i === 0 && view.longTurn) || (view.longTurn && working);
    if (walks(i, stage)) {
      const pose: MinerPose = stage === 4 ? 'flee' : stage === 3 ? 'run' : 'walk';
      miners.push({ id: i, main: i === 0, tunnel, spot: null, pose, speed: Math.round((WALK_SPEED[stage] + seeded(i) * 30) * speed), sweat, tool });
    } else {
      miners.push({ id: i, main: i === 0, tunnel, spot: Math.floor(i / 3), pose: working ? 'swing' : 'rest', speed: 0, sweat, tool });
    }
  }
  return {
    stage,
    time: day ? 'day' : 'night',
    miners,
    tool: mainTool,
    swingLines: view.effortHigh,
    swing: (view.effortHigh ? 1.6 : 1) * speed,
    bell: view.waiting,
    carts: CARTS[stage],
    haul: view.compacting,
    rubble: view.compacting ? 0 : RUBBLE[stage],
    stones: STONES[stage],
    drops: DROPS[stage],
    crookedProps: stage >= 3,
    dust: stage >= 3,
    lanterns: stage === 4 ? 'strobe' : stage === 3 ? 'flicker' : 'steady',
    warning: stage === 4,
    flood: stage === 4,
    longTurn: view.longTurn,
    oil: resourceOf(view.usage),
    wheel: stage === 4 ? 6 : stage >= 2 ? 2.5 : 1.2,
    snow: view.cold,
  };
}

/**
 * Where the shaft and the tunnels are in a box `width` × `height` units (height at least 600): the tunnels fill
 * the rightmost 960 units (or the whole width when narrower), the shaft at their left, the rock face at the right
 * edge, and the tunnels a little above the middle of the rock below the sky.
 */
export function mineLayout(width: number, height: number): { left: number; shaft: number; face: number; floors: [number, number, number]; spots: number[] } {
  const left = Math.max(0, width - 960);
  const shaft = left + 92;
  const face = width - 46;
  // the three tunnels as a block a little above the middle of the rock (taller boxes get more rock around it)
  const gapY = Math.max(134, Math.min(170, (height - SURFACE - TUNNEL_H - 140) / 3));
  const block = gapY * 2 + TUNNEL_H;
  const roof = SURFACE + 22 + Math.max(0, (height - SURFACE - block - 104) * 0.4);
  const floors: [number, number, number] = [Math.round(roof + TUNNEL_H), Math.round(roof + TUNNEL_H + gapY), Math.round(roof + TUNNEL_H + gapY * 2)];
  const gap = Math.max(46, Math.min(160, (face - shaft - 160) / SPOTS));
  const spots = Array.from({ length: SPOTS }, (_, k) => Math.round(face - 40 - k * gap));
  return { left, shaft, face, floors, spots };
}
