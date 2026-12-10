// Scene settings (spec 2026-12-10-scene-signals): per scene, what moves it (context, agents, 5-hour usage) and the
// stage limits of context and usage, or one setting for every scene; and the reactions, shared by every scene.
// Kept per browser in localStorage, like the theme. Pure parsing here; useSceneSettings reads and saves.

import { useSyncExternalStore } from 'react';
import { BACKGROUND_SCENES, type BackgroundScene } from '@shared/background';
import { STAGE_FROM } from './scene';

export type SceneDriver = 'context' | 'agents' | 'usage';
export const SCENE_DRIVERS: readonly SceneDriver[] = ['context', 'agents', 'usage'];

/** The first value (a percentage, 1–100) of stages 1 to 4. */
export type StageLimits = [number, number, number, number];

export type SceneTuning = {
  drivers: Record<SceneDriver, boolean>;
  context: StageLimits;
  usage: StageLimits;
};

export type SceneReaction = 'compact' | 'model' | 'waiting' | 'cold' | 'queue' | 'longTurn';
export const SCENE_REACTIONS: readonly SceneReaction[] = ['compact', 'model', 'waiting', 'cold', 'queue', 'longTurn'];

export type SceneSettings = {
  /** One tuning for every scene ("use the same in every scene"). */
  same: boolean;
  shared: SceneTuning;
  perScene: Record<BackgroundScene, SceneTuning>;
  reactions: Record<SceneReaction, boolean>;
};

export const DEFAULT_CONTEXT_LIMITS: StageLimits = [...STAGE_FROM];
/** Low (the piggy bank cries) from 85% and empty at 100%, as before this setting existed. */
export const DEFAULT_USAGE_LIMITS: StageLimits = [25, 50, 85, 100];

export const defaultTuning = (): SceneTuning => ({
  drivers: { context: true, agents: true, usage: true },
  context: [...DEFAULT_CONTEXT_LIMITS],
  usage: [...DEFAULT_USAGE_LIMITS],
});

export function defaultSceneSettings(): SceneSettings {
  const perScene = {} as Record<BackgroundScene, SceneTuning>;
  for (const s of BACKGROUND_SCENES) perScene[s] = defaultTuning();
  return {
    same: true,
    shared: defaultTuning(),
    perScene,
    reactions: { compact: true, model: true, waiting: true, cold: true, queue: true, longTurn: true },
  };
}

/** Four whole numbers from 1 to 100, each above the one before. */
export function validLimits(v: unknown): v is StageLimits {
  return (
    Array.isArray(v) &&
    v.length === 4 &&
    v.every((x, i) => Number.isInteger(x) && x >= 1 && x <= 100 && (i === 0 || x > (v[i - 1] as number)))
  );
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A stored tuning, field by field: a bad or missing field takes the default; no driver at all means context. */
export function parseTuning(v: unknown): SceneTuning {
  const d = defaultTuning();
  if (!isObject(v)) return d;
  const drivers = { ...d.drivers };
  if (isObject(v.drivers)) for (const k of SCENE_DRIVERS) if (typeof v.drivers[k] === 'boolean') drivers[k] = v.drivers[k] as boolean;
  if (!SCENE_DRIVERS.some((k) => drivers[k])) drivers.context = true;
  return {
    drivers,
    context: validLimits(v.context) ? [...v.context] : d.context,
    usage: validLimits(v.usage) ? [...v.usage] : d.usage,
  };
}

/** Stored settings (any JSON value), field by field; anything unreadable takes the default. */
export function parseSceneSettings(v: unknown): SceneSettings {
  const d = defaultSceneSettings();
  if (!isObject(v)) return d;
  const perScene = { ...d.perScene };
  if (isObject(v.perScene)) for (const s of BACKGROUND_SCENES) if (s in v.perScene) perScene[s] = parseTuning(v.perScene[s]);
  const reactions = { ...d.reactions };
  if (isObject(v.reactions)) for (const k of SCENE_REACTIONS) if (typeof v.reactions[k] === 'boolean') reactions[k] = v.reactions[k] as boolean;
  return {
    same: typeof v.same === 'boolean' ? v.same : d.same,
    shared: 'shared' in v ? parseTuning(v.shared) : d.shared,
    perScene,
    reactions,
  };
}

/** The tuning a scene uses. */
export const tuningOf = (s: SceneSettings, scene: BackgroundScene): SceneTuning => (s.same ? s.shared : s.perScene[scene]);

/** The settings with one scene's tuning (or the shared one, with "same" on) replaced. */
export function withTuning(s: SceneSettings, scene: BackgroundScene, t: SceneTuning): SceneSettings {
  return s.same ? { ...s, shared: t } : { ...s, perScene: { ...s.perScene, [scene]: t } };
}

/**
 * "Use the same in every scene" on or off. Off: every scene starts from the shared tuning. On: the scene on screen
 * gives its tuning to all.
 */
export function withSame(s: SceneSettings, same: boolean, scene: BackgroundScene): SceneSettings {
  if (same === s.same) return s;
  if (same) return { ...s, same, shared: structuredCloneTuning(s.perScene[scene]) };
  const perScene = {} as Record<BackgroundScene, SceneTuning>;
  for (const k of BACKGROUND_SCENES) perScene[k] = structuredCloneTuning(s.shared);
  return { ...s, same, perScene };
}

const structuredCloneTuning = (t: SceneTuning): SceneTuning => ({ drivers: { ...t.drivers }, context: [...t.context], usage: [...t.usage] });

// Storage: per browser, like the theme. A failed save keeps the settings in memory until the page reloads.
const KEY = 'acc.sceneSettings';
let memory: string | null = null;
const listeners = new Set<() => void>();
function readRaw(): string {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
let cache: { raw: string; value: SceneSettings } | null = null;
export function readSceneSettings(): SceneSettings {
  const raw = readRaw();
  if (cache?.raw === raw) return cache.value;
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  cache = { raw, value: parseSceneSettings(parsed) };
  return cache.value;
}
export function saveSceneSettings(s: SceneSettings): void {
  const raw = JSON.stringify(s);
  try {
    localStorage.setItem(KEY, raw);
    memory = null;
  } catch {
    memory = raw;
  }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** The scene settings; re-renders when they change (in this tab). */
export function useSceneSettings(): SceneSettings {
  return useSyncExternalStore(subscribe, readSceneSettings);
}
