import { useEffect, useRef, useState } from 'react';
import type { Usage, UsageWindow } from '@shared/types';
import { useLang, useT, type T } from '../i18n';

/** "2h38" or "45 min" until `iso`; null once it has passed. */
export function timeLeft(iso: string, t: T, now = Date.now()): string | null {
  const mins = Math.ceil((Date.parse(iso) - now) / 60_000);
  if (!(mins > 0)) return null;
  if (mins < 60) return t('ui.usage.minutes', { m: mins });
  return t('ui.usage.hours', { h: Math.floor(mins / 60), m: String(mins % 60).padStart(2, '0') });
}

/** A window whose reset time has passed restarted at 0%: the recorded value is from before it. */
const current = (w: UsageWindow, now: number) => (Date.parse(w.resetsAt) <= now ? null : w);

export const FIVE_HOURS = 5 * 3_600_000;
export const SEVEN_DAYS = 7 * 86_400_000;

/** Time already elapsed in the window, in ms (0 up to `lengthMs`); null once the window has restarted. */
function elapsedMs(w: UsageWindow, lengthMs: number, now: number): number | null {
  if (!current(w, now)) return null;
  return Math.min(lengthMs, Math.max(0, now - (Date.parse(w.resetsAt) - lengthMs)));
}

/**
 * The pace mark: how far into the window we are, 0–100%. Using less than this lasts until the reset;
 * more runs out before it. Null once the window has restarted (no mark, no caption).
 */
export function pacePct(w: UsageWindow, lengthMs: number, now = Date.now()): number | null {
  const e = elapsedMs(w, lengthMs, now);
  return e === null ? null : (e / lengthMs) * 100;
}

/** "Now: 1 h 48 min of 5 h" (or "25 min", "2 h"); null once the window has restarted. */
export function fiveHourPace(w: UsageWindow, t: T, now = Date.now()): string | null {
  const e = elapsedMs(w, FIVE_HOURS, now);
  if (e === null) return null;
  const mins = Math.floor(e / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const elapsed = h === 0 ? t('ui.usage.minutes', { m }) : m === 0 ? t('ui.usage.elapsedWholeHours', { h }) : t('ui.usage.elapsedHours', { h, m });
  return t('ui.usage.paceNow', { elapsed });
}

/** "Now: day 3 of 7" (day 1 is the first 24 h); null once the window has restarted. */
export function sevenDayPace(w: UsageWindow, t: T, now = Date.now()): string | null {
  const e = elapsedMs(w, SEVEN_DAYS, now);
  if (e === null) return null;
  return t('ui.usage.paceDay', { day: Math.min(7, Math.floor(e / 86_400_000) + 1) });
}

/** Used more than the time elapsed: at this rate the window runs out before it resets. */
export const abovePace = (pct: number, pace: number | null | undefined) => pace != null && pct > pace;

/** Fill colour: the warning from 80% wins; above the pace a calm amber; otherwise the accent. */
export function fillClass(pct: number, pace?: number | null): string {
  if (pct >= 80) return 'bg-waiting';
  return abovePace(pct, pace) ? 'bg-busy' : 'bg-accent';
}

/**
 * The bar, with an optional pace mark: a thin `ink` tick a little taller than the track, so it shows on the
 * track and on any fill in every theme; the `surface` ring keeps a hairline gap between it and the fill.
 */
function Bar({ pct, pace }: { pct: number; pace?: number | null }) {
  return (
    <span aria-hidden="true" className="relative block h-1.5 w-full">
      <span className="block h-full w-full overflow-hidden rounded-full bg-field">
        <span data-testid="usage-fill" className={`block h-full rounded-full ${fillClass(pct, pace)}`} style={{ width: `${pct}%` }} />
      </span>
      {pace != null && (
        <span
          data-testid="usage-pace"
          className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-ink ring-1 ring-surface"
          style={{ left: `${pace}%` }}
        />
      )}
    </span>
  );
}

/** The account's 5-hour usage at the bottom of the conversation list; a click opens the details. */
/** `embedded`: inside the list footer next to the overview button, which draws the top border. */
export function UsageMeter({ usage, collapsed = false, embedded = false }: { usage?: Usage; collapsed?: boolean; embedded?: boolean }) {
  const t = useT();
  const lang = useLang();
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  if (!usage?.fiveHour) return null;
  const five = current(usage.fiveHour, now);
  const pct = five ? Math.round(five.usedPercentage) : 0;
  const left = five ? timeLeft(five.resetsAt, t, now) : null;
  // The pace comes from the clock, so it stays right while the window is current even when the numbers are
  // detached (stale): usage only grows inside a window, so a stale value above the pace is above it for sure.
  const pace = five ? pacePct(five, FIVE_HOURS, now) : null;
  const fast = abovePace(pct, pace) ? ` · ${t('ui.usage.abovePace')}` : '';
  const summary = usage.detached ? t('ui.usage.detached') : five && left ? t('ui.usage.summary', { pct, left }) + fast : t('ui.usage.restarted');
  const clock = (iso: string) => new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const day = (iso: string) => new Date(iso).toLocaleString(lang, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const seven = usage.sevenDay && current(usage.sevenDay, now);
  const sevenPct = seven ? Math.round(seven.usedPercentage) : 0;
  const sevenPace = seven ? pacePct(seven, SEVEN_DAYS, now) : null;
  /** "Now: … of 5 h", with a quiet "· above pace" in the fill's amber when usage runs ahead of the clock. */
  const paceLine = (caption: string | null, used: number, at: number | null) =>
    caption && (
      <p data-testid="usage-pace-caption" className="mt-1 text-xs text-muted">
        {caption}
        {used < 80 && abovePace(used, at) && <span className="text-busy-text"> · {t('ui.usage.abovePace')}</span>}
      </p>
    );

  return (
    <div ref={root} className={`relative ${embedded ? (collapsed ? 'w-full' : 'min-w-0 flex-1') : 'border-t border-line'}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${t('ui.usage.label')}: ${summary}`}
        title={collapsed ? `${t('ui.usage.label')}: ${summary}` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`flex min-h-11 w-full flex-col justify-center gap-1 py-2 text-left hover:bg-field ${collapsed ? 'items-center px-2' : embedded ? 'pl-2 pr-4' : 'px-4'}`}
      >
        {collapsed ? (
          <span aria-hidden="true" className="text-xs font-semibold text-muted">{pct}%</span>
        ) : (
          // Three lines that never wrap (design round 0.11.0): next to the footer buttons the meter has about
          // 216 px, where "5-hour usage" and "30% · resets in 2 min" side by side each broke onto two lines.
          <span data-testid="usage-lines" aria-hidden="true" className="flex w-full min-w-0 flex-col gap-1">
            <span className="flex w-full min-w-0 items-baseline justify-between gap-2 whitespace-nowrap text-xs">
              <span className="min-w-0 truncate font-semibold text-muted">{t('ui.usage.label')}</span>
              <span data-testid="usage-pct" className={`shrink-0 font-bold ${pct >= 80 ? 'text-waiting-text' : 'text-ink'}`}>
                {pct}%
              </span>
            </span>
            <Bar pct={pct} pace={pace} />
            <span className="truncate whitespace-nowrap text-[11px] text-muted">
              {usage.detached ? t('ui.usage.detached') : five && left ? t('ui.usage.resetsIn', { left }) : t('ui.usage.restarted')}
            </span>
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('ui.usage.label')}
          className={`absolute bottom-full z-10 mb-2 w-64 rounded-xl border border-line bg-surface p-3 text-sm shadow-lg ${collapsed ? 'left-2' : 'left-4'}`}
        >
          <p className="text-xs font-semibold text-muted">{t('ui.usage.fiveHour')}</p>
          <p className="mt-1 font-semibold">{t('ui.usage.used', { pct })}</p>
          <div className="mt-1.5"><Bar pct={pct} pace={pace} /></div>
          {five && paceLine(fiveHourPace(five, t, now), pct, pace)}
          <p className="mt-1 text-xs text-muted">
            {five && left ? t('ui.usage.resetsAt', { time: clock(five.resetsAt), left }) : t('ui.usage.restarted')}
          </p>
          {seven && (
            <>
              <p className="mt-3 text-xs font-semibold text-muted">{t('ui.usage.sevenDay')}</p>
              <p className="mt-1 font-semibold">{t('ui.usage.used', { pct: sevenPct })}</p>
              <div className="mt-1.5"><Bar pct={sevenPct} pace={sevenPace} /></div>
              {paceLine(sevenDayPace(seven, t, now), sevenPct, sevenPace)}
              <p className="mt-1 text-xs text-muted">{t('ui.usage.resetsOn', { time: day(seven.resetsAt) })}</p>
            </>
          )}
          <p className="mt-3 text-xs text-muted">{t('ui.usage.updated', { time: clock(usage.updatedAt) })}</p>
          {usage.detached && <p className="mt-2 text-xs text-waiting">{t('ui.usage.detachedHelp')}</p>}
        </div>
      )}
    </div>
  );
}
