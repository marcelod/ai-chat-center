import { useEffect, useMemo, useState } from 'react';
import { CLOUD_COLOR, CLOUD_SPOTS, CLOUDS, DROPS, isDaytime, seeded, SKY, STARS, SUN, weatherStage } from './weather';

/** Day or night on the computer's clock, checked again every minute. */
function useDaytime(now: () => Date): boolean {
  const [day, setDay] = useState(() => isDaytime(now()));
  useEffect(() => {
    const id = setInterval(() => setDay(isDaytime(now())), 60_000);
    return () => clearInterval(id);
  }, [now]);
  return day;
}

/** True while the app's page is hidden: the scene's animations pause. */
function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return hidden;
}

const STAR_COUNT = 40;
const MAX_DROPS = DROPS[DROPS.length - 1];
const defaultNow = () => new Date();

/**
 * The weather scene: a clear sky (sun by day, moon and stars by night) that clouds over, rains and storms as
 * the context fills up. Stages fade into each other; with reduced motion the scene stays still.
 */
export function WeatherScene({ pct, now = defaultNow }: { pct?: number; now?: () => Date }) {
  const stage = weatherStage(pct);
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
    <div className="weather absolute inset-0 overflow-hidden" data-testid="weather-scene" data-stage={stage} data-time={time} data-paused={paused || undefined}>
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
    </div>
  );
}
