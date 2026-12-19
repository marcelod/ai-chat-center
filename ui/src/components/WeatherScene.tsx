import { useMemo } from 'react';
import { CLOUD_COLOR, CLOUD_SPOTS, CLOUDS, DROPS, seeded, SKY, STARS, SUN } from './weather';
import type { SceneView, UsagePart } from './scene';
import { abs, AskBubble, Crossers, modelScale, ResetTag, SceneOverlays, Sweep } from './SceneExtras';
import { defaultNow, useDaytime, usePageHidden } from './useScene';

const STAR_COUNT = 40;
const MAX_DROPS = DROPS[DROPS.length - 1];

/**
 * The weather scene: a clear sky (sun by day, moon and stars by night) that clouds over, rains and storms as
 * the context fills up. Stages fade into each other; with reduced motion the scene stays still. Scene signals
 * (spec 2026-12-10-scene-signals): a bird per working subagent, a hot-air balloon sized by the model (its flame
 * burns with high effort), a flag goes up while Claude waits for you, a thermometer for the 5-hour usage, and a
 * gust (a broom) after a compaction.
 */
export function WeatherScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const stage = view.stage;
  const day = useDaytime(now);
  const paused = usePageHidden();
  const time = day ? 'day' : 'night';

  const stars = useMemo(
    () =>
      Array.from({ length: STAR_COUNT }, (_, k) => ({
        left: `${(seeded(k) * 100).toFixed(2)}%`,
        top: `${(seeded(k + 500) * 45).toFixed(2)}%`,
        size: seeded(k + 900) > 0.7 ? 2 : 1.4,
        opacity: 0.5 + seeded(k + 1300) * 0.5,
      })),
    [],
  );
  const drops = useMemo(
    () =>
      Array.from({ length: MAX_DROPS }, (_, k) => ({
        left: `${(seeded(k + 2000) * 104).toFixed(2)}%`,
        top: `${(seeded(k + 3000) * 100).toFixed(2)}%`,
        delay: `-${(seeded(k + 4000) * 2).toFixed(2)}s`,
        speed: seeded(k + 5000) * 0.3,
      })),
    [],
  );

  const heavy = stage >= 3;
  const dropCount = DROPS[stage];

  return (
    <div className="weather absolute inset-0 overflow-hidden" data-testid="weather-scene" data-stage={stage} data-time={time} data-paused={paused || undefined} data-agents={view.agents || undefined} data-model={view.model} data-waiting={view.waiting || undefined} data-compacting={view.compacting || undefined}>
      {SKY[time].map(([top, bottom], i) => (
        <div
          key={`${time}-${i}`}
          className="wx-fade absolute inset-0"
          style={{ backgroundImage: `linear-gradient(180deg, ${top}, ${bottom})`, opacity: i === stage ? 1 : 0 }}
        />
      ))}
      {!day &&
        stars.map((s, k) => (
          <span
            key={k}
            className="wx-fade absolute rounded-full bg-white"
            style={{ left: s.left, top: s.top, width: s.size, height: s.size, opacity: s.opacity * STARS[stage] }}
          />
        ))}
      {day ? (
        <div className="wx-sun wx-fade absolute rounded-full" style={{ opacity: SUN[stage] }} />
      ) : (
        <div className="wx-moon wx-fade absolute rounded-full" style={{ opacity: SUN[stage] === 1 ? 1 : SUN[stage] * 0.8 }} />
      )}
      {CLOUD_SPOTS.map(([left, top, scale], k) => {
        const color = CLOUD_COLOR[time][stage];
        return (
          <div
            key={k}
            className="wx-cloud"
            data-testid={k < CLOUDS[stage] ? 'weather-cloud' : undefined}
            style={{ left: `${left}%`, top, transform: `scale(${scale})`, opacity: k < CLOUDS[stage] ? 0.95 : 0, animationDelay: `-${k * 6}s` }}
          >
            <span style={{ left: 0, top: 26, width: 120, height: 30, borderRadius: 15, backgroundColor: color }} />
            <span style={{ left: 18, top: 8, width: 44, height: 44, borderRadius: '50%', backgroundColor: color }} />
            <span style={{ left: 50, top: 0, width: 54, height: 54, borderRadius: '50%', backgroundColor: color }} />
          </div>
        );
      })}
      {drops.slice(0, dropCount).map((d, k) => (
        <span
          key={k}
          data-testid="weather-drop"
          className="wx-drop"
          style={{
            left: d.left,
            top: d.top,
            height: stage === 4 ? 22 : heavy ? 18 : 12,
            opacity: heavy ? 0.8 : 0.6,
            animationDuration: `${((heavy ? 0.5 : 0.8) + d.speed).toFixed(2)}s`,
            animationDelay: d.delay,
          }}
        />
      ))}
      {stage === 4 && (
        <>
          <div className="wx-flash absolute inset-0" data-testid="weather-lightning" />
          <svg className="wx-bolt absolute" width="46" height="120" viewBox="0 0 46 120">
            <polyline points="30,0 12,52 26,52 8,120 40,40 24,40 38,0" fill="#fff6c8" stroke="#ffe680" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        </>
      )}
      <Crossers count={view.agents} kind="bird" top={6} spread={22} />
      <Balloon view={view} />
      {view.waiting && <Flag />}
      {view.usage && <Thermometer usage={view.usage} day={day} />}
      {view.compacting && <Sweep kind="broom" bottom={24} />}
      <SceneOverlays view={view} />
    </div>
  );
}

/** A hot-air balloon on the right: its size follows the model; its flame burns with high effort. */
function Balloon({ view }: { view: SceneView }) {
  const k = modelScale(view.model);
  return (
    <span data-testid="weather-balloon" data-scale={k} className="scx-bob" style={abs({ right: '12%', top: '26%', width: 44, height: 70, transform: `scale(${k})`, transformOrigin: 'center top' })}>
      <svg width="44" height="70" viewBox="0 0 44 70">
        <path d="M22 2 C6 2 0 16 4 28 C8 38 16 44 18 50 L26 50 C28 44 36 38 40 28 C44 16 38 2 22 2 Z" fill="#ef476f" />
        <path d="M22 2 C16 12 16 38 20 50 M22 2 C28 12 28 38 24 50" stroke="#ffd166" strokeWidth="3" fill="none" />
        <path d="M18 50 L17 58 M26 50 L27 58" stroke="#5b4636" strokeWidth="1.2" />
        <rect x="15" y="58" width="14" height="10" rx="2" fill="#a0522d" />
      </svg>
      {view.effortHigh && (
        <svg data-testid="weather-flame" className="scx-flame" width="10" height="12" viewBox="0 0 10 12" style={abs({ left: 17, top: 44 })}>
          <path d="M5 0 Q10 7 5 12 Q0 7 5 0 Z" fill="#ffb703" />
        </svg>
      )}
    </span>
  );
}

/** A flag going up a pole on the right while Claude waits for you. */
function Flag() {
  return (
    <span data-testid="weather-flag" style={abs({ right: 30, bottom: 0, width: 50, height: 120 })}>
      <span style={abs({ left: 0, bottom: 0, width: 4, height: 120, background: '#e5e7eb', borderRadius: 2 })} />
      <span className="scx-wave" style={abs({ left: 4, top: 4, width: 38, height: 24, background: '#3b5bdb', clipPath: 'polygon(0 0, 100% 15%, 85% 50%, 100% 85%, 0 100%)' })} />
      <AskBubble style={{ left: 44, top: -6 }} />
    </span>
  );
}

/** The 5-hour usage as a thermometer: the mercury rises stage by stage and bursts at the limit. */
function Thermometer({ usage, day }: { usage: UsagePart; day: boolean }) {
  const burst = usage.stage === 4;
  const fill = Math.round((1 - usage.level) * 52);
  return (
    <>
      <span data-testid="weather-thermometer" data-stage={usage.stage} style={abs({ left: 14, bottom: 18, width: 22, height: 96 })}>
        <span style={abs({ left: 6, top: 0, width: 10, height: 76, borderRadius: 5, background: 'rgb(255 255 255 / 0.85)', boxShadow: 'inset 0 0 0 1.5px #6b7280' })} />
        <span style={abs({ left: 9, bottom: 18, width: 4, height: burst ? 58 : 6 + fill, borderRadius: 2, background: '#e63946' })} />
        <span style={abs({ left: 1, bottom: 0, width: 20, height: 20, borderRadius: '50%', background: '#e63946', boxShadow: '0 0 0 1.5px #6b7280' })} />
        {burst && <span style={abs({ left: -4, top: -10, width: 30, height: 14, background: '#e63946', clipPath: 'polygon(0 100%, 15% 20%, 30% 80%, 50% 0, 70% 80%, 85% 20%, 100% 100%)' })} />}
      </span>
      {burst && <ResetTag label="thermoBurst" resetsAt={usage.resetsAt} day={day} style={{ left: 40, bottom: 92 }} />}
    </>
  );
}
