// What the scenes with people (the office and the mine, spec 2026-12-10-scene-signals) share: how many people
// are drawn, the 5-hour usage resource, and where a walker is along its path. Pure, no DOM.

import type { SceneStage, SceneView } from './scene';
import { seeded } from './scene';

/** The conversation is one person; each working subagent one more, up to this many. */
export const MAX_CREW = 12;

/** People drawn for a view: the conversation plus one per working subagent, at most MAX_CREW. */
export function crewSize(view: Pick<SceneView, 'agents'>): number {
  const agents = Number.isFinite(view.agents) ? Math.max(0, Math.floor(view.agents)) : 0;
  return Math.min(MAX_CREW, 1 + agents);
}

/** The 5-hour usage resource (the office's coffee pot, the mine's lantern oil). */
export type Resource = {
  stage: SceneStage;
  /** How full it is, 1 to 0. */
  level: number;
  /** Stage 3: nearly gone. */
  low: boolean;
  /** Stage 4: empty, with the time the 5-hour window starts again. */
  empty: boolean;
  resetsAt?: string;
};

/** The resource drawn for the view's usage part; none when the usage driver is off or nothing is recorded. */
export function resourceOf(usage: SceneView['usage']): Resource | null {
  if (!usage) return null;
  const empty = usage.stage === 4 || usage.level <= 0;
  return {
    stage: usage.stage,
    level: empty ? 0 : Math.max(0, Math.min(1, usage.level)),
    low: usage.stage === 3,
    empty,
    resetsAt: empty ? usage.resetsAt : undefined,
  };
}

/** Animation speed for what Claude is doing: people work at full speed, and slow down at rest. */
export const moodPace = (mood: SceneView['mood']): number => (mood === 'working' ? 1 : 0.55);

/**
 * Where a walker going back and forth between x0 and x1 is at time t (seconds), and which way it faces.
 * Each walker starts at its own seeded point so they do not move in step.
 */
export function pace(id: number, t: number, x0: number, x1: number, speed: number): { x: number; face: 1 | -1 } {
  const span = Math.max(1, x1 - x0);
  const d = (((t * speed + seeded(id + 41) * span * 2) % (span * 2)) + span * 2) % (span * 2);
  return d < span ? { x: x0 + d, face: 1 } : { x: x1 - (d - span), face: -1 };
}

/** A runner heading one way only (towards the shaft), coming back in from the far end. */
export function flee(id: number, t: number, from: number, to: number, speed: number): number {
  const span = Math.max(1, Math.abs(to - from));
  const d = (((t * speed + seeded(id + 61) * span) % span) + span) % span;
  return from + Math.sign(to - from) * d;
}
