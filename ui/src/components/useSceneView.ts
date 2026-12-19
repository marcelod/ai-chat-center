import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { BackgroundScene } from '@shared/background';
import type { SessionView, Usage } from '@shared/types';
import type { SceneStage, SceneView } from './scene';
import { tuningOf, useSceneSettings } from './sceneSettings';
import { buildSceneView, COMPACT_PLAY_MS, freshCompaction } from './sceneView';

// The stage preview of the scene settings dialog: every scene shows that stage until `until` (10 seconds).
export const PREVIEW_MS = 10_000;
let preview: { stage: SceneStage; until: number } | null = null;
const previewListeners = new Set<() => void>();
let previewTimer: ReturnType<typeof setTimeout> | undefined;
export function previewSceneStage(stage: SceneStage | null, now = Date.now()): void {
  preview = stage === null ? null : { stage, until: now + PREVIEW_MS };
  clearTimeout(previewTimer);
  if (preview) previewTimer = setTimeout(() => previewSceneStage(null), PREVIEW_MS);
  previewListeners.forEach((l) => l());
}
const subscribePreview = (l: () => void) => {
  previewListeners.add(l);
  return () => void previewListeners.delete(l);
};
/** The stage being previewed, or null. */
export const useScenePreview = (): SceneStage | null => useSyncExternalStore(subscribePreview, () => preview?.stage ?? null);

/** Compactions this tab already played (one clean-up each). */
const playedCompactions = new Set<string>();

/** The clean-up of a fresh compaction: true for COMPACT_PLAY_MS after this tab first sees it. */
function useCompacting(lastCompactAt: string | undefined, now: () => number): boolean {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!freshCompaction(lastCompactAt, now(), playedCompactions)) return;
    playedCompactions.add(lastCompactAt as string);
    setPlaying(true);
    const id = setTimeout(() => setPlaying(false), COMPACT_PLAY_MS);
    return () => clearTimeout(id);
  }, [lastCompactAt, now]);
  return playing;
}

/** The current time, again every minute (for the 5-hour window and a long turn). */
function useMinute(now: () => number): number {
  const [t, setT] = useState(now);
  const ref = useRef(now);
  ref.current = now;
  useEffect(() => {
    const id = setInterval(() => setT(ref.current()), 60_000);
    return () => clearInterval(id);
  }, []);
  return t;
}

const defaultNow = () => Date.now();

/** What the conversation's scene draws: its parts and reactions under the scene settings, and the dialog's preview. */
export function useSceneView(scene: BackgroundScene, session: SessionView, usage: Usage | undefined, now: () => number = defaultNow): SceneView {
  const settings = useSceneSettings();
  const minute = useMinute(now);
  const compacting = useCompacting(session.context?.lastCompactAt, now);
  const previewing = useScenePreview();
  const view = buildSceneView({ session, usage, now: minute, tuning: tuningOf(settings, scene), reactions: settings.reactions, compacting });
  return previewing === null ? view : { ...view, stage: previewing };
}
