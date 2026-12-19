import { useId, useMemo } from 'react';
import { BALLOON_FILL, balloonColor, balloonFill, CLOUD_COLOR, CLOUD_SPOTS, cloudSpot, CLOUDS, DROPS, MOON, seeded, SKY, STARS, SUN } from './weather';
import type { SceneView } from './scene';
import { abs, AskBubble, Crossers, modelScale, ResetTag, SceneOverlays, Snowfall, Sweep } from './SceneExtras';
import { defaultNow, useDaytime, usePageHidden } from './useScene';

const STAR_COUNT = 40;
const MAX_DROPS = DROPS[DROPS.length - 1];

/**
 * The weather scene: a clear sky (sun by day, moon and stars by night) that clouds over, rains and storms as
 * the context fills up. Stages fade into each other; with reduced motion the scene stays still. Scene signals
 * (spec 2026-12-10-scene-signals): a bird per working subagent, a hot-air balloon sized by the model (its flame
 * burns with high effort) that fills with colour from the bottom up to the 5-hour usage, a flag goes up while
 * Claude waits for you, a gust (a broom) after a compaction, and snow falls when the prompt cache is cold.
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
        <div className="wx-sun wx-fade absolute rounded-full" data-testid="weather-sun" style={{ opacity: SUN[stage], boxShadow: stage === 1 ? '0 0 60px 18px rgb(255 211 77 / 0.6)' : undefined }} />
      ) : (
        <div className="wx-moon wx-fade absolute rounded-full" style={{ opacity: MOON[stage] }} />
      )}
      {CLOUD_SPOTS.map((_, k) => {
        const [left, top, scale] = cloudSpot(k, stage);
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
      <Balloon view={view} day={day} />
      {view.waiting && <Flag />}
      {view.compacting && <Sweep kind="broom" bottom={24} />}
      <SceneOverlays view={view} cold={<Snowfall />} />
    </div>
  );
}

const ENVELOPE = 'M24 2 C10.5 2 2 11.5 2 23.5 C2 34 9 41.5 15.5 49 L32.5 49 C39 41.5 46 34 46 23.5 C46 11.5 37.5 2 24 2 Z';
/** The envelope runs from y 2 to 49 in the balloon's 48 x 76 box. */
const ENVELOPE_TOP = 2;
const ENVELOPE_H = 47;

/**
 * A hot-air balloon on the right: its size follows the model (Fable as Opus) and its flame burns with high effort.
 * The 5-hour usage fills the envelope with colour from the bottom up to the usage (green, then yellow and red near
 * the limit); without usage it stays undyed. At the limit a tag below says when the window starts again.
 */
function Balloon({ view, day }: { view: SceneView; day: boolean }) {
  const k = modelScale(view.model);
  const id = useId().replace(/[^\w-]/g, '');
  const clip = `wx-env-${id}`;
  const shade = `wx-shade-${id}`;
  const usage = view.usage;
  const fill = usage ? balloonFill(usage.used) : 0;
  const color = usage ? balloonColor(usage.stage) : undefined;
  const fillH = fill * ENVELOPE_H;
  return (
    <>
      <span
        data-testid="weather-balloon"
        data-scale={k}
        data-fill={usage ? fill.toFixed(2) : undefined}
        data-color={color}
        className="scx-bob"
        style={abs({ right: '12%', top: '26%', width: 48, height: 76, transform: `scale(${k})`, transformOrigin: 'center top' })}
      >
        <svg width="48" height="76" viewBox="0 0 48 76">
          <defs>
            <clipPath id={clip}>
              <path d={ENVELOPE} />
            </clipPath>
            <linearGradient id={shade} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.5" />
              <stop offset="0.38" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.66" stopColor="#000000" stopOpacity="0" />
              <stop offset="1" stopColor="#000000" stopOpacity="0.3" />
            </linearGradient>
          </defs>
          <path d={ENVELOPE} fill="#f1ebdd" />
          {color && fillH > 0 && <rect data-testid="weather-balloon-fill" x="0" y={(ENVELOPE_TOP + ENVELOPE_H - fillH).toFixed(2)} width="48" height={fillH.toFixed(2)} fill={BALLOON_FILL[color]} clipPath={`url(#${clip})`} />}
          <path d="M24 2 L24 49 M24 2 C15.5 9 13.5 34 19.5 49 M24 2 C32.5 9 34.5 34 28.5 49 M24 2 C9 8 6 32 15.5 49 M24 2 C39 8 42 32 32.5 49" stroke="rgb(70 52 34 / 0.3)" strokeWidth="0.8" fill="none" clipPath={`url(#${clip})`} />
          <path d={ENVELOPE} fill={`url(#${shade})`} stroke="rgb(70 52 34 / 0.5)" strokeWidth="0.8" />
          <ellipse cx="15" cy="13" rx="4" ry="6" fill="#ffffff" opacity="0.28" transform="rotate(-24 15 13)" />
          <path d="M15.5 49 L32.5 49 L30 55 L18 55 Z" fill="#c8b495" stroke="rgb(70 52 34 / 0.5)" strokeWidth="0.6" />
          <path d="M18.4 55 L19.6 62.5 M22.2 55 L22.6 62.5 M25.8 55 L25.4 62.5 M29.6 55 L28.4 62.5" stroke="#5b4636" strokeWidth="0.7" />
          <rect x="18.5" y="63" width="11" height="9" rx="1.5" fill="#a8743f" />
          <path d="M19 66.5 h10 M19 69.5 h10 M21.5 64 v8 M24 64 v8 M26.5 64 v8" stroke="#7a5230" strokeWidth="0.6" />
          <rect x="17.5" y="62" width="13" height="2.4" rx="1" fill="#7a5230" />
        </svg>
        {view.effortHigh && (
          <>
            <span style={abs({ left: 18, top: 51, width: 12, height: 12, borderRadius: '50%', background: 'radial-gradient(circle, rgb(255 190 60 / 0.6), rgb(255 190 60 / 0))' })} />
            <svg data-testid="weather-flame" className="scx-flame" width="6" height="8" viewBox="0 0 10 12" style={abs({ left: 21, top: 54 })}>
              <path d="M5 0 Q10 7 5 12 Q0 7 5 0 Z" fill="#ffb703" />
              <path d="M5 4 Q7.5 8 5 11 Q2.5 8 5 4 Z" fill="#fff1a8" />
            </svg>
          </>
        )}
      </span>
      {usage?.stage === 4 && <ResetTag label="atLimit" resetsAt={usage.resetsAt} day={day} style={{ right: '4%', top: `calc(26% + ${Math.round(76 * k) + 8}px)` }} />}
    </>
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
