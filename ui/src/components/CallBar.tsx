import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useT } from '../i18n';
import type { VoiceCall } from '../useVoiceCall';
import { MicIcon, MicOffIcon, PauseIcon, StopSquareIcon, WaveIcon } from './icons';

/** Minutes and seconds since the call started: "01:42" (hours only past one: "1:02:03"). */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

/** Four small bars that move while someone talks (still with reduced motion; the label says the same). */
function Bars({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={`call-wave flex h-4 shrink-0 items-center gap-[2px] ${className}`}>
      {[8, 14, 10, 16].map((h, i) => (
        <span key={i} className="block w-[3px] rounded-sm bg-current" style={{ height: h }} />
      ))}
    </span>
  );
}

const iconButton = 'flex h-10 w-11 shrink-0 items-center justify-center rounded-[10px] border bg-surface hover:bg-field';

/**
 * The composer's line during a call (spec 2026-12-22-voice-call-mode): how long it has been going, who is talking,
 * the words being heard, and the controls. A tap anywhere on it while Claude speaks interrupts, like Interrupt.
 */
export function CallBar({ call, now = Date.now }: { call: VoiceCall; now?: () => number }) {
  const t = useT();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const endButton = useRef<HTMLButtonElement>(null);
  // The call's controls take the keyboard focus from the message box (Esc ends it from anywhere).
  useEffect(() => {
    endButton.current?.focus();
  }, []);

  const { phase, muted, heard, asking } = call;
  const listening = phase === 'listening' && !muted;
  const label =
    phase === 'listening' ? t(muted ? 'ui.call.muted' : 'ui.call.listening') : t(`ui.call.${phase}`);
  const hint =
    phase === 'listening'
      ? t(muted ? 'ui.call.mutedHint' : asking ? 'ui.call.answerHint' : 'ui.call.listeningHint')
      : phase === 'speaking'
        ? t('ui.call.speakingHint')
        : phase === 'working'
          ? t('ui.call.workingHint')
          : '';
  const tone =
    phase === 'speaking' ? 'text-accent' : listening ? 'text-danger' : phase === 'working' ? 'text-busy-text' : 'text-muted';
  const words = heard.trim();
  const onBar = (e: MouseEvent<HTMLDivElement>) => {
    if (phase !== 'speaking' || (e.target as HTMLElement).closest('button')) return;
    call.interrupt();
  };

  return (
    <div
      data-testid="call-bar"
      role="group"
      aria-label={t('ui.call.badge', { time: elapsed(now() - call.startedAt) })}
      onClick={onBar}
      className={`flex min-h-12 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-accent/40 bg-accent/5 py-1 pl-3 pr-1 ${phase === 'speaking' ? 'cursor-pointer' : ''}`}
    >
      <span data-testid="call-badge" className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold tabular-nums text-accent-contrast">
        <WaveIcon width={14} height={14} />
        {t('ui.call.badge', { time: elapsed(now() - call.startedAt) })}
      </span>
      <span data-testid="call-state" role="status" className={`inline-flex shrink-0 items-center gap-2 text-sm font-semibold ${tone}`}>
        {(listening || phase === 'speaking') && <Bars className={tone} />}
        {label}
      </span>
      {hint && !words && <span className="hidden min-w-0 truncate text-[13px] text-muted md:inline">{hint}</span>}
      {words ? (
        <span data-testid="call-heard" title={words} className="order-last min-w-0 basis-full truncate text-sm text-ink sm:order-none sm:basis-0 sm:flex-1">
          “{words}”
        </span>
      ) : (
        <span className="hidden flex-1 sm:block" />
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {phase === 'speaking' && (
          <button
            type="button"
            data-testid="call-interrupt"
            onClick={call.interrupt}
            title={t('ui.call.interruptTitle')}
            aria-label={t('ui.call.interrupt')}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] border border-field-border bg-surface px-2.5 text-[13px] font-semibold text-ink hover:bg-field sm:px-3"
          >
            <PauseIcon width={16} height={16} />
            <span className="hidden sm:inline">{t('ui.call.interrupt')}</span>
          </button>
        )}
        <button
          type="button"
          data-testid="call-mute"
          onClick={call.toggleMute}
          aria-pressed={muted}
          title={t(muted ? 'ui.call.unmute' : 'ui.call.mute')}
          aria-label={t('ui.call.mute')}
          className={`${iconButton} ${muted ? 'border-danger text-danger' : 'border-field-border text-muted hover:text-ink'}`}
        >
          {muted ? <MicOffIcon /> : <MicIcon />}
        </button>
        <button
          ref={endButton}
          type="button"
          data-testid="call-end"
          onClick={call.end}
          title={t('ui.call.endTitle')}
          aria-label={t('ui.call.endTitle')}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] bg-danger px-3 text-[13px] font-bold text-accent-contrast hover:opacity-90"
        >
          <StopSquareIcon width={16} height={16} />
          <span className="hidden sm:inline">{t('ui.call.end')}</span>
        </button>
      </div>
    </div>
  );
}
