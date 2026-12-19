// The Update buttons' shared parts (backlog idea 29 and the new version notice, spec 2026-12-10-new-version-notice):
// running one update, the lines of its answer, and the small panel that shows them.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { NewVersion, PluginUpdateResponse } from '@shared/types';
import { useT, type T } from '../i18n';
import { useNewVersionCard } from '../newVersion';
import { CloseIcon } from './icons';

/** Null: nothing to show; running; or the answer's lines (`failed`: shown as an alert). */
export type UpdateState = { running: true } | { lines: string[]; failed: boolean } | null;

/**
 * What an Update button says once the hub answered: the update, then what is left to reload. `sid`: the session the
 * button belongs to (its own reload is said apart); absent for the hub-wide button of the new version notice.
 */
export function updateLines(r: PluginUpdateResponse, t: T, sid?: string): string[] {
  const lines: string[] = [];
  if (r.outcome === 'updated') lines.push(r.to ? t('ui.chat.update.updated', { v: r.to }) : t('ui.chat.update.updatedNoVersion'));
  else if (r.outcome === 'up-to-date') lines.push(r.version ? t('ui.chat.update.upToDate', { v: r.version }) : t('ui.chat.update.upToDateNoVersion'));
  else if (r.outcome === 'folder') lines.push(t('ui.chat.update.folder'));
  else if (r.outcome === 'blocked') lines.push(t(`ui.chat.update.blocked.${r.reason}`));
  else lines.push(t('ui.chat.update.failed', { error: r.error }));
  if (r.hubSwap) lines.push(t('ui.chat.update.hubSwap'));
  if (sid === undefined) {
    if (r.reloaded.length) lines.push(t('ui.chat.update.reloadedSessions', { n: String(r.reloaded.length) }));
    if (r.manual.length) lines.push(t('ui.chat.update.manualSessions', { n: String(r.manual.length) }));
    return lines;
  }
  const otherReloaded = r.reloaded.filter((x) => x !== sid).length;
  const otherManual = r.manual.filter((x) => x !== sid).length;
  if (r.reloaded.includes(sid)) lines.push(t('ui.chat.update.thisReloaded'));
  if (r.manual.includes(sid)) lines.push(t('ui.chat.update.thisManual'));
  if (otherReloaded) lines.push(t('ui.chat.update.othersReloaded', { n: String(otherReloaded) }));
  if (otherManual) lines.push(t('ui.chat.update.othersManual', { n: String(otherManual) }));
  return lines;
}

/** The text for a request that did not get an answer (409 another update, 409 no install, network). */
function errorLine(e: unknown, t: T): string {
  const code = (e as { code?: unknown }).code;
  if (code === 'update-running') return t('ui.chat.update.alreadyRunning');
  if (code === 'no-install') return t('ui.chat.update.noInstall');
  return t('ui.chat.update.couldNotRun');
}

/** One update at a time from a button: its state, `run` (ignored while one runs) and `dismiss`. */
export function useUpdateRunner(onUpdate: (() => Promise<PluginUpdateResponse>) | undefined, sid?: string) {
  const t = useT();
  const [state, setState] = useState<UpdateState>(null);
  const running = useRef(false);
  const run = useCallback(async () => {
    if (!onUpdate || running.current) return;
    running.current = true;
    setState({ running: true });
    try {
      const r = await onUpdate();
      setState({ lines: updateLines(r, t, sid), failed: r.outcome === 'failed' || r.outcome === 'blocked' });
    } catch (e) {
      setState({ lines: [errorLine(e, t)], failed: true });
    } finally {
      running.current = false;
    }
  }, [onUpdate, sid, t]);
  const dismiss = useCallback(() => {
    if (!running.current) setState(null);
  }, []);
  return { state, running: state !== null && 'running' in state, run, dismiss };
}

const PLACEMENT = {
  /** Above the session bar, at its right end (the 0.9.12 per-session button). */
  'session-bar': 'absolute bottom-full right-0 z-20 mb-1 max-w-[min(22rem,90vw)] shadow-lg',
  /** Above the list footer, the width of the list (the new version card). */
  footer: 'absolute bottom-full left-2 right-2 z-20 mb-1 shadow-lg',
  /** In the flow (the ⚙ menu). */
  inline: 'mt-2',
} as const;

/** The progress, then the result of an update, with × once it has ended. */
export function UpdateStatusPanel({ state, onDismiss, placement, testId = 'plugin-update-status' }: { state: Exclude<UpdateState, null>; onDismiss: () => void; placement: keyof typeof PLACEMENT; testId?: string }) {
  const t = useT();
  const running = 'running' in state;
  return (
    <div
      data-testid={testId}
      role={!running && state.failed ? 'alert' : 'status'}
      className={`${PLACEMENT[placement]} flex items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink`}
    >
      <div className="min-w-0 flex-1 whitespace-pre-line break-words">{running ? `⏳ ${t('ui.chat.update.running')}` : state.lines.join('\n')}</div>
      {!running && (
        <button type="button" onClick={onDismiss} aria-label={t('ui.chat.update.dismiss')} className="-my-1 shrink-0 px-1 text-muted hover:text-ink">
          ×
        </button>
      )}
    </div>
  );
}

/**
 * The new version notice in the list footer (where "Updated to X" shows): "Version X available · Update", and × to
 * hide it until a newer version.
 */
export function NewVersionCard({ version, running, onUpdate, onDismiss }: { version: string; running: boolean; onUpdate: () => void; onDismiss: () => void }) {
  const t = useT();
  return (
    <div data-testid="new-version-card" className="mx-2 mb-2 flex items-center gap-1 rounded-[10px] bg-field py-1 pl-3 pr-1 text-xs text-muted">
      <p className="min-w-0 flex-1">
        {t('ui.newVersion.available', { v: version })}
        {' · '}
        <button
          type="button"
          data-testid="new-version-update"
          onClick={onUpdate}
          disabled={running}
          title={t('ui.newVersion.updateTitle', { v: version })}
          className="font-semibold text-accent underline disabled:opacity-60"
        >
          {t('ui.newVersion.update')}
        </button>
      </p>
      <button
        type="button"
        aria-label={t('ui.newVersion.dismiss')}
        title={t('ui.newVersion.dismiss')}
        onClick={onDismiss}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-line"
      >
        <CloseIcon width={14} height={14} />
      </button>
    </div>
  );
}

/**
 * The new version notice for the hub's `newVersion`: `footer(card)` is the list footer's slot, where a "What's new"
 * card given in `card` wins over the notice; `menu` is the ⚙ line. Both share one update, whose panel sits above
 * the footer (and in the open menu).
 */
export function useNewVersionNotice(newVersion: NewVersion | undefined, onUpdate: () => Promise<PluginUpdateResponse>) {
  const card = useNewVersionCard(newVersion);
  const update = useUpdateRunner(onUpdate);
  const run = () => void update.run();
  const footer = (whatsNewCard: ReactNode | null): ReactNode => {
    const shown = whatsNewCard ?? (card.card ? <NewVersionCard version={card.card.version} running={update.running} onUpdate={run} onDismiss={card.dismiss} /> : null);
    if (!shown && !update.state) return null;
    return (
      <div className="relative">
        {update.state && <UpdateStatusPanel state={update.state} onDismiss={update.dismiss} placement="footer" testId="new-version-status" />}
        {shown}
      </div>
    );
  };
  const menu = newVersion ? { version: newVersion.version, state: update.state, running: update.running, run, dismiss: update.dismiss } : undefined;
  return { footer, menu };
}
