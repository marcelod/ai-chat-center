import { useEffect, useRef, useState } from 'react';
import type { Language } from '../api';
import { useLang, useT } from '../i18n';
import { GearIcon } from './icons';
import { saveGroupByProject, saveShowDiffs, useGroupByProject, useShowDiffs, useSystemNotificationsPref } from '../prefs';
import { notificationStatus, setNotificationsEnabled, type NotificationStatus } from '../notify';
import { readTheme, saveTheme, type Theme } from '../theme';

export function SettingsMenu({
  onLanguage,
  usageHint = false,
  version,
  onCleanup,
  onWhatsNew,
}: {
  onLanguage: (l: Language) => void;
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

  return (
    <div className="relative shrink-0" ref={root}>
      <button
        type="button"
        aria-label={t('ui.settings')}
        aria-expanded={open}
        onClick={() => {
          setNotifyStatus(notificationStatus());
          setOpen((o) => !o);
        }}
        className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field"
      >
        <GearIcon />
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-10 w-60 rounded-xl border border-line bg-surface p-3 shadow-lg">
          <label className="block text-xs font-semibold text-muted" htmlFor="acc-lang">
            {t('ui.language')}
          </label>
          <select
            id="acc-lang"
            value={lang}
            onChange={(e) => onLanguage(e.target.value as Language)}
            className="mt-1 h-11 w-full rounded-[10px] bg-field px-2 text-sm text-ink"
          >
            <option value="en">English</option>
            <option value="pt-BR">Português (Brasil)</option>
          </select>
          <label className="mt-3 block text-xs font-semibold text-muted" htmlFor="acc-theme">
            {t('ui.theme.label')}
          </label>
          <select
            id="acc-theme"
            value={theme}
            onChange={(e) => {
              const next = e.target.value as Theme;
              saveTheme(next);
              setTheme(next);
            }}
            className="mt-1 h-11 w-full rounded-[10px] bg-field px-2 text-sm text-ink"
          >
            <option value="system">{t('ui.theme.system')}</option>
            <option value="light">{t('ui.theme.light')}</option>
            <option value="dark">{t('ui.theme.dark')}</option>
            <option value="dracula">{t('ui.theme.dracula')}</option>
            <option value="terminal">{t('ui.theme.terminal')}</option>
            <option value="solarized-light">{t('ui.theme.solarizedLight')}</option>
            <option value="nord">{t('ui.theme.nord')}</option>
          </select>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={showDiffs} onChange={(e) => saveShowDiffs(e.target.checked)} className="h-4 w-4 accent-accent" />
            {t('ui.showDiffs')}
          </label>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={groupByProject} onChange={(e) => saveGroupByProject(e.target.checked)} className="h-4 w-4 accent-accent" />
            {t('ui.groupByProject')}
          </label>
          <label className={`mt-3 flex min-h-11 items-center gap-2 text-sm ${notifyStatus === 'unsupported' ? 'text-muted' : 'cursor-pointer'}`}>
            <input
              type="checkbox"
              checked={notifyOn}
              disabled={notifyStatus === 'unsupported'}
              aria-describedby="acc-notify-status"
              onChange={(e) => void setNotificationsEnabled(e.target.checked).finally(() => setNotifyStatus(notificationStatus()))}
              className="h-4 w-4 accent-accent"
            />
            {t('ui.notifications.enable')}
          </label>
          <p id="acc-notify-status" className="text-xs text-muted">
            {t(`ui.notifications.status.${notifyStatus}`)}
          </p>
          {onCleanup && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setOpen(false);
                onCleanup();
              }}
              className="mt-3 flex min-h-11 w-full items-center rounded-[10px] bg-field px-3 text-left text-sm hover:bg-line"
            >
              {t('ui.stopped.open')}
            </button>
          )}
          {version && (
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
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
          {usageHint && <p className="mt-3 rounded-[10px] bg-field p-2 text-xs text-muted">{t('ui.usage.hint')}</p>}
        </div>
      )}
    </div>
  );
}
