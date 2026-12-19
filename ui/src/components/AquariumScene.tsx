import { useMemo, type CSSProperties } from 'react';
import { useT } from '../i18n';
import { aquariumModel, bigFish, foodModel, MURK, WATER, type BigSpecies, type Fish, type Food } from './aquarium';
import { seeded, type SceneView } from './scene';
import { AskBubble, Crossers, ResetTag, SceneOverlays, Sweep } from './SceneExtras';
import { defaultNow, useDaytime, usePageHidden } from './useScene';

const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });
const PLANTS: [number, number][] = [[36, 70], [38, 92], [40, 64], [66, 80], [69, 58]];

function SideFish({ f }: { f: Fish }) {
  const h = Math.round(f.width * 0.55);
  return (
    <div className="aq-swim" data-testid="aq-fish" data-facing="side" style={{ top: `${f.top}%`, animationDuration: `${f.duration.toFixed(1)}s`, animationDelay: `-${f.delay.toFixed(1)}s` }}>
      <div style={{ position: 'relative', width: f.width, height: h }}>
        <span style={abs({ left: 0, top: Math.round(h * 0.15), width: Math.round(f.width * 0.35), height: Math.round(h * 0.7), background: f.color, clipPath: 'polygon(0 0, 100% 50%, 0 100%)' })} />
        <span style={abs({ left: Math.round(f.width * 0.25), top: 0, width: Math.round(f.width * 0.75), height: h, borderRadius: '50%', background: `linear-gradient(180deg, ${f.light}, ${f.color})` })} />
        <span style={abs({ left: Math.round(f.width * 0.5), top: -4, width: Math.round(f.width * 0.25), height: 6, background: f.color, clipPath: 'polygon(0 100%, 40% 0, 100% 100%)' })} />
        <span style={abs({ left: Math.round(f.width * 0.78), top: Math.round(h * 0.28), width: 4, height: 4, borderRadius: '50%', background: '#14161c', boxShadow: '0 0 0 1.5px #fff' })} />
      </div>
    </div>
  );
}

/** A fish come to the glass, facing the user, on the right where the user's messages are. */
function FrontFish({ f, k }: { f: Fish; k: number }) {
  return (
    <div data-testid="aq-fish" data-facing="front" style={abs({ right: 30 + (k % 4) * 32 + (k >= 4 ? 16 : 0), top: `calc(42% + ${Math.floor(k / 4) * 34 + (k % 2) * 8}px)` })}>
      <div className="aq-bob" style={{ position: 'relative', width: 22, height: 22, borderRadius: '50%', background: `radial-gradient(circle at 50% 35%, ${f.light}, ${f.color})`, boxShadow: '0 2px 0 rgb(0 0 0 / 0.15)', animationDelay: `-${(k * 0.3).toFixed(1)}s` }}>
        <span style={abs({ left: 3, top: 5, width: 6, height: 6, borderRadius: '50%', background: '#fff', boxShadow: 'inset -2px -1px 0 #14161c' })} />
        <span style={abs({ right: 3, top: 5, width: 6, height: 6, borderRadius: '50%', background: '#fff', boxShadow: 'inset 2px -1px 0 #14161c' })} />
        <span style={abs({ left: 8, bottom: 3, width: 6, height: 4, borderRadius: '50%', background: 'rgb(0 0 0 / 0.45)' })} />
      </div>
    </div>
  );
}

function Diver({ fleeing }: { fleeing: boolean }) {
  const suit = '#1d3557';
  const skin = '#f1c27d';
  return (
    <div className="aq-swim" data-testid="aq-diver" data-fleeing={fleeing || undefined} style={{ top: fleeing ? '58%' : '52%', animationDuration: fleeing ? '9s' : '34s', animationDelay: fleeing ? '-1s' : '-5s' }}>
      <div style={{ position: 'relative', width: 70, height: 30 }}>
        <span style={abs({ left: 0, top: 10, width: 12, height: 6, background: '#14161c', clipPath: 'polygon(0 0, 100% 30%, 100% 70%, 0 100%)', transform: 'rotate(-12deg)' })} />
        <span style={abs({ left: 0, top: 17, width: 12, height: 6, background: '#14161c', clipPath: 'polygon(0 0, 100% 30%, 100% 70%, 0 100%)', transform: 'rotate(12deg)' })} />
        <span style={abs({ left: 10, top: 12, width: 16, height: 4, borderRadius: 2, background: suit })} />
        <span style={abs({ left: 10, top: 18, width: 16, height: 4, borderRadius: 2, background: suit })} />
        <span style={abs({ left: 24, top: 11, width: 24, height: 12, borderRadius: 6, background: suit })} />
        <span style={abs({ left: 26, top: 4, width: 20, height: 8, borderRadius: 4, background: '#f4a261', boxShadow: 'inset 0 -2px 0 #c97a3a' })} />
        <span style={abs({ left: 46, top: 9, width: 14, height: 14, borderRadius: '50%', background: skin })} />
        <span style={abs({ left: 52, top: 11, width: 10, height: 7, borderRadius: 3, background: '#bfe6ff', boxShadow: '0 0 0 2px #14161c' })} />
        <span style={abs({ left: 44, top: 20, width: 16, height: 3, borderRadius: 2, background: skin, transform: 'rotate(20deg)', transformOrigin: 'left' })} />
        {fleeing ? (
          <span className="aq-blink" style={abs({ left: 58, top: 0, width: 8, height: 8, borderRadius: '50%', background: '#ff4d4d', boxShadow: '0 0 8px #ff4d4d' })} />
        ) : (
          <span style={abs({ left: 58, top: 22, width: 12, height: 7, borderRadius: 2, background: '#ffd166', boxShadow: 'inset 0 -2px 0 #c9971f' })} />
        )}
      </div>
    </div>
  );
}

function Tentacle({ style, path, w, h, width, suckers, color }: { style: CSSProperties; path: string; w: number; h: number; width: number; suckers: [number, number][]; color: string }) {
  return (
    <div className="aq-sway" data-testid="aq-kraken" style={abs({ width: w, height: h, ...style })}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <path d={path} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" />
        {suckers.map(([x, y], k) => <circle key={k} cx={x} cy={y} r="2.4" fill="#f3d1f4" />)}
      </svg>
    </div>
  );
}

function Swamp({ day }: { day: boolean }) {
  const kraken = day ? '#7b2d8b' : '#4a1a55';
  const nessie = day ? '#2f5d3a' : '#173020';
  const crack = 'rgb(255 255 255 / 0.85)';
  return (
    <>
      <Tentacle style={{ left: -6, bottom: 10, animationDuration: '2.6s' }} w={60} h={170} width={12} color={kraken} path="M18 170 C10 130 40 110 30 80 C22 56 4 52 14 30 C20 18 34 16 36 26 C38 34 28 36 26 30" suckers={[[24, 140], [33, 104], [22, 70], [12, 44]]} />
      <Tentacle style={{ right: 70, bottom: 6, animationDuration: '3.1s', animationDelay: '-1.2s' }} w={70} h={190} width={12} color={kraken} path="M44 190 C54 150 20 130 34 96 C46 66 64 58 54 34 C46 16 28 18 28 30 C28 40 40 40 40 32" suckers={[[44, 160], [34, 118], [50, 80], [54, 48]]} />
      <Tentacle style={{ right: 10, bottom: 4, animationDuration: '2.2s', animationDelay: '-0.6s' }} w={50} h={120} width={10} color={kraken} path="M20 120 C14 90 40 76 32 50 C26 32 10 30 16 16 C20 8 30 10 30 18" suckers={[[24, 96], [33, 60]]} />
      {/* 1.4 times the first drawing; index.css starts and ends its crossing far enough out to hide it */}
      <div className="aq-nessie" data-testid="aq-nessie" style={{ top: '40%', animationDelay: '-12s' }}>
        <svg width="168" height="90" viewBox="0 0 120 64">
          <path d="M4 58 Q18 36 32 58 Z" fill={nessie} />
          <path d="M36 58 Q52 30 68 58 Z" fill={nessie} />
          <path d="M66 58 C78 40 82 24 84 12 C85 4 92 2 100 6 C108 10 110 16 104 18 L92 16 C90 26 86 44 80 58 Z" fill={nessie} />
          <circle cx="97" cy="9" r="1.8" fill="#ffe066" />
          <path d="M0 59 L120 59" stroke="rgb(255 255 255 / 0.25)" strokeWidth="1.5" strokeDasharray="6 5" />
        </svg>
      </div>
      <svg data-testid="aq-crack" width="72" height="110" viewBox="0 0 72 110" style={abs({ right: 0, top: '26%' })}>
        <path d="M72 4 L46 16 L52 34 L24 52 L32 70 L6 88" fill="none" stroke={crack} strokeWidth="1.6" />
        <path d="M46 16 L34 4 M24 52 L12 44 M32 70 L48 82" fill="none" stroke="rgb(255 255 255 / 0.7)" strokeWidth="1.1" />
      </svg>
      <span className="aq-blink" style={abs({ right: 64, top: 'calc(26% + 88px)', width: 3, height: 18, borderRadius: 2, background: 'linear-gradient(180deg, rgb(190 230 255 / 0.9), rgb(190 230 255 / 0))', animationDuration: '1.8s' })} />
      <svg width="56" height="50" viewBox="0 0 56 50" style={abs({ left: 0, bottom: 70 })}>
        <path d="M0 48 L22 38 L18 24 L40 14 L36 0" fill="none" stroke={crack} strokeWidth="1.4" />
        <path d="M22 38 L34 46 M40 14 L52 20" fill="none" stroke="rgb(255 255 255 / 0.6)" strokeWidth="1" />
      </svg>
    </>
  );
}

/** The big fish of each species, drawn facing right like the other fish (aq-swim flips it on the way back). */
function BigFishSvg({ species, width, height }: { species: BigSpecies; width: number; height: number }) {
  if (species === 'shark')
    return (
      <svg width={width} height={height} viewBox="0 0 120 48">
        <path d="M18 24 L2 3 C7 12 9 18 11 24 L4 40 Z" fill="#56718c" />
        <path d="M54 14 C60 9 63 3 65 0 C67 6 70 11 77 14 Z" fill="#56718c" />
        <path d="M8 25 C24 13 58 9 90 14 C104 16 114 21 119 26 C113 30 102 33 90 34 C60 37 28 34 8 27 Z" fill="#6f8ca8" />
        <path d="M38 31 C60 36 92 35 116 29 C108 34 96 36 84 37 C64 38 50 36 38 31 Z" fill="#e8eef4" />
        <path d="M70 32 L60 45 L82 33 Z" fill="#56718c" />
        <path d="M28 28 L22 34 L36 30 Z" fill="#56718c" />
        <path d="M87 20 v8 M90.5 19.5 v8.5 M94 19.5 v8" stroke="#4a6380" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="103" cy="21" r="2.2" fill="#14161c" />
        <circle cx="103.7" cy="20.3" r=".7" fill="#fff" />
        <path d="M106 29 q6 0 11 -2.5" stroke="#3d5269" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  if (species === 'ray')
    return (
      <svg width={width} height={height} viewBox="0 0 100 64">
        <path d="M34 32 L2 31 L2 33 Z" fill="#26324d" stroke="#26324d" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M84 32 C78 22 66 9 50 2 C50 14 44 26 32 32 C44 38 50 50 50 62 C66 55 78 42 84 32 Z" fill="#2e3d5f" />
        <path d="M50 2 C51 13 48 22 44 28 L58 24 C56 16 54 8 50 2 Z M50 62 C51 51 48 42 44 36 L58 40 C56 48 54 56 50 62 Z" fill="#3d5079" />
        <ellipse cx="62" cy="32" rx="15" ry="6" fill="#43588a" />
        <path d="M82 28 Q91 22 95 26 Q91 29 85 30 Z" fill="#26324d" />
        <path d="M82 36 Q91 42 95 38 Q91 35 85 34 Z" fill="#26324d" />
        <circle cx="80" cy="28.5" r="1.4" fill="#e8eef4" />
        <circle cx="80" cy="35.5" r="1.4" fill="#e8eef4" />
        <path d="M64 27 v10 M68 27.5 v9 M72 28.5 v7" stroke="#2e3d5f" strokeWidth="1" strokeLinecap="round" />
      </svg>
    );
  if (species === 'clownfish')
    return (
      <svg width={width} height={height} viewBox="0 0 64 38">
        <path d="M3 7 C10 13 11 25 3 31 L17 19 Z" fill="#8f1724" stroke="#14161c" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M25 7 Q34 -2 47 7 Z" fill="#8f1724" stroke="#14161c" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M27 32 Q32 38 39 32 Z" fill="#8f1724" stroke="#14161c" strokeWidth="1" strokeLinejoin="round" />
        <ellipse cx="36" cy="19" rx="24" ry="14" fill="#b3202f" stroke="#14161c" strokeWidth="1.2" />
        <rect x="17" y="11" width="3.6" height="16" rx="1.8" fill="#fff" stroke="#14161c" strokeWidth=".8" />
        <rect x="32" y="5.5" width="5" height="27" rx="2.5" fill="#fff" stroke="#14161c" strokeWidth=".8" />
        <rect x="46" y="7.5" width="4" height="23" rx="2" fill="#fff" stroke="#14161c" strokeWidth=".8" />
        <ellipse cx="41" cy="24" rx="4.5" ry="2.6" fill="#8f1724" />
        <circle cx="54" cy="15" r="3.2" fill="#fff" />
        <circle cx="54.8" cy="15" r="1.8" fill="#14161c" />
        <path d="M58 22 q2 1 3.5 0" stroke="#14161c" strokeWidth="1" fill="none" strokeLinecap="round" />
      </svg>
    );
  if (species === 'orca')
    return (
      <svg width={width} height={height} viewBox="0 0 120 50">
        <path d="M16 29 L1 17 Q5 25 4 29 Q5 33 1 41 Z" fill="#111318" />
        <path d="M56 18 C58 9 61 2 63 0 C65 7 67 13 72 18 Z" fill="#111318" />
        <path d="M10 29 C26 19 60 15 90 18 C106 20 116 26 119 31 C113 37 98 39 86 39 C60 41 30 37 10 31 Z" fill="#111318" />
        <path d="M56 35 C74 40 98 38 116 32 C110 37 98 40 84 40 C72 40 62 38 56 35 Z" fill="#f4f6f8" />
        <ellipse cx="99" cy="24" rx="6.5" ry="2.6" fill="#f4f6f8" transform="rotate(-8 99 24)" />
        <ellipse cx="62" cy="20.5" rx="9" ry="2.2" fill="#8a93a6" opacity=".75" />
        <path d="M84 35 L74 48 L92 37 Z" fill="#111318" />
        <circle cx="93" cy="25.5" r="1.1" fill="#3a4150" />
      </svg>
    );
  return (
    <svg width={width} height={height} viewBox="0 0 64 38">
      <path d="M0 6 L18 19 L0 32 Z" fill="#7b2cbf" />
      <ellipse cx="38" cy="19" rx="25" ry="16" fill="#9d4edd" />
      <path d="M30 4 Q38 -4 46 4 Z" fill="#7b2cbf" />
      <circle cx="52" cy="15" r="3" fill="#fff" />
      <circle cx="53" cy="15" r="1.6" fill="#14161c" />
      <path d="M24 12 q4 7 0 14" stroke="#e0c3fc" strokeWidth="2" fill="none" />
    </svg>
  );
}

/** A glass jar of fish food with its lid and label; the food inside drops with the 5-hour usage, crumbs when empty. */
function FoodJar({ food, day }: { food: Food; day: boolean }) {
  const t = useT();
  return (
    <>
      <div data-testid="aq-food" data-left={Math.round(food.left)} style={abs({ right: 14, top: 12, width: 62, height: 88 })}>
        <div style={abs({ left: 0, top: 18, width: 62, height: 70, borderRadius: '14px 14px 16px 16px', background: 'rgb(230 246 255 / 0.3)', boxShadow: 'inset 0 0 0 2.5px rgb(255 255 255 / 0.9), 0 2px 4px rgb(0 0 0 / 0.18)', overflow: 'hidden' })}>
          {food.left > 0 && (
            <span
              data-testid="aq-food-level"
              style={abs({ left: 2.5, right: 2.5, bottom: 2.5, height: Math.round((food.left / 100) * 62), borderRadius: '6px 6px 13px 13px / 3px 3px 13px 13px', background: 'radial-gradient(circle at 3px 3px, #7a3e12 0 1.5px, transparent 2px) 0 0 / 7px 6px, radial-gradient(circle at 6px 6px, #f2c46d 0 1.5px, transparent 2px) 0 0 / 8px 7px, linear-gradient(180deg, #d9893b, #b86a26)', boxShadow: 'inset 0 2px 0 rgb(255 230 180 / 0.6)' })}
            />
          )}
          {food.empty && <span style={abs({ left: 10, right: 10, bottom: 5, height: 4, background: 'radial-gradient(circle at 3px 2px, #a0522d 0 1.6px, transparent 2px) 0 0 / 9px 4px' })} />}
          <span style={abs({ left: 11, right: 11, top: 22, height: 24, borderRadius: 4, background: '#fffaf0', boxShadow: '0 0 0 1.5px #1d6f99', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, font: '800 8px/1 Inter, system-ui, sans-serif', color: '#1d6f99' })}>
            <svg width="14" height="8" viewBox="0 0 14 8">
              <ellipse cx="6" cy="4" rx="5" ry="3.2" fill="#1d6f99" />
              <path d="M9.5 4 L14 0.5 L14 7.5 Z" fill="#1d6f99" />
              <circle cx="3.4" cy="3.4" r=".8" fill="#fffaf0" />
            </svg>
            {t('ui.background.foodLabel')}
          </span>
          <span style={abs({ left: 6, top: 8, width: 5, height: 52, borderRadius: 3, background: 'rgb(255 255 255 / 0.55)' })} />
        </div>
        <span style={abs({ left: 9, top: 13, width: 44, height: 7, borderRadius: 2, background: 'rgb(255 255 255 / 0.7)' })} />
        <span style={abs({ left: 5, top: 0, width: 52, height: 15, borderRadius: '5px 5px 3px 3px', background: 'repeating-linear-gradient(90deg, rgb(0 0 0 / 0.16) 0 2px, transparent 2px 6px), linear-gradient(180deg, #2f9bd0, #1d6f99)' })} />
      </div>
      {food.empty && <ResetTag label="foodEmpty" resetsAt={food.resetsAt} day={day} style={{ right: 84, top: 44 }} />}
    </>
  );
}

const FROST_CORNER = 'M0 0 L46 30 M14 9 L10 22 M14 9 L26 8 M28 18 L24 32 M28 18 L42 16 M0 0 L22 56 M6 16 L0 24 M6 16 L16 18 M12 32 L4 40 M12 32 L22 36';
const FLAKE = 'M0 -10 V10 M-8.7 -5 L8.7 5 M-8.7 5 L8.7 -5';

/** A cold cache: frost on the glass, thick in the corners and along the edges, with two flakes. Static. */
function Frost() {
  return (
    <span data-testid="aquarium-frost" style={abs({ inset: 0 })}>
      <span
        style={abs({
          inset: 0,
          boxShadow: 'inset 0 0 34px 12px rgb(226 240 255 / 0.7)',
          background:
            'radial-gradient(ellipse 120px 90px at 0 0, rgb(236 246 255 / 0.85), rgb(236 246 255 / 0)), radial-gradient(ellipse 120px 90px at 100% 0, rgb(236 246 255 / 0.85), rgb(236 246 255 / 0)), radial-gradient(ellipse 140px 100px at 0 100%, rgb(236 246 255 / 0.8), rgb(236 246 255 / 0)), radial-gradient(ellipse 140px 100px at 100% 100%, rgb(236 246 255 / 0.8), rgb(236 246 255 / 0))',
        })}
      />
      <svg width="80" height="80" viewBox="0 0 80 80" style={abs({ left: 0, top: 0 })}>
        <path d={FROST_CORNER} stroke="rgb(255 255 255 / 0.9)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
      <svg width="80" height="80" viewBox="0 0 80 80" style={abs({ right: 0, bottom: 0, transform: 'rotate(180deg)' })}>
        <path d={FROST_CORNER} stroke="rgb(255 255 255 / 0.9)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
      <svg width="22" height="22" viewBox="-11 -11 22 22" style={abs({ left: 70, top: 60 })}>
        <path d={FLAKE} stroke="rgb(255 255 255 / 0.85)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <svg width="18" height="18" viewBox="-11 -11 22 22" style={abs({ right: 90, bottom: 70 })}>
        <path d={FLAKE} stroke="rgb(255 255 255 / 0.85)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/**
 * The aquarium scene: the water clouds over as the context fills up (a diver comes in at 80%, the kraken and the
 * Loch Ness monster at 90% while the glass cracks), the fish show what Claude is doing and a jar of fish food
 * empties with the 5-hour usage. Paused while the page is hidden; still with reduced motion. Scene signals (spec
 * 2026-12-10-scene-signals): a small orange fish per working subagent (the only orange fish), the big fish's species
 * follows the model (a bubble trail with high effort), a "?" at the glass while Claude waits for you, a diver vacuums
 * after a compaction, frost on the glass when the prompt cache goes cold.
 */
export function AquariumScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const stage = view.stage;
  const mood = view.mood;
  const day = useDaytime(now);
  const paused = usePageHidden();
  const m = useMemo(() => aquariumModel(stage, day, mood), [stage, day, mood]);
  const food = foodModel(view.usage);
  const big = bigFish(view.model);
  const water = WATER[m.time][stage];
  const plant = m.dirtySand ? (day ? '#6b7a3a' : '#2e3a1c') : day ? '#2fb36b' : '#16523a';
  const stone = day ? '#9aa3b5' : '#4b5163';

  return (
    <div
      className="aquarium absolute inset-0 overflow-hidden"
      data-testid="aquarium-scene"
      data-stage={stage}
      data-time={m.time}
      data-mood={mood}
      data-paused={paused || undefined}
      data-agents={view.agents || undefined}
      data-model={view.model}
      data-waiting={view.waiting || undefined}
      data-compacting={view.compacting || undefined}
      style={{ backgroundImage: `linear-gradient(180deg, ${water[0]}, ${water[1]})` }}
    >
      <div className="aq-wave" style={abs({ left: 0, right: 0, top: 0, height: 6, backgroundImage: `radial-gradient(ellipse 10px 4px at 10px 0, rgb(255 255 255 / ${day ? 0.5 : 0.2}) 98%, transparent 100%)`, backgroundSize: '20px 6px' })} />
      {!day && <div style={abs({ left: 0, right: 0, top: 0, height: 160, background: 'linear-gradient(180deg, rgb(120 190 255 / 0.22), rgb(120 190 255 / 0))' })} />}
      {m.rays && [12, 42, 72].map((x) => <span key={x} style={abs({ left: `${x}%`, top: 0, width: 40, height: '70%', background: 'linear-gradient(180deg, rgb(255 255 255 / 0.22), rgb(255 255 255 / 0))', transform: 'skewX(-14deg)' })} />)}

      {/* sand, castle and the diver ornament */}
      <div style={abs({ left: 0, right: 0, bottom: 0, height: 40, borderRadius: '50% 50% 0 0 / 14px 14px 0 0', background: m.dirtySand ? (day ? '#a89466' : '#4a4232') : day ? '#e8d5a3' : '#5e5440' })} />
      {Array.from({ length: 24 }, (_, k) => (
        <span key={k} style={abs({ left: `${Math.round(seeded(k + 5) * 98)}%`, bottom: 4 + Math.round(seeded(k + 9) * 26), width: 4, height: 3, borderRadius: '50%', background: m.dirtySand ? 'rgb(60 45 20 / 0.6)' : 'rgb(150 120 70 / 0.5)' })} />
      ))}
      <span style={abs({ left: 14, bottom: 30, width: 44, height: 46, background: stone, clipPath: 'polygon(0 18%, 16% 18%, 16% 0, 34% 0, 34% 18%, 66% 18%, 66% 0, 84% 0, 84% 18%, 100% 18%, 100% 100%, 0 100%)' })} />
      <span style={abs({ left: 30, bottom: 30, width: 12, height: 16, borderRadius: '6px 6px 0 0', background: day ? '#2b2f38' : '#0d0f14' })} />
      {m.swamp ? (
        <span style={abs({ left: 84, bottom: 26, width: 24, height: 20, borderRadius: '50%', background: '#c9cdd6', boxShadow: 'inset 0 0 0 3px #8a92a3', transform: 'rotate(-30deg)' })} />
      ) : (
        <>
          <span style={abs({ left: 88, bottom: 32, width: 16, height: 22, borderRadius: 5, background: '#e0a400' })} />
          <span style={abs({ left: 86, bottom: 50, width: 20, height: 18, borderRadius: '50%', background: '#c9cdd6', boxShadow: 'inset 0 0 0 3px #8a92a3' })} />
          <span style={abs({ left: 92, bottom: 56, width: 8, height: 6, borderRadius: 3, background: '#5ec8f2' })} />
        </>
      )}

      {PLANTS.map(([x, h], k) => (
        <span key={k} className="aq-sway" style={abs({ left: `${x}%`, bottom: 30, width: 10, height: h, borderRadius: '50% 50% 0 0', background: plant, animationDelay: `-${(k * 0.7).toFixed(1)}s` })} />
      ))}
      {m.algae.map((a, k) => (
        <span key={k} data-testid="aq-algae" className="aq-sway" style={abs({ left: `${a.left}%`, bottom: 30, width: 4, height: a.height, borderRadius: 2, background: day ? '#4f7a2a' : '#26401a', opacity: 0.85, animationDelay: `-${a.delay.toFixed(1)}s` })} />
      ))}
      {stage >= 2 && <div style={abs({ inset: 0, background: `radial-gradient(circle at 12% 30%, rgb(80 120 40 / ${0.08 * stage}) 0 40px, transparent 41px), radial-gradient(circle at 80% 70%, rgb(80 120 40 / ${0.08 * stage}) 0 50px, transparent 51px)` })} />}
      {m.snail && <span data-testid="aq-snail" className="aq-crawl" style={abs({ right: 20, bottom: 60, width: 14, height: 12, borderRadius: '50% 50% 30% 30%', background: 'radial-gradient(circle at 40% 40%, #f4d35e 0 3px, #c08a2b 4px)', boxShadow: '-6px 6px 0 -3px #d9c7a0' })} />}

      {Array.from({ length: m.bubbles }, (_, k) => {
        const dur = mood === 'working' ? 2.2 + seeded(k) * 1.2 : 4 + seeded(k) * 2;
        const size = 4 + Math.round(seeded(k + 90) * 5);
        return (
          <span
            key={k}
            data-testid="aq-bubble"
            className="aq-rise"
            style={abs({ left: k % 2 ? 94 + Math.round(seeded(k + 70) * 6) : 34 + Math.round(seeded(k + 70) * 8), bottom: k % 2 ? 66 : 76, width: size, height: size, borderRadius: '50%', border: '1.5px solid rgb(255 255 255 / 0.7)', animationDuration: `${dur.toFixed(1)}s`, animationDelay: `-${(seeded(k + 3) * dur).toFixed(1)}s` })}
          />
        );
      })}

      {MURK[stage] > 0 && <div style={abs({ inset: 0, background: day ? `rgb(90 110 50 / ${MURK[stage]})` : `rgb(30 40 20 / ${MURK[stage] + 0.1})` })} />}

      {m.swamp && <Swamp day={day} />}
      {m.diver && <Diver fleeing={m.diver === 'fleeing'} />}
      {mood === 'waiting' ? m.fish.map((f, k) => <FrontFish key={k} f={f} k={k} />) : m.fish.map((f, k) => <SideFish key={k} f={f} />)}

      {/* the big fish: its species follows the model; a bubble trail with high effort. aq-swim-wide turns it its own
          width (--fish-w) before the right edge. */}
      <div
        className="aq-swim aq-swim-wide"
        data-testid="aq-big-fish"
        data-species={big.species}
        data-width={big.width}
        style={{ top: `${big.top}%`, ['--fish-w' as string]: `${big.width}px`, animationDuration: mood === 'working' ? '16s' : '34s', animationDelay: '-7s' }}
      >
        <BigFishSvg species={big.species} width={big.width} height={big.height} />
        {view.effortHigh &&
          [0, 1, 2].map((k) => (
            <span key={k} data-testid="aq-trail" className="aq-rise" style={abs({ left: -8 - k * 10, top: Math.round(big.height / 2) - 6 + k * 4, width: 6 - k, height: 6 - k, borderRadius: '50%', border: '1.5px solid rgb(255 255 255 / 0.8)', animationDuration: '1.6s', animationDelay: `-${k * 0.5}s` })} />
          ))}
      </div>
      <Crossers count={view.agents} kind="fish" top={30} spread={45} />
      {view.waiting && <AskBubble style={{ right: 64, top: 78 }} />}

      {food && <FoodJar food={food} day={day} />}
      {view.compacting && <Sweep kind="diver" bottom={40} />}
      <SceneOverlays view={view} cold={<Frost />} />
    </div>
  );
}
