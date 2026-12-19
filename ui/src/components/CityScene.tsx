import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { BLOCK, cityModel, GROUND, ROAD, travelWidth, type Person, type Vehicle } from './city';
import { seeded, type SceneView, type UsagePart } from './scene';
import { AskBubble, modelScale, ResetTag, SceneOverlays, Snowfall, Sweep } from './SceneExtras';
import { defaultNow, useDaytime, usePageHidden } from './useScene';

/** How many 300 px blocks cover the scene's width (4 until it is measured, at most 8). */
function useBlocks(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [blocks, setBlocks] = useState(4);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setBlocks(Math.max(1, Math.min(8, Math.ceil(el.clientWidth / BLOCK)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, blocks];
}

const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });
const move = (duration: number, delay: number, reverse: boolean): CSSProperties => ({
  animationDuration: `${duration.toFixed(1)}s`,
  animationDelay: `-${delay.toFixed(1)}s`,
  animationDirection: reverse ? 'reverse' : 'normal',
});

function VehicleView({ v }: { v: Vehicle }) {
  const bottom = v.forward ? 25 : 3;
  if (v.kind === 'moto') {
    return (
      <div className="cy-move" data-testid="city-moto" style={{ bottom, width: 22, height: 18, ...move(v.duration, v.delay, !v.forward) }}>
        <span style={abs({ left: 1, bottom: -2, width: 7, height: 7, borderRadius: '50%', border: '2px solid #16181d', boxSizing: 'border-box' })} />
        <span style={abs({ right: 1, bottom: -2, width: 7, height: 7, borderRadius: '50%', border: '2px solid #16181d', boxSizing: 'border-box' })} />
        <span style={abs({ left: 4, bottom: 3, width: 15, height: 4, borderRadius: 2, background: v.color })} />
        <span style={abs({ left: v.forward ? 8 : 9, bottom: 6, width: 5, height: 7, borderRadius: 2, background: v.rider, transform: `rotate(${v.forward ? 15 : -15}deg)` })} />
        <span style={abs({ left: v.forward ? 10 : 8, bottom: 12, width: 6, height: 6, borderRadius: '50%', background: '#2b2f38' })} />
        {v.lights && <span style={abs({ [v.forward ? 'right' : 'left']: -8, bottom: 4, width: 10, height: 5, borderRadius: '50%', background: 'rgb(255 236 150 / 0.8)' })} />}
      </div>
    );
  }
  const bus = v.kind === 'bus';
  const w = bus ? 54 : 30;
  return (
    <div className="cy-move" data-testid={bus ? 'city-bus' : 'city-car'} style={{ bottom, width: w, height: bus ? 24 : 18, ...move(v.duration, v.delay, !v.forward) }}>
      <span style={abs({ left: bus ? 2 : v.forward ? 6 : 8, top: 0, width: bus ? w - 4 : 16, height: 7, borderRadius: '4px 4px 0 0', background: v.color })} />
      <span style={abs({ left: 0, top: 6, width: w, height: bus ? 15 : 9, borderRadius: 3, background: v.color })} />
      <span style={abs({ left: 4, bottom: -3, width: 7, height: 7, borderRadius: '50%', background: '#16181d' })} />
      <span style={abs({ right: 4, bottom: -3, width: 7, height: 7, borderRadius: '50%', background: '#16181d' })} />
      {v.lights && (
        <span style={abs({ [v.forward ? 'right' : 'left']: -10, top: 8, width: 12, height: 6, borderRadius: '50%', background: 'rgb(255 236 150 / 0.8)', boxShadow: '0 0 8px rgb(255 236 150 / 0.8)' })} />
      )}
    </div>
  );
}

function PersonView({ p }: { p: Person }) {
  return (
    <div className="cy-move" data-testid="city-person" style={{ bottom: p.bottom, width: 8, height: 14, ...move(p.duration, p.delay, p.reverse) }}>
      <div className="cy-hop relative h-[14px] w-2">
        <span style={abs({ left: 2, top: 0, width: 4, height: 4, borderRadius: '50%', background: p.skin })} />
        <span style={abs({ left: 2, top: 4, width: 4, height: 6, borderRadius: 1, background: p.shirt })} />
        <span style={abs({ left: 1, top: 10, width: 2, height: 4, background: '#2b2f38', transform: 'rotate(20deg)' })} />
        <span style={abs({ left: 5, top: 10, width: 2, height: 4, background: '#2b2f38', transform: 'rotate(-20deg)' })} />
      </div>
    </div>
  );
}

/**
 * The city scene: a village by day or night that grows into a packed metropolis and then an alien invasion as
 * the context fills up. It stands at the bottom of the conversation; with reduced motion it stays still. Scene
 * signals (spec 2026-12-10-scene-signals): a delivery quadcopter per working subagent, a blimp sized by the model
 * (Fable as Opus; its lights blink with high effort), a bell rings while Claude waits for you, a water tower for the
 * 5-hour usage, a street sweeper after a compaction, and snow falling and lying on the sidewalk when the cache is cold.
 */
export function CityScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const stage = view.stage;
  const day = useDaytime(now);
  const paused = usePageHidden();
  const [ref, blocks] = useBlocks();
  const m = useMemo(() => cityModel(stage, day, blocks), [stage, day, blocks]);
  // The one-off pieces, in their block (mirrored with it) so they stand on the buildings drawn for them.
  const spot: CSSProperties = {
    position: 'absolute',
    left: m.special.block * BLOCK,
    bottom: 0,
    width: BLOCK,
    height: '100%',
    pointerEvents: 'none',
    ...(m.special.mirror ? { transform: 'scaleX(-1)' } : {}),
  };
  const style = { '--city-w': `${travelWidth(m.blocks) - 80}px`, backgroundImage: `linear-gradient(180deg, ${m.sky[0]}, ${m.sky[1]})` } as CSSProperties;

  return (
    <div ref={ref} className="city absolute inset-0 overflow-hidden" data-testid="city-scene" data-stage={stage} data-time={m.time} data-paused={paused || undefined} data-agents={view.agents || undefined} data-model={view.model} data-waiting={view.waiting || undefined} data-compacting={view.compacting || undefined} style={style}>
      {m.stars.map((s, k) => (
        <span key={k} className="absolute rounded-full bg-white" style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, opacity: s.opacity }} />
      ))}
      {m.sun && <div className="cy-sun absolute rounded-full" />}
      {m.moon && <div className="cy-moon absolute rounded-full" />}
      {m.plane && (
        <div className="cy-move" data-testid="city-plane" style={{ top: 70, ...move(11, 3, false) }}>
          <span style={abs({ right: 54, top: 6, width: 70, height: 2, background: 'linear-gradient(90deg, rgb(255 255 255 / 0), rgb(255 255 255 / 0.8))' })} />
          <svg width="56" height="18" viewBox="0 0 56 18">
            <path d="M2 8 L44 8 Q54 9 54 11 Q54 13 44 13 L6 13 Z" fill="#eef1f5" stroke="#9aa3b5" strokeWidth="1" />
            <path d="M24 11 L16 18 L22 18 L34 11 Z" fill="#c7ccd6" />
            <path d="M24 9 L18 2 L23 2 L33 9 Z" fill="#c7ccd6" />
            <path d="M3 8 L0 1 L5 1 L11 8 Z" fill="#e63946" />
            <circle cx="46" cy="10" r="1.3" fill="#3a86ff" />
            <circle cx="41" cy="10" r="1.3" fill="#3a86ff" />
            <circle cx="36" cy="10" r="1.3" fill="#3a86ff" />
          </svg>
        </div>
      )}
      {m.heli && (
        <div className="cy-move" data-testid="city-heli" style={{ top: 110, ...move(15, 6, false) }}>
          <svg width="46" height="22" viewBox="0 0 46 22">
            <rect x="12" y="1" width="34" height="2" fill="#2b2f38" />
            <rect x="28" y="3" width="2" height="4" fill="#2b2f38" />
            <rect x="2" y="10" width="18" height="3" fill="#c0392b" />
            <rect x="0" y="6" width="3" height="8" fill="#c0392b" />
            <ellipse cx="29" cy="12" rx="11" ry="6" fill="#c0392b" />
            <path d="M33 8 Q40 9 39 12 L33 12 Z" fill="#bfe6ff" />
            <rect x="20" y="19" width="16" height="2" fill="#2b2f38" />
          </svg>
        </div>
      )}
      {m.invasion && (
        <div style={spot}>
          <div data-testid="city-monster" style={abs({ left: -14, bottom: GROUND + 20, width: 104, height: 200, borderRadius: '50% 50% 12% 12% / 34% 34% 8% 8%', background: day ? '#3d4f3a' : '#140b22', opacity: 0.9 })}>
            <span className="cy-blink" style={abs({ left: 30, top: 34, width: 12, height: 7, borderRadius: '50%', background: '#ff4d4d', boxShadow: '0 0 10px #ff4d4d', animationDuration: '3s' })} />
            <span className="cy-blink" style={abs({ left: 62, top: 34, width: 12, height: 7, borderRadius: '50%', background: '#ff4d4d', boxShadow: '0 0 10px #ff4d4d', animationDuration: '3s' })} />
          </div>
        </div>
      )}

      {m.buildings.map((b, k) => (
        <div
          key={k}
          data-testid="city-building"
          style={abs({
            left: b.left,
            bottom: GROUND,
            width: b.width,
            height: b.height,
            borderRadius: '2px 2px 0 0',
            backgroundColor: b.window,
            backgroundImage: `linear-gradient(90deg, ${b.wall} 4px, transparent 4px), linear-gradient(${b.wall} 5px, transparent 5px)`,
            backgroundSize: '10px 12px',
            boxShadow: `inset 0 6px 0 ${b.wall}, inset 0 -4px 0 ${b.wall}, inset -4px 0 0 ${b.wall}`,
          })}
        >
          {b.dark.map((w, j) => (
            <span
              key={j}
              className={w.flick ? 'cy-flick' : undefined}
              data-testid={w.flick ? 'city-flick' : undefined}
              style={abs({
                left: w.left,
                top: w.top,
                width: 6,
                height: 7,
                background: b.wall,
                ...(w.flick ? { animationDuration: `${w.flick.duration.toFixed(1)}s`, animationDelay: `-${w.flick.delay.toFixed(1)}s` } : {}),
              })}
            />
          ))}
        </div>
      ))}
      {m.houses.map((h, k) => (
        <div key={k} data-testid="city-house" style={abs({ left: h.left, bottom: GROUND, width: h.width, height: h.height + 16 })}>
          <span style={abs({ left: -3, top: 0, width: h.width + 6, height: 16, background: h.roof, clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' })} />
          <span style={abs({ left: 0, top: 16, width: h.width, height: h.height, background: h.wall })} />
          <span
            className={h.flick ? 'cy-flick' : undefined}
            style={abs({ left: Math.round(h.width / 2) - 5, top: 16 + Math.round(h.height / 2) - 6, width: 10, height: 10, background: h.window, ...(h.flick ? { animationDuration: '17s' } : {}) })}
          />
        </div>
      ))}
      {m.trees.map((t, k) => (
        <div key={k} style={abs({ left: t.left, bottom: GROUND, width: 22 })}>
          <div className="h-[22px] w-[22px] rounded-full" style={{ background: t.leaf }} />
          <div className="mx-auto -mt-0.5 h-2.5 w-1" style={{ background: '#7a5233' }} />
        </div>
      ))}

      {m.smog && <div style={abs({ left: 0, right: 0, bottom: GROUND + 20, height: 150, background: `linear-gradient(180deg, rgb(150 130 100 / 0), rgb(150 130 100 / ${day ? 0.35 : 0.25}))` })} />}
      <div style={spot}>
        {m.crane && (
          <>
            <span style={abs({ left: 179, bottom: GROUND + 150, width: 3, height: 42, background: '#e0a400' })} />
            <span style={abs({ left: 140, bottom: GROUND + 189, width: 80, height: 3, background: '#e0a400' })} />
            <span style={abs({ left: 150, bottom: GROUND + 166, width: 1, height: 24, background: '#6b5a2a' })} />
          </>
        )}
        {m.invasion && (
          <>
            <div data-testid="city-screen" style={abs({ left: 100, bottom: GROUND + 156, width: 40, height: 26, borderRadius: 3, background: 'linear-gradient(135deg, #1b1f3b, #3b1b4f)', border: '2px solid #2b2f38', boxShadow: '0 0 14px rgb(120 90 255 / 0.55)', overflow: 'hidden' })}>
              {['#22d3ee', '#a78bfa', '#f472b6', '#facc15', '#34d399', '#60a5fa'].map((c, k) => (
                <span key={c} className="cy-eq" style={abs({ left: 3 + k * 6, bottom: 3, width: 4, height: 18, borderRadius: 1, background: c, animationDelay: `-${(k * 0.17).toFixed(2)}s`, animationDuration: `${(0.6 + (k % 3) * 0.2).toFixed(1)}s` })} />
              ))}
            </div>
            <span className="cy-blink" style={abs({ left: 236, bottom: GROUND + 70, width: 4, height: 44, borderRadius: 2, background: '#22d3ee', boxShadow: '0 0 10px #22d3ee', animationDuration: '2.2s' })} />
            <span className="cy-blink" style={abs({ left: 46, bottom: GROUND + 80, width: 4, height: 36, borderRadius: 2, background: '#f472b6', boxShadow: '0 0 10px #f472b6', animationDuration: '1.7s', animationDelay: '-0.8s' })} />
          </>
        )}
        {m.invasion && (
          <>
            <div style={abs({ left: 110, bottom: GROUND + 62, width: 60, height: 58, background: 'linear-gradient(180deg, rgb(160 255 140 / 0.6), rgb(160 255 140 / 0.08))', clipPath: 'polygon(38% 0, 62% 0, 100% 100%, 0 100%)' })} />
            <div className="cy-bob" data-testid="city-ufo" style={abs({ left: 96, bottom: GROUND + 112, width: 88, height: 36 })}>
              <span style={abs({ left: 26, top: 0, width: 36, height: 22, borderRadius: '50% 50% 0 0', background: 'rgb(190 240 255 / 0.85)' })} />
              <span style={abs({ left: 0, top: 14, width: 88, height: 18, borderRadius: '50%', background: '#9aa3b5', boxShadow: 'inset 0 -5px 0 #6c7486' })} />
              <span className="cy-blink" style={abs({ left: 14, top: 21, width: 6, height: 6, borderRadius: '50%', background: '#ffe066' })} />
              <span className="cy-blink" style={abs({ left: 41, top: 24, width: 6, height: 6, borderRadius: '50%', background: '#7dff7a', animationDelay: '-0.5s' })} />
              <span className="cy-blink" style={abs({ left: 68, top: 21, width: 6, height: 6, borderRadius: '50%', background: '#ff7ad1', animationDelay: '-1s' })} />
            </div>
            <div data-testid="city-alien" style={abs({ left: 132, bottom: GROUND + 62, width: 16, height: 30 })}>
              <span style={abs({ left: 2, top: 0, width: 12, height: 12, borderRadius: '50% 50% 45% 45%', background: '#6ee36a' })} />
              <span style={abs({ left: 4, top: 4, width: 3, height: 4, borderRadius: '50%', background: '#0b0b0b' })} />
              <span style={abs({ left: 9, top: 4, width: 3, height: 4, borderRadius: '50%', background: '#0b0b0b' })} />
              <span style={abs({ left: 4, top: 12, width: 8, height: 11, borderRadius: 3, background: '#6ee36a' })} />
              <span className="cy-wave" style={abs({ left: 12, top: 6, width: 2, height: 8, background: '#6ee36a' })} />
            </div>
          </>
        )}
      </div>
      <div style={abs({ left: 0, right: 0, bottom: ROAD, height: GROUND - ROAD, background: m.sidewalk })} />
      <div style={abs({ left: 0, right: 0, bottom: 0, height: ROAD, background: m.road })} />
      <div style={abs({ left: 0, right: 0, bottom: 21, height: 2, opacity: 0.8, background: 'repeating-linear-gradient(90deg, #f2d15c 0 14px, transparent 14px 26px)' })} />
      {m.lamps.map((x, k) => (
        <span key={k} style={abs({ left: x, bottom: GROUND, width: 3, height: 26, background: '#596173', boxShadow: '0 -2px 0 0 #ffe9a3, 0 -6px 14px 4px rgb(255 233 163 / 0.35)' })} />
      ))}
      {m.people.map((p, k) => (
        <PersonView key={k} p={p} />
      ))}
      {m.vehicles.map((v, k) => (
        <VehicleView key={k} v={v} />
      ))}
      <Drones count={view.agents} />
      <Blimp view={view} />
      {view.waiting && <Bell />}
      {view.usage && <WaterTower usage={view.usage} day={m.time === 'day'} />}
      {view.compacting && <Sweep kind="truck" bottom={8} />}
      <SceneOverlays view={view} cold={<CityCold />} />
    </div>
  );
}

/**
 * One delivery quadcopter per working subagent, crossing the sky like the shared crossers (same scx-cross
 * animation, same seeds for height, speed and spacing). Its rotors flicker as they spin, the parcel sways and a
 * light blinks: three animations per drone on HTML spans (measured: four separate rotor animations on SVG parts
 * doubled the scene's main-thread time with 11 drones); at most 11 drones (MAX_AGENTS); paused when hidden, still
 * with reduced motion.
 */
function Drones({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, k) => {
        const duration = 18 + seeded(k + 700) * 14;
        return (
          <span
            key={k}
            data-testid="scene-agent"
            className="scx-cross"
            style={{ top: `${(14 + seeded(k + 710) * 26).toFixed(1)}%`, animationDuration: `${duration.toFixed(1)}s`, animationDelay: `-${(seeded(k + 720) * duration).toFixed(1)}s` }}
          >
            <Drone />
          </span>
        );
      })}
    </>
  );
}

/** A rotor blur: an HTML ellipse centred on (cx, cy) of the drone's 40 x 30 box. */
function Rotor({ cx, cy, rx, ry, fill, edge }: { cx: number; cy: number; rx: number; ry: number; fill: string; edge?: string }) {
  return (
    <span
      className="cy-rotor"
      style={{ position: 'absolute', left: cx - rx, top: cy - ry, width: rx * 2, height: ry * 2, borderRadius: '50%', background: fill, boxShadow: edge ? `inset 0 0 0 0.4px ${edge}` : undefined }}
    />
  );
}

/** A quadcopter seen from the side: four arms with rotors, the body, and a parcel on a hook at 20,15. */
function Drone() {
  return (
    <span data-testid="city-drone" style={{ position: 'relative', display: 'block', width: 40, height: 30 }}>
      <svg width="40" height="30" viewBox="0 0 40 30" style={{ position: 'absolute', inset: 0 }}>
        <path d="M17 10 L9 6.5 M23 10 L31 6.5" stroke="#6b7280" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="8" y="4.6" width="2" height="2.4" rx="0.5" fill="#4b5563" />
        <rect x="30" y="4.6" width="2" height="2.4" rx="0.5" fill="#4b5563" />
      </svg>
      <svg width="40" height="30" viewBox="0 0 40 30" style={{ position: 'absolute', inset: 0 }}>
        <path d="M15 11 L5 9.5 M25 11 L35 9.5" stroke="#374151" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="4" y="7.4" width="2.4" height="2.8" rx="0.6" fill="#1f2937" />
        <rect x="33.6" y="7.4" width="2.4" height="2.8" rx="0.6" fill="#1f2937" />
        <rect x="13.5" y="8" width="13" height="6.5" rx="3.2" fill="#1f2937" />
        <rect x="15" y="8.6" width="10" height="2.2" rx="1.1" fill="#4b5563" />
        <circle cx="25" cy="12" r="1" fill="#93c5fd" />
        <path d="M15.5 14.5 L14 17 M24.5 14.5 L26 17" stroke="#374151" strokeWidth="1" strokeLinecap="round" />
      </svg>
      {/* one flickering group for the four rotor blurs: one animation per drone instead of four */}
      <span className="cy-rotors" data-testid="city-drone-rotors" style={{ position: 'absolute', inset: 0 }}>
        <Rotor cx={9} cy={4.4} rx={5.5} ry={0.9} fill="rgb(203 213 225 / 0.7)" />
        <Rotor cx={31} cy={4.4} rx={5.5} ry={0.9} fill="rgb(203 213 225 / 0.7)" />
        <Rotor cx={5.2} cy={7.1} rx={5} ry={1.1} fill="rgb(226 232 240 / 0.85)" edge="rgb(148 163 184 / 0.7)" />
        <Rotor cx={34.8} cy={7.1} rx={5} ry={1.1} fill="rgb(226 232 240 / 0.85)" edge="rgb(148 163 184 / 0.7)" />
      </span>
      <span className="scx-blink" style={{ position: 'absolute', left: 14.6, top: 11, width: 2, height: 2, borderRadius: '50%', background: '#22c55e' }} />
      <span className="cy-sway" data-testid="city-drone-parcel" style={{ position: 'absolute', inset: 0 }}>
        <svg width="40" height="30" viewBox="0 0 40 30" style={{ position: 'absolute', inset: 0 }}>
          <path d="M20 14.5 L20 16 M20 16 L16.5 20 M20 16 L23.5 20" stroke="#4b5563" strokeWidth="0.7" fill="none" />
          <rect x="15.5" y="20" width="9" height="7.5" rx="1" fill="#d6a35c" stroke="#8a6232" strokeWidth="0.8" />
          <path d="M20 20 L20 27.5" stroke="#f3e2c0" strokeWidth="1.4" />
        </svg>
      </span>
    </span>
  );
}

/** The city's cold cache, over the shared dimming: snow lying on the sidewalk and the shared falling snow. */
function CityCold() {
  return (
    <>
      <span data-testid="city-snow-sidewalk" style={abs({ left: 0, right: 0, bottom: ROAD, height: 5, borderRadius: '3px 3px 0 0', background: 'rgb(255 255 255 / 0.85)' })} />
      <Snowfall />
    </>
  );
}

/** A blimp on the right: its size follows the model; its lights blink with high effort. */
function Blimp({ view }: { view: SceneView }) {
  const k = modelScale(view.model);
  return (
    <span data-testid="city-blimp" data-scale={k} className="scx-bob" style={abs({ right: '14%', top: '12%', width: 80, height: 34, transform: `scale(${k})`, transformOrigin: 'right top' })}>
      <svg width="80" height="34" viewBox="0 0 80 34">
        <ellipse cx="40" cy="14" rx="38" ry="13" fill="#d9dde5" stroke="#9aa3b5" />
        <path d="M2 14 L-4 4 L8 9 Z M2 14 L-4 24 L8 19 Z" fill="#9aa3b5" />
        <rect x="32" y="26" width="16" height="7" rx="2" fill="#6c7486" />
        <rect x="18" y="10" width="44" height="7" rx="2" fill="#3b5bdb" />
      </svg>
      {view.effortHigh &&
        [16, 40, 64].map((x, j) => (
          <span key={x} data-testid="city-blimp-light" className="scx-blink" style={abs({ left: x, top: 4, width: 5, height: 5, borderRadius: '50%', background: '#ffe066', animationDelay: `-${j * 0.3}s` })} />
        ))}
    </span>
  );
}

/** A bell ringing on a little tower on the right while Claude waits for you. */
function Bell() {
  return (
    <span data-testid="city-bell" style={abs({ right: 24, bottom: GROUND, width: 34, height: 110 })}>
      <span style={abs({ left: 13, bottom: 0, width: 8, height: 80, background: '#8a7a66' })} />
      <span style={abs({ left: 3, bottom: 78, width: 28, height: 26, background: '#a08a70', clipPath: 'polygon(50% 0, 100% 40%, 100% 100%, 0 100%, 0 40%)' })} />
      <svg className="scx-ring" width="18" height="18" viewBox="0 0 18 18" style={abs({ left: 8, bottom: 80 })}>
        <path d="M9 1 C4 1 3 6 3 10 L1 14 L17 14 L15 10 C15 6 14 1 9 1 Z" fill="#eab308" stroke="#713f12" />
        <circle cx="9" cy="16" r="2" fill="#713f12" />
      </svg>
      <AskBubble style={{ left: 30, bottom: 104 }} />
    </span>
  );
}

/** The 5-hour usage as a water tower: the water drops stage by stage; empty at the limit. */
function WaterTower({ usage, day }: { usage: UsagePart; day: boolean }) {
  const water = Math.round(usage.level * 30);
  return (
    <>
      <span data-testid="city-water-tower" data-stage={usage.stage} style={abs({ left: 18, bottom: GROUND, width: 40, height: 90 })}>
        <span style={abs({ left: 8, bottom: 0, width: 3, height: 50, background: '#596173', transform: 'rotate(8deg)' })} />
        <span style={abs({ left: 29, bottom: 0, width: 3, height: 50, background: '#596173', transform: 'rotate(-8deg)' })} />
        <span style={abs({ left: 2, bottom: 48, width: 36, height: 34, borderRadius: '4px 4px 2px 2px', background: 'rgb(255 255 255 / 0.55)', boxShadow: 'inset 0 0 0 2px #596173', overflow: 'hidden' })}>
          <span style={abs({ left: 2, right: 2, bottom: 2, height: water, background: '#3a86ff' })} />
        </span>
        <span style={abs({ left: 0, bottom: 80, width: 40, height: 10, background: '#596173', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' })} />
      </span>
      {usage.stage === 4 && <ResetTag label="towerEmpty" resetsAt={usage.resetsAt} day={day} style={{ left: 62, bottom: GROUND + 70 }} />}
    </>
  );
}
