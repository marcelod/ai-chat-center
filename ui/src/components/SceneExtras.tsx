// Pieces the scene backgrounds share (spec 2026-12-10-scene-signals): workers crossing for the agents, the
// clean-up that crosses once after a compaction, the tag of an empty 5-hour resource, falling snow, and the
// overlays every scene draws the same way (a cold cache dims it, app messages in the queue). Each scene places them
// and draws its own cold on top of the dimming; see index.css (scx-*).

import type { CSSProperties, ReactNode } from 'react';
import { useLang, useT } from '../i18n';
import type { ModelFamily, SceneView } from './scene';
import { seeded } from './scene';

export const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });

/** How big the main character is drawn for each model family (Fable as Opus, unknown as Sonnet). */
export function modelScale(model: ModelFamily | undefined): number {
  return model === 'opus' || model === 'fable' ? 1.35 : model === 'haiku' ? 0.72 : 1;
}

export type CrosserKind = 'bird' | 'drone' | 'fish';

function Crosser({ kind }: { kind: CrosserKind }) {
  if (kind === 'bird')
    return (
      <svg width="26" height="12" viewBox="0 0 26 12">
        <path className="scx-ring" d="M1 4 Q7 -1 13 6 Q19 -1 25 4" stroke="#2b2f38" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  if (kind === 'drone')
    return (
      <svg width="34" height="22" viewBox="0 0 34 22">
        <rect x="2" y="3" width="10" height="2" rx="1" fill="#4b5563" />
        <rect x="22" y="3" width="10" height="2" rx="1" fill="#4b5563" />
        <rect x="11" y="6" width="12" height="7" rx="3" fill="#374151" />
        <rect x="13" y="13" width="8" height="7" rx="1" fill="#d6a35c" stroke="#8a6232" />
        <circle cx="17" cy="9" r="1.4" className="scx-blink" fill="#22c55e" />
      </svg>
    );
  return (
    <svg width="22" height="12" viewBox="0 0 22 12">
      <ellipse cx="10" cy="6" rx="8" ry="5" fill="#ff8c42" />
      <path d="M17 6 L22 1 L22 11 Z" fill="#ffb26b" />
      <circle cx="6" cy="5" r="1.2" fill="#2b2f38" />
    </svg>
  );
}

/**
 * One worker per working subagent, crossing the scene from left to right, spread along the way by a negative
 * delay. `top` and `spread`: where they fly or swim, in % of the scene's height.
 */
export function Crossers({ count, kind, top, spread }: { count: number; kind: CrosserKind; top: number; spread: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, k) => {
        const duration = 18 + seeded(k + 700) * 14;
        return (
          <span
            key={k}
            data-testid="scene-agent"
            className="scx-cross"
            style={{ top: `${(top + seeded(k + 710) * spread).toFixed(1)}%`, animationDuration: `${duration.toFixed(1)}s`, animationDelay: `-${(seeded(k + 720) * duration).toFixed(1)}s` }}
          >
            <Crosser kind={kind} />
          </span>
        );
      })}
    </>
  );
}

export type SweepKind = 'broom' | 'truck' | 'diver';

/** The clean-up after a compaction: crosses the scene once at `bottom` px (with reduced motion it just stands). */
export function Sweep({ kind, bottom }: { kind: SweepKind; bottom: number }) {
  return (
    <span data-testid="scene-sweep" data-kind={kind} className="scx-sweep" style={{ bottom }}>
      {kind === 'broom' ? (
        <svg width="90" height="60" viewBox="0 0 90 60">
          <path d="M4 22 h20 M0 32 h26 M6 42 h18" stroke="rgb(255 255 255 / 0.8)" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="52" y="0" width="5" height="44" rx="2" fill="#8b5a2b" transform="rotate(28 54 22)" />
          <path d="M30 44 L58 38 L66 58 L34 60 Z" fill="#e9c46a" stroke="#b08a2e" />
        </svg>
      ) : kind === 'truck' ? (
        <svg width="110" height="46" viewBox="0 0 110 46">
          <path d="M0 30 h14 M4 38 h12" stroke="rgb(255 255 255 / 0.8)" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="20" y="10" width="60" height="24" rx="4" fill="#f59e0b" />
          <rect x="80" y="16" width="24" height="18" rx="3" fill="#fbbf24" />
          <rect x="86" y="19" width="12" height="7" rx="1" fill="#bfdbfe" />
          <circle cx="36" cy="38" r="6" fill="#1f2937" />
          <circle cx="92" cy="38" r="6" fill="#1f2937" />
          <circle cx="22" cy="40" r="6" fill="#9ca3af" className="scx-ring" />
        </svg>
      ) : (
        <svg width="96" height="48" viewBox="0 0 96 48">
          <rect x="40" y="16" width="34" height="14" rx="7" fill="#111827" />
          <circle cx="78" cy="21" r="8" fill="#fcd34d" stroke="#111827" strokeWidth="2" />
          <rect x="46" y="8" width="16" height="9" rx="3" fill="#6b7280" />
          <path d="M40 24 L14 40" stroke="#4b5563" strokeWidth="4" strokeLinecap="round" />
          <rect x="2" y="38" width="18" height="6" rx="2" fill="#9ca3af" />
          <path d="M28 18 h-8 M30 10 h-6" stroke="rgb(255 255 255 / 0.7)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}

/** The tag next to an empty 5-hour resource: when the window starts again. */
export function ResetTag({ label, resetsAt, day, style }: { label: 'piggyBroken' | 'foodEmpty' | 'atLimit' | 'towerEmpty'; resetsAt: string; day: boolean; style: CSSProperties }) {
  const t = useT();
  const lang = useLang();
  return (
    <span
      data-testid="scene-reset-tag"
      style={abs({ padding: '3px 7px', borderRadius: 6, background: day ? '#fff' : '#2b2f38', color: day ? '#b42318' : '#f87171', font: '600 11px Inter, system-ui, sans-serif', boxShadow: '0 1px 3px rgb(0 0 0 / 0.25)', whiteSpace: 'nowrap', ...style })}
    >
      {t(`ui.background.${label}`, { time: new Date(resetsAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) })}
    </span>
  );
}

/** A "?" speech bubble (waiting for the author). */
export function AskBubble({ style }: { style: CSSProperties }) {
  return (
    <span data-testid="scene-ask" className="scx-bob" style={abs({ width: 26, height: 26, borderRadius: '50%', background: '#fff', border: '2px solid #3b5bdb', color: '#3b5bdb', font: '700 16px/22px Inter, system-ui, sans-serif', textAlign: 'center', boxShadow: '0 1px 3px rgb(0 0 0 / 0.25)', ...style })}>
      ?
    </span>
  );
}

/**
 * Falling snow over the whole scene (the cold cache of the weather and the city): two tiled layers moved by the
 * compositor, still with reduced motion.
 */
export function Snowfall() {
  return (
    <span data-testid="scene-snow" className="scx-snow" aria-hidden>
      <span className="scx-snow-layer scx-snow-far" />
      <span className="scx-snow-layer scx-snow-near" />
    </span>
  );
}

/**
 * What every scene draws the same way, on top of it: a cold prompt cache dims the scene, with the scene's own `cold`
 * drawn over the dimming (snow, frost, a fogged window; a canvas scene may draw it on the canvas instead), and app messages waiting in the queue show as an envelope with their number.
 */
export function SceneOverlays({ view, cold }: { view: SceneView; cold?: ReactNode }) {
  return (
    <>
      {view.cold && <span data-testid="scene-cold" style={abs({ inset: 0, background: 'rgb(15 23 42 / 0.35)' })} />}
      {view.cold && cold}
      {view.queued > 0 && (
        <span data-testid="scene-queue" style={abs({ right: 14, top: 12, width: 34, height: 24 })}>
          <svg width="34" height="24" viewBox="0 0 34 24">
            <rect x="1" y="1" width="32" height="22" rx="3" fill="#fef3c7" stroke="#92400e" strokeWidth="1.5" />
            <path d="M2 3 L17 14 L32 3" stroke="#92400e" strokeWidth="1.5" fill="none" />
          </svg>
          <span style={abs({ right: -8, top: -8, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 9, background: '#dc2626', color: '#fff', font: '700 11px/18px Inter, system-ui, sans-serif', textAlign: 'center', boxSizing: 'border-box' })}>
            {view.queued}
          </span>
        </span>
      )}
    </>
  );
}
