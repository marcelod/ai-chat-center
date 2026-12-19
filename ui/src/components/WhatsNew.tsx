// "What's new" after an update (backlog idea 23): a discreet card in the list footer, and the changelog notes in
// the side panel.
import { useEffect, useRef, useState } from 'react';
import { entriesBetween, type ChangelogEntry } from '@shared/changelog';
import { useT } from '../i18n';
import { CloseIcon } from './icons';
import { MarkdownText } from './Markdown';
import { PanelMessage } from './SidePanel';

export function WhatsNewCard({ version, onOpen, onDismiss }: { version: string; onOpen: () => void; onDismiss: () => void }) {
  const t = useT();
  return (
    <div data-testid="whats-new-card" className="mx-2 mb-2 flex items-center gap-1 rounded-[10px] bg-field py-1 pl-3 pr-1 text-xs text-muted">
      <p className="min-w-0 flex-1">
        {t('ui.whatsNew.updated', { v: version })}
        {' · '}
        <button type="button" onClick={onOpen} className="font-semibold text-accent underline">
          {t('ui.whatsNew.see')}
        </button>
      </p>
      <button
        type="button"
        aria-label={t('ui.whatsNew.dismiss')}
        title={t('ui.whatsNew.dismiss')}
        onClick={onDismiss}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-line"
      >
        <CloseIcon width={14} height={14} />
      </button>
    </div>
  );
}

type ViewState = { status: 'loading' } | { status: 'error' } | { status: 'ok'; entries: ChangelogEntry[] };

/** The notes after `from` (exclusive; null: all) up to `to` (inclusive), newest first. */
export function ChangelogView({ load, from, to }: { load: () => Promise<ChangelogEntry[]>; from: string | null; to: string }) {
  const t = useT();
  const loadRef = useRef(load);
  loadRef.current = load;
  const [state, setState] = useState<ViewState>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    loadRef.current().then(
      (all) => alive && setState({ status: 'ok', entries: entriesBetween(Array.isArray(all) ? all : [], from, to) }),
      () => alive && setState({ status: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [from, to]);

  return (
    <div className="relative min-h-0 flex-1 overflow-auto">
      {state.status === 'loading' && <PanelMessage>{t('ui.panel.loading')}</PanelMessage>}
      {state.status === 'error' && <PanelMessage alert>{t('ui.whatsNew.loadFailed')}</PanelMessage>}
      {state.status === 'ok' && state.entries.length === 0 && <PanelMessage>{t('ui.whatsNew.empty')}</PanelMessage>}
      {state.status === 'ok' && state.entries.length > 0 && (
        <div data-testid="whats-new-notes" className="md break-words px-5 py-4 text-[15px] leading-relaxed">
          {state.entries.map((e) => (
            <section key={e.version}>
              <h3>{e.version}</h3>
              <MarkdownText text={e.body} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
