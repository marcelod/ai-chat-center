import { useMemo, type CSSProperties } from 'react';
import { useLang, useT } from '../i18n';
import { DESK_TOP, deskModel, GROUP_W, piggyModel, type Piggy } from './desk';
import { seeded, type SceneView } from './scene';
import { AskBubble, modelScale, SceneOverlays, Sweep } from './SceneExtras';
import { defaultNow, useDaytime, usePageHidden } from './useScene';
import { CLOUD_COLOR, SKY } from './weather';

const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });
const NOTE_COLORS = ['#ffe066', '#ffadc6', '#b7f0a5', '#a5d8ff'];
/** Sticky notes on the wall: left and bottom inside the group. */
const NOTES: [number, number][] = [[150, 206], [236, 200], [176, 168], [130, 158], [262, 160], [208, 136], [148, 122], [244, 116], [122, 190]];
/** Clouds inside the window glass (84 × 64): centre and radii, more of them each stage. */
const WINDOW_CLOUDS: [number, number, number, number][] = [[22, 14, 18, 8], [32, 9, 12, 8], [60, 24, 20, 8], [70, 18, 12, 7], [18, 36, 16, 7], [62, 44, 18, 7], [44, 30, 14, 6]];
const CLOUDS_AT = [0, 3, 4, 6, 7] as const;
const CODE = ['#7dd3fc', '#c4b5fd', '#86efac', '#fda4af', '#fde68a', '#7dd3fc'];

function Ball({ left, bottom }: { left: number | string; bottom: number }) {
  return <span style={abs({ left, bottom, width: 9, height: 9, borderRadius: '50%', background: '#eee', boxShadow: 'inset -2px -2px 0 #ccc' })} />;
}

function PiggyBank({ piggy, day }: { piggy: Piggy; day: boolean }) {
  const t = useT();
  const lang = useLang();
  const body = piggy.mood === 'happy' ? '#f7a8c4' : '#f3b8cc';
  const coins = Array.from({ length: piggy.coins }, (_, k) => k);
  return (
    <>
      <div data-testid="desk-piggy" data-mood={piggy.mood} style={abs({ left: 200, bottom: 78, width: 56, height: 44 })}>
        <svg width="56" height="44" viewBox="0 0 56 44" style={{ overflow: 'visible' }}>
          {piggy.mood === 'broken' ? (
            <>
              <path d="M7 24 q-7 -1 -4 -8 q3 -4 5 1" stroke="#e07fa3" strokeWidth="2" fill="none" />
              <rect x="13" y="33" width="6" height="8" rx="2" fill="#e88fb2" transform="rotate(-8 16 37)" />
              <path d="M26 12 A20 14 0 0 0 26 40 L22 35 L27 30 L22 25 L27 20 L22 16 Z" fill={body} />
              <g transform="translate(9 5) rotate(16 40 30)">
                <rect x="31" y="31" width="6" height="8" rx="2" fill="#e88fb2" />
                <path d="M26 10 L23 14 L28 18 L23 23 L28 28 L23 33 L26 38 A20 14 0 0 0 26 10 Z" fill={body} />
                <polygon points="31,12 37,3 39,14" fill="#f48fb1" />
                <ellipse cx="46" cy="25" rx="6" ry="6" fill="#f48fb1" />
                <circle cx="44.3" cy="25" r="1.2" fill="#9c4f6e" />
                <circle cx="47.8" cy="25" r="1.2" fill="#9c4f6e" />
                <path d="M35.5 16 l4 4 M39.5 16 l-4 4" stroke="#2b2f38" strokeWidth="1.4" />
              </g>
              <polygon points="25,41 30,38 31,42" fill="#f3b8cc" />
              <polygon points="18,42 21,39 23,43" fill="#e88fb2" />
              <polygon points="33,43 37,40 38,43" fill="#f7a8c4" />
            </>
          ) : (
            <>
              <path d="M7 22 q-7 -1 -4 -8 q3 -4 5 1" stroke="#e07fa3" strokeWidth="2" fill="none" />
              <rect x="13" y="31" width="6" height="10" rx="2" fill="#e88fb2" />
              <rect x="31" y="31" width="6" height="10" rx="2" fill="#e88fb2" />
              <ellipse cx="26" cy="24" rx="20" ry="14" fill={body} />
              <polygon points="31,12 37,3 39,14" fill="#f48fb1" />
              <rect x="18" y="9" width="11" height="3" rx="1.5" fill="#9c4f6e" />
              <ellipse cx="46" cy="25" rx="6" ry="6" fill="#f48fb1" />
              <circle cx="44.3" cy="25" r="1.2" fill="#9c4f6e" />
              <circle cx="47.8" cy="25" r="1.2" fill="#9c4f6e" />
              {piggy.mood === 'happy' ? (
                <circle cx="38" cy="18" r="2" fill="#2b2f38" />
              ) : (
                <>
                  <path d="M36 19 q2 -2.5 4 0" stroke="#2b2f38" strokeWidth="1.4" fill="none" />
                  <ellipse cx="39.5" cy="23" rx="1.3" ry="2" fill="#7cc4ff" />
                </>
              )}
            </>
          )}
        </svg>
      </div>
      {coins.map((k) => (
        <span
          key={k}
          data-testid="desk-coin"
          style={abs({ left: 258 + (k < 8 ? 0 : 17), bottom: 78 + (k % 8) * 4, width: 16, height: 6, borderRadius: '50%', background: '#f2c14e', boxShadow: 'inset 0 -2px 0 #c9971f, 0 0 0 1px #b8860b' })}
        />
      ))}
      {piggy.mood === 'broken' && piggy.resetsAt && (
        <span
          data-testid="desk-piggy-tag"
          style={abs({ right: 4, bottom: 128, padding: '3px 7px', borderRadius: 6, background: day ? '#fff' : '#2b2f38', color: day ? '#b42318' : '#f87171', font: '600 11px Inter, system-ui, sans-serif', boxShadow: '0 1px 3px rgb(0 0 0 / 0.25)', whiteSpace: 'nowrap' })}
        >
          {t('ui.background.piggyBroken', { time: new Date(piggy.resetsAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) })}
        </span>
      )}
    </>
  );
}

/**
 * The desk scene: a desk that gets messier as the context fills up, with the weather scene's sky in the window
 * (day or night on the clock) and a piggy bank that empties with the account's 5-hour usage. The window, the
 * laptop and the piggy bank stand on the right, clear of Claude's wide replies. Still with reduced motion.
 * Scene signals (spec 2026-12-10-scene-signals): a small robot per working subagent, the mug's size follows the
 * model (steaming with high effort), the desk phone rings while Claude waits for you, a broom after a compaction.
 */
export function DeskScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const stage = view.stage;
  const day = useDaytime(now);
  const paused = usePageHidden();
  const m = useMemo(() => deskModel(stage, day), [stage, day]);
  const piggy = piggyModel(view.usage);
  const mug = modelScale(view.model);
  const time = day ? 'day' : 'night';
  const sky = SKY[time][stage];
  const frame = day ? '#ffffff' : '#4a4560';
  const leaf = m.wilted ? (day ? '#9a9a4a' : '#4a4a28') : day ? '#4caf50' : '#1f4d2a';
  const cloud = CLOUD_COLOR[time][stage];
  const clouds = WINDOW_CLOUDS.slice(0, CLOUDS_AT[stage])
    .map(([x, y, rx, ry]) => `radial-gradient(ellipse ${rx}px ${ry}px at ${x}px ${y}px, ${cloud} 96%, transparent 100%)`)
    .join(', ');

  return (
    <div
      className="desk absolute inset-0 overflow-hidden"
      data-testid="desk-scene"
      data-stage={stage}
      data-time={time}
      data-paused={paused || undefined}
      data-agents={view.agents || undefined}
      data-model={view.model}
      data-waiting={view.waiting || undefined}
      data-compacting={view.compacting || undefined}
      style={{ backgroundImage: day ? 'linear-gradient(180deg, #efe6d8, #e4d8c6)' : 'linear-gradient(180deg, #2a2738, #221f2f)' }}
    >
      {/* the desk, the whole width */}
      <div style={abs({ left: 0, right: 0, bottom: 0, height: 46, background: day ? '#a87a50' : '#3f3026' })} />
      <div style={abs({ left: 0, right: 0, bottom: 46, height: DESK_TOP - 46, background: day ? '#c99a6b' : '#5b4636', boxShadow: 'inset 0 3px 0 rgb(255 255 255 / 0.12)' })} />
      {m.litter.map((l, k) =>
        l.kind === 'paper' ? (
          <span key={k} data-testid="desk-litter" style={abs({ left: `${l.left}%`, bottom: l.bottom, width: 42, height: 13, background: '#fafafa', transform: `skewX(-35deg) rotate(${l.turn / 4}deg)`, boxShadow: '0 1px 1px rgb(0 0 0 / 0.15)' })} />
        ) : l.kind === 'ball' ? (
          <span key={k} data-testid="desk-litter" style={abs({ left: `${l.left}%`, bottom: l.bottom, width: 9, height: 9, borderRadius: '50%', background: '#eee', boxShadow: 'inset -2px -2px 0 #ccc' })} />
        ) : (
          <span key={k} data-testid="desk-litter" style={abs({ left: `${l.left}%`, bottom: l.bottom, width: 22, height: 2, background: l.color, transform: `rotate(${l.turn}deg)` })} />
        ),
      )}

      <div data-testid="desk-group" style={abs({ right: 16, bottom: 0, width: GROUP_W, height: 260 })}>
        {/* window with the weather scene's sky */}
        <div data-testid="desk-window" style={abs({ left: 18, bottom: 162, width: 92, height: 72, boxSizing: 'border-box', border: `4px solid ${frame}`, borderRadius: 3, overflow: 'hidden', background: `linear-gradient(180deg, ${sky[0]}, ${sky[1]})` })}>
          {stage === 0 && day && <span style={abs({ left: 6, top: 6, width: 18, height: 18, borderRadius: '50%', background: '#ffd34d', boxShadow: '0 0 14px 4px rgb(255 211 77 / 0.5)' })} />}
          {stage === 0 && !day && (
            <>
              <span style={abs({ left: 62, top: 6, width: 14, height: 14, borderRadius: '50%', background: '#f2efdc', boxShadow: '0 0 10px 2px rgb(242 239 220 / 0.3)' })} />
              {Array.from({ length: 7 }, (_, k) => (
                <span key={k} style={abs({ left: 2 + Math.round(seeded(k + 3) * 56), top: 4 + Math.round(seeded(k + 11) * 52), width: 2, height: 2, borderRadius: '50%', background: '#fff' })} />
              ))}
            </>
          )}
          {clouds && <span data-testid="desk-clouds" className="dk-clouds" style={abs({ inset: 0, backgroundImage: clouds, backgroundRepeat: 'repeat-x', backgroundSize: '84px 64px' })} />}
          {stage >= 2 && (
            <span
              data-testid="desk-rain"
              className={stage === 2 ? 'dk-rain dk-rain-slow' : 'dk-rain'}
              style={abs({ left: 0, right: 0, bottom: 0, height: 54, backgroundImage: `repeating-linear-gradient(105deg, transparent 0 ${stage === 2 ? 9 : 5}px, rgb(210 225 255 / ${stage === 2 ? 0.45 : 0.7}) ${stage === 2 ? 9 : 5}px ${stage === 2 ? 10 : 6}px)`, backgroundSize: '40px 40px' })}
            />
          )}
          {m.chaos && (
            <>
              <span className="dk-flash" style={abs({ inset: 0, background: 'rgb(235 240 255 / 0.75)' })} />
              <span data-testid="desk-bolt" className="dk-flash" style={abs({ left: 36, top: 4, width: 16, height: 46, background: '#fff6b0', clipPath: 'polygon(55% 0, 20% 52%, 48% 52%, 30% 100%, 85% 40%, 56% 40%, 80% 0)' })} />
            </>
          )}
          <span style={abs({ left: 40, top: 0, width: 4, height: '100%', background: frame })} />
        </div>

        {/* wall clock */}
        <div style={abs({ right: 0, bottom: 200, width: 30, height: 30, borderRadius: '50%', background: day ? '#fff' : '#d9d6e6', boxShadow: '0 0 0 3px #2b2f38' })}>
          <span className={m.chaos ? 'dk-spin' : undefined} style={abs({ left: 14, top: 4, width: 2, height: 11, background: '#2b2f38', borderRadius: 1, transformOrigin: '50% 100%' })} />
          <span className={m.chaos ? 'dk-spin dk-spin-fast' : undefined} style={abs({ left: 14, top: 14, width: 2, height: 8, background: '#e63946', transformOrigin: '50% 0', transform: 'rotate(110deg)' })} />
        </div>

        {NOTES.slice(0, m.notes).map(([x, b], k) => (
          <span
            key={k}
            data-testid="desk-note"
            className={m.chaos && k % 3 === 1 ? 'dk-fall' : undefined}
            style={abs({ left: x, bottom: b, width: 20, height: 20, background: NOTE_COLORS[k % 4], transform: `rotate(${Math.round((seeded(k + 20) - 0.5) * 18)}deg)`, boxShadow: '0 1px 2px rgb(0 0 0 / 0.2)', animationDelay: `-${k}s` })}
          />
        ))}

        {/* lamp */}
        {!day && <span className={m.chaos ? 'dk-blink' : undefined} style={abs({ left: 20, bottom: 60, width: 86, height: 70, background: 'linear-gradient(180deg, rgb(255 220 130 / 0.45), rgb(255 220 130 / 0))', clipPath: 'polygon(18% 0, 32% 0, 100% 100%, 0 100%)' })} />}
        <span style={abs({ left: 8, bottom: 76, width: 26, height: 5, background: '#3b3f4a', borderRadius: 3 })} />
        <span style={abs({ left: 19, bottom: 80, width: 4, height: 48, background: '#3b3f4a', transform: 'rotate(-10deg)', transformOrigin: 'bottom' })} />
        <span className={m.chaos ? 'dk-blink' : undefined} style={abs({ left: 18, bottom: 120, width: 30, height: 13, background: '#e0a400', borderRadius: '14px 14px 3px 3px', transform: 'rotate(18deg)' })} />

        {/* plant */}
        <span data-testid="desk-plant" data-wilted={m.wilted || undefined} style={abs({ left: 46, bottom: 92, width: 8, height: 22, background: leaf, borderRadius: '50%', transform: `rotate(${m.wilted ? -55 : -20}deg)`, transformOrigin: 'bottom' })} />
        <span style={abs({ left: 52, bottom: 94, width: 8, height: 26, background: leaf, borderRadius: '50%', transform: `rotate(${m.wilted ? 30 : 0}deg)`, transformOrigin: 'bottom' })} />
        <span style={abs({ left: 58, bottom: 92, width: 8, height: 22, background: leaf, borderRadius: '50%', transform: `rotate(${m.wilted ? 70 : 22}deg)`, transformOrigin: 'bottom' })} />
        <span style={abs({ left: 44, bottom: 76, width: 22, height: 18, background: '#c0673f', borderRadius: '2px 2px 6px 6px' })} />

        {/* laptop */}
        <div
          data-testid="desk-laptop"
          data-alert={m.chaos || undefined}
          className={m.chaos ? 'dk-blink' : undefined}
          style={abs({ left: 102, bottom: 82, width: 78, height: 52, boxSizing: 'border-box', border: '3px solid #2b2f38', borderRadius: 4, background: m.chaos ? '#5a0f16' : '#1d2230', boxShadow: !day || m.chaos ? `0 0 18px ${m.chaos ? 'rgb(255 60 60 / 0.55)' : 'rgb(120 170 255 / 0.35)'}` : 'none' })}
        >
          {m.chaos ? (
            <svg width="24" height="22" viewBox="0 0 24 22" style={abs({ left: 24, top: 12 })}>
              <path d="M12 2 L22 20 L2 20 Z" fill="none" stroke="#ffd1d1" strokeWidth="2.2" strokeLinejoin="round" />
              <rect x="11" y="8" width="2" height="6" fill="#ffd1d1" />
              <rect x="11" y="16" width="2" height="2" fill="#ffd1d1" />
            </svg>
          ) : (
            CODE.map((c, k) => <span key={k} style={abs({ left: 3 + [0, 6, 6, 12, 6, 0][k], top: 4 + k * 6, width: Math.round(14 + seeded(k + stage * 7) * 34), height: 3, borderRadius: 2, background: c })} />)
          )}
        </div>
        <span style={abs({ left: 94, bottom: 76, width: 94, height: 7, background: '#9aa3b5', borderRadius: '1px 1px 5px 5px' })} />
        {m.chaos && [0, 1, 2].map((k) => <span key={k} className="dk-smoke" style={abs({ left: 124 + k * 14, bottom: 134, width: 12, height: 12, borderRadius: '50%', background: 'rgb(120 120 130 / 0.6)', animationDelay: `-${(k * 0.9).toFixed(1)}s` })} />)}

        {/* coffee: a mug with steam while tidy, spilled at the end */}
        {m.chaos ? (
          <>
            <span data-testid="desk-spill" style={abs({ left: 64, bottom: 50, width: 52, height: 9, borderRadius: '50%', background: 'rgb(92 54 24 / 0.85)' })} />
            <span style={abs({ left: 78, bottom: 58, width: 18, height: 15, background: '#3a86ff', borderRadius: '2px 5px 5px 2px', transform: 'rotate(90deg)' })} />
          </>
        ) : (
          <span data-testid="desk-mug" data-scale={mug} style={abs({ left: 74, bottom: 76, width: 22, height: 30, transform: `scale(${mug})`, transformOrigin: 'left bottom' })}>
            <span style={abs({ left: 0, bottom: 0, width: 15, height: 18, background: '#3a86ff', borderRadius: '2px 2px 5px 5px' })} />
            <span style={abs({ left: 14, bottom: 4, width: 7, height: 9, boxSizing: 'border-box', border: '2px solid #3a86ff', borderLeft: 'none', borderRadius: '0 5px 5px 0' })} />
            {(m.steam || view.effortHigh) &&
              Array.from({ length: view.effortHigh ? 3 : 2 }, (_, k) => <span key={k} data-testid="desk-steam" className="dk-steam" style={abs({ left: 2 + k * 5, bottom: 20, width: 3, height: 9, borderRadius: 2, background: 'rgb(255 255 255 / 0.7)', animationDelay: `-${k * 0.8}s` })} />)}
          </span>
        )}

        {m.papers && (
          <>
            <span style={abs({ left: 24, bottom: 52, width: 42, height: 13, background: '#fafafa', transform: 'skewX(-35deg) rotate(-4deg)', boxShadow: '0 1px 1px rgb(0 0 0 / 0.15)' })} />
            <span style={abs({ left: 186, bottom: 52, width: 40, height: 10, background: '#c0392b', transform: 'skewX(-30deg)', boxShadow: 'inset 0 -3px 0 #f1e4c8' })} />
          </>
        )}
        {m.pens && (
          <>
            <span style={abs({ left: 118, bottom: 50, width: 46, height: 12, background: '#f4f4f4', transform: 'skewX(-35deg) rotate(6deg)', boxShadow: '0 1px 1px rgb(0 0 0 / 0.15)' })} />
            <Ball left={36} bottom={66} />
            <Ball left={168} bottom={64} />
            <span style={abs({ left: 96, bottom: 60, width: 22, height: 2, background: '#2b6cb0', transform: 'rotate(-14deg)' })} />
            <span style={abs({ left: 100, bottom: 56, width: 20, height: 2, background: '#e63946', transform: 'rotate(8deg)' })} />
            <span data-testid="desk-mug2" style={abs({ left: 190, bottom: 76, width: 13, height: 16, background: '#ef476f', borderRadius: '2px 2px 5px 5px' })} />
          </>
        )}
        {m.pizza && <span data-testid="desk-pizza" style={abs({ left: 14, bottom: 46, width: 54, height: 9, background: '#c8a06a', transform: 'skewX(-30deg)', boxShadow: 'inset 0 -2px 0 #a9824c' })} />}
        {m.stack && (
          <>
            <span style={abs({ left: 176, bottom: 76, width: 28, height: 48, background: 'repeating-linear-gradient(180deg, #fafafa 0 3px, #d7d7d7 3px 4px)', transform: 'rotate(6deg)', transformOrigin: 'bottom' })} />
            <Ball left={84} bottom={66} />
            <Ball left={60} bottom={54} />
            <Ball left={150} bottom={62} />
            <span style={abs({ left: 166, bottom: 50, width: 8, height: 15, background: '#22c55e', borderRadius: 2, boxShadow: 'inset 0 3px 0 #a3a3a3' })} />
          </>
        )}
        {m.chaos && (
          <>
            {[0, 1, 2, 3].map((k) => (
              <span key={k} className="dk-fly" style={abs({ left: 30 + k * 40, bottom: 70, width: 18, height: 13, background: '#fafafa', boxShadow: '0 1px 2px rgb(0 0 0 / 0.2)', animationDelay: `-${(k * 1.25).toFixed(2)}s` })} />
            ))}
            <div data-testid="desk-cat" style={abs({ left: 126, bottom: 50, width: 36, height: 26 })}>
              <span style={abs({ left: 2, bottom: 0, width: 26, height: 15, background: '#2b2f38', borderRadius: '50% 50% 40% 40%' })} />
              <span style={abs({ left: 22, bottom: 8, width: 14, height: 13, background: '#2b2f38', borderRadius: '50%' })} />
              <span style={abs({ left: 23, bottom: 19, width: 5, height: 6, background: '#2b2f38', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' })} />
              <span style={abs({ left: 30, bottom: 19, width: 5, height: 6, background: '#2b2f38', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' })} />
              <span style={abs({ left: 30, bottom: 13, width: 3, height: 3, background: '#ffd34d', borderRadius: '50%' })} />
              <span className="dk-wag" style={abs({ left: 0, bottom: 8, width: 3, height: 18, background: '#2b2f38', borderRadius: 2 })} />
            </div>
          </>
        )}

        {piggy && <PiggyBank piggy={piggy} day={day} />}

        {view.waiting && (
          <>
            <span data-testid="desk-phone" className="scx-ring" style={abs({ left: 226, bottom: 50, width: 30, height: 14 })}>
              <span style={abs({ left: 0, bottom: 0, width: 30, height: 10, borderRadius: 4, background: '#e63946' })} />
              <span style={abs({ left: 2, bottom: 9, width: 26, height: 6, borderRadius: '6px 6px 2px 2px', background: '#b91c1c' })} />
            </span>
            <AskBubble style={{ left: 254, bottom: 70 }} />
          </>
        )}
      </div>

      {/* one small robot per working subagent, along the desk on the left of the group */}
      {Array.from({ length: view.agents }, (_, k) => (
        <span key={k} data-testid="scene-agent" className="scx-bob" style={abs({ left: `${4 + k * 5.2}%`, bottom: 50, width: 18, height: 26, animationDelay: `-${(seeded(k + 30) * 1.6).toFixed(2)}s` })}>
          <svg width="18" height="26" viewBox="0 0 18 26">
            <line x1="9" y1="0" x2="9" y2="5" stroke="#6b7280" strokeWidth="1.5" />
            <circle cx="9" cy="1.5" r="1.5" fill="#ef4444" />
            <rect x="2" y="5" width="14" height="10" rx="3" fill="#9ca3af" />
            <circle cx="6.5" cy="10" r="1.6" fill="#22d3ee" />
            <circle cx="11.5" cy="10" r="1.6" fill="#22d3ee" />
            <rect x="4" y="16" width="10" height="8" rx="2" fill="#6b7280" />
          </svg>
        </span>
      ))}

      {view.compacting && <Sweep kind="broom" bottom={48} />}
      <SceneOverlays view={view} />
    </div>
  );
}
