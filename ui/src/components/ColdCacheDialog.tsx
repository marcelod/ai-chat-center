import { useId, useRef } from 'react';
import type { Usage } from '@shared/types';
import { useLang, useT } from '../i18n';
import { formatTokens } from './ContextMeter';
import { useDialogKeys } from './useDialogKeys';

/**
 * The account's 5-hour usage now, as the usage meter shows it, or null when the app has none that is current
 * (no record, a window that already reset, or a record that stopped updating).
 */
export function fiveHourPct(usage: Usage | undefined, now: number): number | null {
  const five = usage?.fiveHour;
  if (!five || usage.detached || Date.parse(five.resetsAt) <= now) return null;
  return Math.round(five.usedPercentage);
}

/**
 * Asked before Resume of an ended conversation whose prompt cache has gone cold (backlog idea 26): resuming
 * processes its whole context again, which counts toward the usage limits.
 */
export function ColdCacheDialog({ tokens, usage, now = Date.now, onConfirm, onCancel }: {
  tokens: number;
  usage?: Usage;
  now?: () => number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useDialogKeys(box, onCancel);
  const pct = fiveHourPct(usage, now());
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        ref={box}
        data-testid="cold-cache-dialog"
        className="flex w-full max-w-md flex-col rounded-xl border border-line bg-surface p-4 text-ink shadow-lg"
      >
        <h3 id={titleId} className="mb-1 text-base font-semibold">
          {t('ui.coldCache.resumeTitle', { tokens: formatTokens(tokens, lang) })}
        </h3>
        <div id={bodyId}>
          <p className="text-sm text-muted">{t('ui.coldCache.resumeBody')}</p>
          {pct !== null && <p className="mt-2 text-sm font-semibold">{t('ui.coldCache.usage', { pct })}</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="min-h-11 rounded-lg px-4 text-sm hover:bg-field">
            {t('ui.coldCache.cancel')}
          </button>
          <button
            type="button"
            autoFocus
            data-cold-resume
            onClick={onConfirm}
            className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast"
          >
            {t('ui.coldCache.resumeAnyway')}
          </button>
        </div>
      </div>
    </div>
  );
}
