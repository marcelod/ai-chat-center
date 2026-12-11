import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BACKGROUND_SCENES, type BackgroundScene } from '@shared/background';
import { useT } from '../i18n';
import type { SceneStage } from './scene';
import {
  DEFAULT_CONTEXT_LIMITS,
  DEFAULT_USAGE_LIMITS,
  SCENE_DRIVERS,
  SCENE_REACTIONS,
  saveSceneSettings,
  tuningOf,
  useSceneSettings,
  validLimits,
  withSame,
  withTuning,
  type SceneDriver,
  type StageLimits,
} from './sceneSettings';
import { useBackdropClose } from './useBackdropClose';
import { useDialogKeys } from './useDialogKeys';
import { previewSceneStage, useScenePreview } from './useSceneView';

// Opening the dialog from anywhere (Settings → Scenes, the background picker): one host in App draws it.
let openOn: { scene: BackgroundScene; seq: number } | null = null;
let seq = 0;
const listeners = new Set<() => void>();
/** Opens the scene settings, on `scene` when settings are kept per scene. */
export function openSceneSettings(scene: BackgroundScene = BACKGROUND_SCENES[0]): void {
  openOn = { scene, seq: ++seq };
  listeners.forEach((l) => l());
}
export function closeSceneSettings(): void {
  openOn = null;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Where the app draws the scene settings dialog while it is open. */
export function SceneSettingsHost() {
  const open = useSyncExternalStore(subscribe, () => openOn);
  return open ? <SceneSettingsDialog key={open.seq} initialScene={open.scene} onClose={closeSceneSettings} /> : null;
}

type LimitDriver = Exclude<SceneDriver, 'agents'>;
const LIMIT_DRIVERS: LimitDriver[] = ['context', 'usage'];
const DEFAULTS: Record<LimitDriver, StageLimits> = { context: DEFAULT_CONTEXT_LIMITS, usage: DEFAULT_USAGE_LIMITS };
const STAGE_COLORS = ['#7fb3e6', '#8fcf9d', '#f2c35c', '#f08a4b', '#d9443a'];

/** A switch row (role="switch"), like the settings menu's. */
function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-1 py-1.5 text-left hover:bg-field">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span aria-hidden="true" className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-field-border'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

/** Four limit fields with the five-colour bar of the stages. A bad list is shown, not saved. */
function LimitFields({ driver, limits, onSave }: { driver: LimitDriver; limits: StageLimits; onSave: (l: StageLimits) => void }) {
  const t = useT();
  const id = useId();
  const [draft, setDraft] = useState<string[]>(() => limits.map(String));
  useEffect(() => setDraft(limits.map(String)), [limits]);
  const nums = draft.map((x) => Number(x));
  const ok = draft.every((x) => x.trim() !== '') && validLimits(nums);
  const shown = (ok ? nums : limits) as number[];
  const pts = [0, ...shown, 100];
  const set = (i: number, value: string) => {
    const next = draft.map((x, j) => (j === i ? value : x));
    setDraft(next);
    const n = next.map((x) => Number(x));
    if (next.every((x) => x.trim() !== '') && validLimits(n)) onSave(n as StageLimits);
  };
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={ok ? undefined : `${id}-bad`}>
      <legend className="mb-1 text-sm font-medium text-ink">{t('ui.sceneSettings.limitsOf', { driver: t(`ui.sceneSettings.driver.${driver}`) })}</legend>
      <div className="grid grid-cols-4 gap-2">
        {draft.map((value, i) => (
          <label key={i} className="flex flex-col gap-0.5 text-[11px] leading-tight text-muted">
            {t('ui.sceneSettings.stageFrom', { n: i + 1 })}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              value={value}
              aria-invalid={!ok || undefined}
              onChange={(e) => set(i, e.target.value)}
              className="min-h-10 w-full rounded-lg border border-field-border bg-field px-1 text-center text-sm text-ink"
            />
          </label>
        ))}
      </div>
      <div aria-hidden="true" data-testid={`limits-bar-${driver}`} className="flex h-2.5 overflow-hidden rounded-full">
        {STAGE_COLORS.map((c, i) => (
          <span key={c} style={{ width: `${Math.max(0, pts[i + 1] - pts[i])}%`, background: c }} />
        ))}
      </div>
      {!ok && (
        <p id={`${id}-bad`} role="alert" className="text-xs text-waiting-text">
          {t('ui.sceneSettings.bad')}
        </p>
      )}
    </fieldset>
  );
}

/**
 * The scene settings (spec 2026-12-10-scene-signals): the same settings in every scene or one per scene, what
 * moves the scene (at least one driver), the stage limits of context and 5-hour usage, the reactions, and a stage
 * preview. A modal dialog: Escape or the close button closes it, Tab stays inside. Changes apply at once.
 */
export function SceneSettingsDialog({ initialScene, onClose }: { initialScene: BackgroundScene; onClose: () => void }) {
  const t = useT();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const settings = useSceneSettings();
  const [scene, setScene] = useState<BackgroundScene>(initialScene);
  const previewing = useScenePreview();
  const tuning = tuningOf(settings, scene);
  const onCount = SCENE_DRIVERS.filter((d) => tuning.drivers[d]).length;

  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);
  useDialogKeys(panel, onClose);
  const backdropDown = useBackdropClose(onClose);

  const save = (next: typeof tuning) => saveSceneSettings(withTuning(settings, scene, next));
  const setDriver = (d: SceneDriver, on: boolean) => {
    if (!on && onCount === 1) return;
    save({ ...tuning, drivers: { ...tuning.drivers, [d]: on } });
  };

  return (
    <div
      className={`fixed inset-0 z-30 flex items-center justify-center p-4 transition-colors ${previewing === null ? 'bg-black/40' : 'bg-black/5'}`}
      onMouseDown={backdropDown}
    >
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-full w-full max-w-md flex-col rounded-xl border border-line bg-surface text-ink shadow-lg">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
          <h3 id={titleId} className="text-base font-semibold">
            {t('ui.sceneSettings.title')}
          </h3>
          <button type="button" aria-label={t('ui.sceneSettings.close')} onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-muted hover:bg-field">
            <span aria-hidden="true" className="text-xl leading-none">
              ×
            </span>
          </button>
        </div>
        <div className="flex flex-col gap-5 overflow-y-auto px-4 py-3">
          <Switch label={t('ui.sceneSettings.same')} hint={t('ui.sceneSettings.sameHint')} on={settings.same} onChange={(on) => saveSceneSettings(withSame(settings, on, scene))} />

          {!settings.same && (
            <div role="group" aria-label={t('ui.sceneSettings.tabs')} className="flex flex-wrap gap-1.5">
              {BACKGROUND_SCENES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === scene}
                  onClick={() => setScene(s)}
                  className="min-h-9 rounded-full border border-field-border px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-contrast"
                >
                  {t(`ui.background.scene.${s}`)}
                </button>
              ))}
            </div>
          )}

          <section className="flex flex-col gap-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{t('ui.sceneSettings.drivers')}</h4>
            {SCENE_DRIVERS.map((d) => (
              <label key={d} className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-[10px] border border-line px-3 py-2">
                <input
                  type="checkbox"
                  checked={tuning.drivers[d]}
                  disabled={tuning.drivers[d] && onCount === 1}
                  onChange={(e) => setDriver(d, e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block text-sm">{t(`ui.sceneSettings.driver.${d}`)}</span>
                  <span className="block text-xs text-muted">{t(`ui.sceneSettings.driverHint.${d}`)}</span>
                </span>
              </label>
            ))}
            <p className="text-xs text-muted">{t('ui.sceneSettings.driversHint')}</p>
          </section>

          {LIMIT_DRIVERS.some((d) => tuning.drivers[d]) && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{t('ui.sceneSettings.limits')}</h4>
                <button type="button" onClick={() => save({ ...tuning, context: [...DEFAULTS.context], usage: [...DEFAULTS.usage] })} className="min-h-9 px-1 text-sm text-accent">
                  {t('ui.sceneSettings.reset')}
                </button>
              </div>
              {LIMIT_DRIVERS.filter((d) => tuning.drivers[d]).map((d) => (
                <LimitFields key={`${scene}-${d}`} driver={d} limits={tuning[d]} onSave={(l) => save({ ...tuning, [d]: l })} />
              ))}
              <p className="text-xs text-muted">{t('ui.sceneSettings.pieNote')}</p>
            </section>
          )}

          <section className="flex flex-col">
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{t('ui.sceneSettings.reactions')}</h4>
            {SCENE_REACTIONS.map((r) => (
              <Switch
                key={r}
                label={t(`ui.sceneSettings.reaction.${r}`)}
                hint={t(`ui.sceneSettings.reactionHint.${r}`)}
                on={settings.reactions[r]}
                onChange={(on) => saveSceneSettings({ ...settings, reactions: { ...settings.reactions, [r]: on } })}
              />
            ))}
          </section>

          <section className="flex flex-col gap-1.5 pb-1">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{t('ui.sceneSettings.preview')}</h4>
            <div className="flex gap-1.5">
              {([0, 1, 2, 3, 4] as SceneStage[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-label={t('ui.sceneSettings.previewStage', { n: s })}
                  aria-pressed={previewing === s}
                  onClick={() => previewSceneStage(previewing === s ? null : s)}
                  className="min-h-11 flex-1 rounded-lg border border-field-border text-sm aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-contrast"
                >
                  {s}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{t('ui.sceneSettings.previewHint')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
