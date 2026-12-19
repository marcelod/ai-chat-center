// Builds what a scene draws (spec 2026-12-10-scene-signals) from the session, the account's 5-hour usage, the
// clock and the scene settings. Pure here; useSceneView adds the clock and the compaction timer.

import type { SessionView, Usage } from '@shared/types';
import { sessionState } from '../overview';
import { contextPct } from './ContextMeter';
import { fiveHourUsed } from './desk';
import { stageOf, usageLevel, type ModelFamily, type SceneView } from './scene';
import type { SceneSettings, SceneTuning } from './sceneSettings';

/** A turn running longer than this is a long turn (the office and the mine show it). */
export const LONG_TURN_MS = 10 * 60_000;
/** A compaction newer than this plays the clean-up when the tab sees it... */
export const COMPACT_FRESH_MS = 90_000;
/** ...for this long. */
export const COMPACT_PLAY_MS = 8_000;
/** Most extra workers a scene draws. */
export const MAX_AGENTS = 11;

const FAMILIES: readonly ModelFamily[] = ['opus', 'sonnet', 'haiku', 'fable'];

/** The family of a short model name or a model id ("Opus 5.5", "claude-fable-5" → fable); others are undefined. */
export function modelFamily(model: string | undefined): ModelFamily | undefined {
  const m = model?.toLowerCase() ?? '';
  return FAMILIES.find((f) => m.includes(f));
}

const HIGH_EFFORT = new Set(['high', 'xhigh', 'max']);

export type SceneInput = {
  session: SessionView;
  usage?: Usage;
  now: number;
  tuning: SceneTuning;
  reactions: SceneSettings['reactions'];
  /** The clean-up is playing (see useSceneView). */
  compacting: boolean;
};

export function buildSceneView({ session: s, usage, now, tuning, reactions, compacting }: SceneInput): SceneView {
  const five = tuning.drivers.usage ? fiveHourUsed(usage, now) : null;
  const usageStage = five ? stageOf(five.used, tuning.usage) : 0;
  const mood = sessionState(s);
  const busyFor = s.state === 'busy' && s.busySince ? now - Date.parse(s.busySince) : 0;
  return {
    stage: tuning.drivers.context ? stageOf(contextPct(s.context), tuning.context) : 0,
    agents: tuning.drivers.agents ? Math.min(MAX_AGENTS, Math.max(0, s.agentsWorking ?? 0)) : 0,
    usage: five ? { stage: usageStage, used: five.used, level: usageLevel(usageStage), resetsAt: five.resetsAt } : null,
    mood,
    compacting: reactions.compact && compacting,
    model: reactions.model ? modelFamily(s.model) : undefined,
    effortHigh: reactions.model && HIGH_EFFORT.has(s.effort ?? ''),
    waiting: reactions.waiting && (mood === 'waiting' || Boolean(s.pendingQuestion)),
    cold: reactions.cold && Boolean(s.coldCache),
    queued: reactions.queue ? s.pendingAppMessageIds.length : 0,
    longTurn: reactions.longTurn && busyFor > LONG_TURN_MS,
  };
}

/**
 * Whether a compaction should play the clean-up now: newer than COMPACT_FRESH_MS when first seen. `seen` keeps the
 * compactions this tab already played, so switching conversations or a new render does not play one again.
 */
export function freshCompaction(lastCompactAt: string | undefined, now: number, seen: Set<string>): boolean {
  if (!lastCompactAt || seen.has(lastCompactAt)) return false;
  const at = Date.parse(lastCompactAt);
  return Number.isFinite(at) && now - at >= 0 && now - at < COMPACT_FRESH_MS;
}
