import { useEffect, useRef, useState } from 'react';
import type { StoppedBackground } from '@shared/types';
import { useT } from '../i18n';
import { Dialog, btnDanger, btnPrimary, btnSecondary } from './Dialog';

// Clean up the background sessions Claude Code still lists but that no longer run (spec
// 2026-11-26-stop-respawn-rm): pick some, confirm in the dialog (never window.confirm), and the hub runs
// `claude rm <id>` for each, one after the other.

type Props = {
  load: () => Promise<StoppedBackground[]>;
  /** Removes one (`claude rm`); rejects with ApiError (code `claude-failed` when claude refused). */
  remove: (bgId: string) => Promise<void>;
  onClose: () => void;
};

type Failure = { bgId: string; text: string };

export function StoppedSessionsDialog({ load, remove, onClose }: Props) {
  const t = useT();
  const [list, setList] = useState<StoppedBackground[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<Failure[]>([]);
  const closeButton = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  /** The confirm row is going away (removed or Back): its focused button with it, so focus goes to Close. */
  const refocus = useRef(false);

  useEffect(() => {
    let live = true;
    load()
      .then((l) => live && setList(l))
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, [load]);
  useEffect(() => {
    closeButton.current?.focus();
  }, []);
  // Without this the focus falls to the page and Escape (handled by the dialog) no longer closes it.
  useEffect(() => {
    if (confirming || busy || !refocus.current) return;
    refocus.current = false;
    closeButton.current?.focus();
  }, [confirming, busy]);

  const toggle = (id: string) =>
    setChosen((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const all = list !== null && list.length > 0 && list.every((s) => chosen.has(s.bgId));

  const run = async () => {
    if (busy || !list) return;
    setBusy(true);
    setFailures([]);
    const failed: Failure[] = [];
    const removed = new Set<string>();
    for (const id of [...chosen]) {
      try {
        await remove(id);
        removed.add(id);
      } catch {
        // claude's own words stay in the hub log (they may hold paths).
        failed.push({ bgId: id, text: t('ui.stopped.failed', { name: id }) });
      }
    }
    setList((l) => (l ?? []).filter((s) => !removed.has(s.bgId)));
    setChosen(new Set(failed.map((f) => f.bgId)));
    setFailures(failed);
    refocus.current = true;
    setConfirming(false);
    setBusy(false);
  };

  return (
    <Dialog
      title={t('ui.stopped.title')}
      subtitle={t('ui.stopped.body')}
      onClose={onClose}
      closable={!busy}
      busy={busy}
      boxRef={box}
      footer={
        confirming ? (
          <>
            <button
              type="button"
              onClick={() => {
                refocus.current = true;
                setConfirming(false);
              }}
              disabled={busy}
              className={btnSecondary}
            >
              {t('ui.stopped.confirmBack')}
            </button>
            <button type="button" autoFocus onClick={() => void run()} disabled={busy} className={btnDanger}>
              {busy ? t('ui.stopped.removing') : t('ui.stopped.confirmYes')}
            </button>
          </>
        ) : (
          <>
            <button type="button" ref={closeButton} onClick={onClose} disabled={busy} className={btnSecondary}>
              {t('ui.stopped.close')}
            </button>
            {list && list.length > 0 && (
              <button type="button" onClick={() => setConfirming(true)} disabled={chosen.size === 0 || busy} className={btnPrimary}>
                {t('ui.stopped.remove', { n: chosen.size })}
              </button>
            )}
          </>
        )
      }
    >
      {loadError && (
        <p role="alert" className="text-sm text-danger">
          {t('ui.stopped.loadFailed')}
        </p>
      )}
      {!loadError && list === null && <p className="text-sm text-muted">{t('ui.stopped.loading')}</p>}
      {list && list.length === 0 && <p className="text-sm text-muted">{t('ui.stopped.empty')}</p>}
      {list && list.length > 0 && (
        <div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 border-b border-line text-sm font-semibold">
            <input
              type="checkbox"
              checked={all}
              disabled={busy || confirming}
              onChange={() => setChosen(all ? new Set() : new Set(list.map((s) => s.bgId)))}
              className="h-4 w-4 accent-accent"
            />
            {t('ui.stopped.selectAll')}
          </label>
          <ul className="py-1">
            {list.map((s) => (
              <li key={s.bgId}>
                <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg px-1 py-1.5 hover:bg-field">
                  <input
                    type="checkbox"
                    checked={chosen.has(s.bgId)}
                    disabled={busy || confirming}
                    onChange={() => toggle(s.bgId)}
                    className="mt-1 h-4 w-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{s.name || t('ui.stopped.unnamed')}</span>
                    <span className="block truncate font-mono text-xs text-muted">
                      {s.bgId}
                      {s.state ? ` · ${s.state}` : ''} · {s.cwd}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {failures.length > 0 && (
        <div role="alert" className="space-y-1 text-sm text-danger">
          {failures.map((f) => (
            <p key={f.bgId} className="break-words">
              {f.text}
            </p>
          ))}
        </div>
      )}
      {confirming && (
        <p className="rounded-lg bg-field p-3 text-sm font-semibold text-waiting-text">
          {chosen.size === 1 ? t('ui.stopped.confirmOne') : t('ui.stopped.confirm', { n: chosen.size })}
        </p>
      )}
    </Dialog>
  );
}
