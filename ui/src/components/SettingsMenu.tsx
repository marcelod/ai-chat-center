import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Language } from '../api';
import { useLang, useT } from '../i18n';
import { BackIcon, CloseIcon } from './icons';
import { saveGroupByProject, saveShowDiffs, useGroupByProject, useShowDiffs, useSystemNotificationsPref } from '../prefs';
import { notificationStatus, setNotificationsEnabled, type NotificationStatus } from '../notify';
import { readTheme, saveTheme, THEMES, type Theme } from '../theme';
import { SceneSettingsFields } from './SceneSettingsDialog';
import { UpdateStatusPanel, type UpdateState } from './PluginUpdate';

/** The new version notice in the menu (spec 2026-12-10-new-version-notice): never hidden, unlike the footer card. */
export type HubUpdate = { version: string; state: UpdateState; running: boolean; run: () => void; dismiss: () => void };

/** The name key of each theme, and the colours of its swatch: page, surface and accent (from index.css). */
const THEME_INFO: Record<Theme, { key: string; page: string; surface: string; accent: string }> = {
  system: { key: 'ui.theme.system', page: '#f4f5f7', surface: '#171a21', accent: '#3b5bdb' },
  light: { key: 'ui.theme.light', page: '#f4f5f7', surface: '#ffffff', accent: '#3b5bdb' },
  dark: { key: 'ui.theme.dark', page: '#0e1015', surface: '#171a21', accent: '#7b93ff' },
  dracula: { key: 'ui.theme.dracula', page: '#21222c', surface: '#282a36', accent: '#bd93f9' },
  terminal: { key: 'ui.theme.terminal', page: '#000000', surface: '#050a06', accent: '#7dff9f' },
  'solarized-light': { key: 'ui.theme.solarizedLight', page: '#eee8d5', surface: '#fdf6e3', accent: '#1f6aa5' },
  nord: { key: 'ui.theme.nord', page: '#2e3440', surface: '#3b4252', accent: '#8fc7d6' },
};

const LANGUAGES: { value: Language; name: string }[] = [
  { value: 'en', name: 'English' },
  { value: 'pt-BR', name: 'Português (Brasil)' },
];

/** A tinted square with a line icon, at the start of each settings row. */
export function RowIcon({ tint, children }: { tint: string; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${tint}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

/** A setting turned on and off: the whole row is the switch. */
export function SwitchRow({
  icon,
  label,
  on,
  disabled = false,
  describedBy,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  disabled?: boolean;
  describedBy?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm text-ink hover:bg-field disabled:text-muted disabled:hover:bg-transparent"
    >
      {icon}
      <span className="min-w-0 flex-1">{label}</span>
      <span aria-hidden="true" className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-field-border'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

/** A row that opens another view, showing the current value. */
export function NavRow({ icon, label, value, onOpen }: { icon: ReactNode; label: string; value?: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={value ? `${label}, ${value}` : label} className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm text-ink hover:bg-field">
      {icon}
      <span className="min-w-0 flex-1">{label}</span>
      {value && <span className="truncate text-muted">{value}</span>}
      <span aria-hidden="true" className="text-muted">
        ›
      </span>
    </button>
  );
}

/** One block of the page: a small title over a card. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <h3 id={id} className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">
        {title}
      </h3>
      <div className="rounded-xl border border-line bg-surface p-2">{children}</div>
    </section>
  );
}

/**
 * Settings as a page in the main area, like the overview and the schedules (design round 0.11.0, spec
 * 2026-12-14-design-round, P6): Appearance (theme previews, language, the scene settings), Conversations,
 * Notifications, Sessions and About. Escape closes it, unless it belongs to a field, a menu or a dialog.
 */
export function SettingsPage({
  onLanguage,
  onClose,
  usageHint = false,
  version,
  onCleanup,
  onWhatsNew,
  update,
}: {
  onLanguage: (l: Language) => void;
  onClose: () => void;
  /** A newer version than the one installed: the line under the version, with its Update button. */
  update?: HubUpdate;
  /** Opens the cleanup of stopped background sessions (absent: no row). */
  onCleanup?: () => void;
  /** No usage recorded: say how to turn it on. */
  usageHint?: boolean;
  /** Version of AI Chat Center running (the hub's). */
  version?: string;
  /** Opens the whole changelog in the side panel (absent: no button). */
  onWhatsNew?: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const heading = useRef<HTMLHeadingElement>(null);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const showDiffs = useShowDiffs();
  const groupByProject = useGroupByProject();
  const notifyPref = useSystemNotificationsPref();
  /** The browser permission can change in its own settings: read again whenever the page opens. */
  const [notifyStatus, setNotifyStatus] = useState<NotificationStatus>(notificationStatus);
  const notifyOn = notifyPref && notifyStatus === 'granted';

  useEffect(() => {
    heading.current?.focus();
  }, []);
  // Esc closes the page, before the other Esc handlers (capture), unless it belongs to a field, a menu or a dialog.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [role="menu"], [role="dialog"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const pickTheme = (next: Theme) => {
    saveTheme(next);
    setTheme(next);
  };

  return (
    <section data-testid="settings" aria-labelledby="settings-title" className="@container flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-5 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} aria-label={t('ui.settingsPage.back')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:hidden">
            <BackIcon width={20} height={20} />
          </button>
          <h2 id="settings-title" ref={heading} tabIndex={-1} className="min-w-0 flex-1 font-display text-lg font-bold outline-none md:text-[22px]">
            {t('ui.settings')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ui.settingsPage.close')}
            title={t('ui.settingsPage.close')}
            className="hidden h-11 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:flex"
          >
            <CloseIcon width={20} height={20} />
          </button>
        </div>

        <div className="grid items-start gap-5 @3xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <Section id="settings-appearance" title={t('ui.settingsPage.appearance')}>
              <div className="p-2">
                <p id="settings-theme" className="mb-2 text-sm text-ink">
                  {t('ui.theme.label')}
                </p>
                <div role="group" aria-labelledby="settings-theme" className="grid grid-cols-2 gap-2 @md:grid-cols-4">
                  {THEMES.map((th) => {
                    const info = THEME_INFO[th];
                    const on = th === theme;
                    return (
                      <button
                        key={th}
                        type="button"
                        aria-pressed={on}
                        onClick={() => pickTheme(th)}
                        className={`flex flex-col gap-1.5 rounded-xl border p-1.5 text-left text-xs text-ink hover:bg-field ${on ? 'border-accent ring-2 ring-accent/40' : 'border-line'}`}
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-10 items-end gap-1 overflow-hidden rounded-lg border border-line p-1.5"
                          style={{
                            background: th === 'system' ? `linear-gradient(135deg, ${info.page} 50%, ${info.surface} 50%)` : info.page,
                          }}
                        >
                          {th !== 'system' && <span className="h-4 flex-1 rounded" style={{ background: info.surface }} />}
                          <span className="h-4 w-4 rounded-full" style={{ background: info.accent }} />
                        </span>
                        <span className="px-0.5">{t(info.key)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="my-1 h-px bg-line" />
              <div className="flex flex-wrap items-center gap-2 p-2">
                <p id="settings-language" className="min-w-0 flex-1 text-sm text-ink">
                  {t('ui.language')}
                </p>
                <div role="group" aria-labelledby="settings-language" className="flex rounded-xl border border-field-border bg-field p-[3px]">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.value}
                      type="button"
                      aria-pressed={lang === l.value}
                      onClick={() => onLanguage(l.value)}
                      className="min-h-9 rounded-[9px] px-3 text-sm text-muted aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-sm"
                    >
                      {l.name}
                    </button>
                  ))}
                </div>
              </div>
            </Section>

            <Section id="settings-scenes" title={t('ui.settingsPage.scenes')}>
              <div className="p-2">
                <SceneSettingsFields />
                <p className="mt-4 text-xs text-muted">{t('ui.settingsPage.scenesHint')}</p>
              </div>
            </Section>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <Section id="settings-conversations" title={t('ui.settingsPage.conversations')}>
              <SwitchRow
                icon={
                  <RowIcon tint="bg-field text-ok">
                    <path d="M12 6v12M6 12h12" />
                  </RowIcon>
                }
                label={t('ui.showDiffs')}
                on={showDiffs}
                onChange={saveShowDiffs}
              />
              <SwitchRow
                icon={
                  <RowIcon tint="bg-busy-bg text-busy-text">
                    <path d="M4 7h6l2 2h8v9H4z" />
                  </RowIcon>
                }
                label={t('ui.groupByProject')}
                on={groupByProject}
                onChange={saveGroupByProject}
              />
            </Section>

            <Section id="settings-notifications" title={t('ui.settingsPage.notifications')}>
              <SwitchRow
                icon={
                  <RowIcon tint="bg-warn-bg text-waiting-text">
                    <path d="M7 16v-5a5 5 0 0 1 10 0v5l1.5 1.5h-13z" />
                    <path d="M10.5 20h3" />
                  </RowIcon>
                }
                label={t('ui.notifications.enable')}
                on={notifyOn}
                disabled={notifyStatus === 'unsupported'}
                describedBy="acc-notify-status"
                onChange={(on) => void setNotificationsEnabled(on).finally(() => setNotifyStatus(notificationStatus()))}
              />
              <p id="acc-notify-status" className="px-2 pb-1 pl-[3.25rem] text-xs text-muted">
                {t(`ui.notifications.status.${notifyStatus}`)}
              </p>
            </Section>

            {onCleanup && (
              <Section id="settings-sessions" title={t('ui.settingsPage.sessions')}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={onCleanup}
                  className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm text-ink hover:bg-field"
                >
                  <RowIcon tint="bg-field text-muted">
                    <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
                  </RowIcon>
                  <span className="min-w-0 flex-1">{t('ui.stopped.open')}</span>
                  <span aria-hidden="true" className="text-muted">
                    ›
                  </span>
                </button>
              </Section>
            )}

            {(version || update || usageHint) && (
              <Section id="settings-about" title={t('ui.settingsPage.about')}>
                {version && (
                  <div className="flex flex-wrap items-center gap-2 p-2">
                    <p data-testid="app-version" className="min-w-0 flex-1 text-sm text-ink">
                      {t('ui.version', { v: version })}
                    </p>
                    {onWhatsNew && (
                      <button type="button" onClick={onWhatsNew} className="min-h-9 rounded-[10px] border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-field">
                        {t('ui.whatsNew.link')}
                      </button>
                    )}
                  </div>
                )}
                {update && (
                  <div data-testid="menu-new-version" className="px-2 pb-2 text-xs">
                    <p className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-waiting-text">{t('ui.newVersion.menu', { v: update.version })}</span>
                      <button
                        type="button"
                        data-testid="menu-new-version-update"
                        onClick={update.run}
                        disabled={update.running}
                        title={t('ui.newVersion.updateTitle', { v: update.version })}
                        className="font-semibold text-accent underline disabled:opacity-60"
                      >
                        {t('ui.newVersion.update')}
                      </button>
                    </p>
                  </div>
                )}
                {update?.state && <UpdateStatusPanel state={update.state} onDismiss={update.dismiss} placement="inline" testId="menu-update-status" />}
                {usageHint && <p className="m-2 rounded-[10px] bg-field p-2 text-xs text-muted">{t('ui.usage.hint')}</p>}
              </Section>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
