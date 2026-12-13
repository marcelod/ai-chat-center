import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Language } from '../api';
import { useLang, useT } from '../i18n';
import { GearIcon } from './icons';
import { saveGroupByProject, saveShowDiffs, useGroupByProject, useShowDiffs, useSystemNotificationsPref } from '../prefs';
import { notificationStatus, setNotificationsEnabled, type NotificationStatus } from '../notify';
import { readTheme, saveTheme, THEMES, type Theme } from '../theme';
import { openSceneSettings } from './SceneSettingsDialog';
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

type View = 'main' | 'theme' | 'language';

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
function NavRow({ icon, label, value, onOpen }: { icon: ReactNode; label: string; value?: string; onOpen: () => void }) {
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

export function SettingsMenu({
  onLanguage,
  usageHint = false,
  version,
  onCleanup,
  onWhatsNew,
  update,
  onPhone,
  phoneSettings,
}: {
  onLanguage: (l: Language) => void;
  /** Opens ⚙ → Phone (the computer only, spec 2026-12-13-phone-access). */
  onPhone?: () => void;
  /** On a paired phone: its notifications and "Forget this computer", in place of the browser notifications row. */
  phoneSettings?: ReactNode;
  /** A newer version than the one installed: the line under the version, with its Update button. */
  update?: HubUpdate;
  /** Opens the cleanup of stopped background sessions (absent: no button). */
  onCleanup?: () => void;
  /** No usage recorded: say how to turn it on. */
  usageHint?: boolean;
  /** Version of AI Chat Center running (the hub's). */
  version?: string;
  /** Opens the whole changelog in the side panel (absent: no link). */
  onWhatsNew?: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('main');
  const [theme, setTheme] = useState<Theme>(readTheme);
  const showDiffs = useShowDiffs();
  const groupByProject = useGroupByProject();
  const notifyPref = useSystemNotificationsPref();
  /** The browser permission can change in its own settings: read again whenever the menu opens. */
  const [notifyStatus, setNotifyStatus] = useState<NotificationStatus>(notificationStatus);
  const notifyOn = notifyPref && notifyStatus === 'granted';
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc goes back from a sub-view first, then closes the menu.
      setView((v) => {
        if (v === 'main') setOpen(false);
        return 'main';
      });
    };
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

  const pickTheme = (next: Theme) => {
    saveTheme(next);
    setTheme(next);
  };

  const subHeader = (title: string) => (
    <div className="mb-2 flex items-center gap-1">
      <button
        type="button"
        aria-label={t('ui.back')}
        onClick={() => setView('main')}
        className="flex h-9 w-9 items-center justify-center rounded-[9px] text-lg text-muted hover:bg-field"
      >
        ‹
      </button>
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
    </div>
  );

  return (
    <div className="relative shrink-0" ref={root}>
      <button
        type="button"
        aria-label={t('ui.settings')}
        aria-expanded={open}
        onClick={() => {
          setNotifyStatus(notificationStatus());
          setView('main');
          setOpen((o) => !o);
        }}
        className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field"
      >
        <GearIcon />
      </button>
      {open && (
        <div data-testid="settings-menu" className="absolute right-0 top-12 z-10 w-72 rounded-2xl border border-line bg-surface p-2 shadow-lg">
          {view === 'theme' && (
            <div className="p-1">
              {subHeader(t('ui.theme.label'))}
              <div role="group" aria-label={t('ui.theme.label')} className="grid grid-cols-2 gap-2">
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
          )}
          {view === 'language' && (
            <div className="p-1">
              {subHeader(t('ui.language'))}
              <div role="group" aria-label={t('ui.language')} className="flex flex-col gap-1">
                {LANGUAGES.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    aria-pressed={lang === l.value}
                    onClick={() => onLanguage(l.value)}
                    className="flex min-h-11 items-center justify-between rounded-[10px] px-3 text-left text-sm text-ink hover:bg-field aria-pressed:bg-selected aria-pressed:font-semibold"
                  >
                    {l.name}
                    {lang === l.value && <span aria-hidden="true">✓</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          {view === 'main' && (
            <>
              <NavRow
                icon={
                  <RowIcon tint="bg-selected text-accent">
                    <circle cx="12" cy="12" r="8" />
                    <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" />
                  </RowIcon>
                }
                label={t('ui.theme.label')}
                value={t(THEME_INFO[theme].key)}
                onOpen={() => setView('theme')}
              />
              <NavRow
                icon={
                  <RowIcon tint="bg-selected text-accent">
                    <circle cx="12" cy="12" r="8" />
                    <path d="M4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16" />
                  </RowIcon>
                }
                label={t('ui.language')}
                value={LANGUAGES.find((l) => l.value === lang)?.name}
                onOpen={() => setView('language')}
              />
              <NavRow
                icon={
                  <RowIcon tint="bg-selected text-accent">
                    <path d="M3 18l5-7 4 5 3-3 6 5" />
                    <circle cx="16" cy="7" r="2" />
                  </RowIcon>
                }
                label={t('ui.sceneSettings.open')}
                onOpen={() => {
                  setOpen(false);
                  openSceneSettings();
                }}
              />
              <div className="my-1 h-px bg-line" />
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
              {phoneSettings ?? (
                <>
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
                </>
              )}
              {onPhone && (
                <>
                  <div className="my-1 h-px bg-line" />
                  <NavRow
                    icon={
                      <RowIcon tint="bg-selected text-accent">
                        <rect x="7" y="3" width="10" height="18" rx="2" />
                        <path d="M11 18h2" />
                      </RowIcon>
                    }
                    label={t('ui.phone.open')}
                    onOpen={() => {
                      setOpen(false);
                      onPhone();
                    }}
                  />
                </>
              )}
              {onCleanup && (
                <>
                  <div className="my-1 h-px bg-line" />
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => {
                      setOpen(false);
                      onCleanup();
                    }}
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
                </>
              )}
              {version && (
                <div className="mt-1 flex items-center justify-between gap-2 border-t border-line px-2 pt-2 text-xs text-muted">
                  <p data-testid="app-version">{t('ui.version', { v: version })}</p>
                  {onWhatsNew && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onWhatsNew();
                      }}
                      className="font-semibold text-accent underline"
                    >
                      {t('ui.whatsNew.link')}
                    </button>
                  )}
                </div>
              )}
              {update && (
                <div data-testid="menu-new-version" className="px-2 pt-1 text-xs">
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
              {usageHint && <p className="mt-2 rounded-[10px] bg-field p-2 text-xs text-muted">{t('ui.usage.hint')}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
