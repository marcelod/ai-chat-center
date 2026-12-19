import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PluginOptions, UsageState } from '@shared/types';
import type { ConfigPatch, UiConfig } from '../api';
import { useT } from '../i18n';
import { CopyCommand } from './CopyCommand';
import { RowIcon, SwitchRow } from './SettingsRows';

/** Where the Plugin section reads and saves the `/cc` options (App passes the hub's GET and PUT /api/config). */
export type PluginSource = { load: () => Promise<UiConfig>; save: (patch: ConfigPatch) => Promise<UiConfig> };

const CMD = '/ai-chat-center:cc';
const CHIP: Record<UsageState, string> = {
  on: 'bg-ok/15 text-ok',
  off: 'bg-field text-muted',
  unknown: 'bg-waiting/15 text-waiting-text',
};

function StateChip({ state }: { state: UsageState }) {
  const t = useT();
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHIP[state]}`}>{t(`ui.pluginOptions.state.${state}`)}</span>;
}

/** A line under a row, aligned with its label. */
function Help({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="px-2 pb-1 pl-[3.25rem] text-xs text-muted">
      {children}
    </p>
  );
}

/** An option only a command typed in a session changes: its state, one line on what it does and the command. */
function ViewRow({ name, icon, label, state, help, note, command }: { name: string; icon: ReactNode; label: string; state: UsageState; help: string; note?: string; command: string }) {
  const t = useT();
  return (
    <div role="group" aria-labelledby={`plugin-${name}-label`} data-testid={`plugin-${name}`} className="pb-1">
      <div className="flex min-h-12 items-center gap-3 px-2 text-sm text-ink">
        {icon}
        <span id={`plugin-${name}-label`} className="min-w-0 flex-1">
          {label}
        </span>
        <StateChip state={state} />
      </div>
      <Help>{help}</Help>
      {note && <Help>{note}</Help>}
      <div className="px-2 pb-1 pl-[3.25rem] text-xs text-ink">
        <CopyCommand cmd={command} title={t('ui.pluginOptions.commandTitle')} bullet={false} testId={`plugin-${name}-command`} />
      </div>
    </div>
  );
}

const onOff = (on: boolean): UsageState => (on ? 'on' : 'off');

/**
 * Settings → Plugin (backlog item of 2026-12-15, author's decision): the `/ai-chat-center:cc` options. `window` and
 * `updates` are switches; `answers`, `terminal` and `usage` show their state and the command to type in a session,
 * because they give the app more power. `/cc` typed in a terminal changes them behind the app's back, so the
 * options are read again whenever the window comes back to the front.
 */
export function PluginSettings({ source }: { source: PluginSource }) {
  const t = useT();
  const [opts, setOpts] = useState<PluginOptions | null>(null);
  const [platform, setPlatform] = useState<string | undefined>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  /** A load that started before a save must not undo what the save shows. */
  const seq = useRef(0);
  /** One save at a time, checked synchronously: two clicks in the same tick must not race on config.json. */
  const busy = useRef(false);

  const apply = useCallback((c: UiConfig) => {
    if (!c.plugin) throw new Error('no plugin options');
    setOpts(c.plugin);
    setPlatform(c.platform);
    setLoadFailed(false);
  }, []);

  const load = useCallback(() => {
    const n = ++seq.current;
    sourceRef.current
      .load()
      .then((c) => {
        if (n === seq.current) apply(c);
      })
      .catch(() => {
        if (n === seq.current) setLoadFailed(true);
      });
  }, [apply]);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      seq.current++;
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const change = (key: 'window' | 'updates', on: boolean) => {
    if (!opts || busy.current) return;
    busy.current = true;
    const before = opts;
    const n = ++seq.current;
    setOpts({ ...opts, [key]: on });
    setSaving(true);
    setSaveFailed(false);
    sourceRef.current
      .save(key === 'window' ? { openWindow: on } : { checkUpdates: on })
      .then((c) => {
        if (n === seq.current) apply(c);
      })
      .catch(() => {
        if (n !== seq.current) return;
        setOpts(before);
        setSaveFailed(true);
        load(); // the lock may have changed (409): show what the hub says now
      })
      .finally(() => {
        busy.current = false;
        setSaving(false);
      });
  };

  if (!opts) {
    return loadFailed ? <p className="p-2 text-xs text-danger">{t('ui.pluginOptions.loadFailed')}</p> : null;
  }

  return (
    <div data-testid="plugin-options">
      <SwitchRow
        icon={
          <RowIcon tint="bg-field text-accent">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 9h18" />
          </RowIcon>
        }
        label={t('ui.pluginOptions.window')}
        on={opts.window}
        disabled={saving}
        describedBy="plugin-window-help"
        onChange={(on) => change('window', on)}
      />
      <Help id="plugin-window-help">{t('ui.pluginOptions.windowHelp')}</Help>
      <SwitchRow
        icon={
          <RowIcon tint="bg-busy-bg text-busy-text">
            <path d="M12 4v11M7 10l5 5 5-5" />
            <path d="M5 20h14" />
          </RowIcon>
        }
        label={t('ui.pluginOptions.updates')}
        on={opts.updates}
        disabled={saving || opts.updatesLocked}
        describedBy="plugin-updates-help"
        onChange={(on) => change('updates', on)}
      />
      <Help id="plugin-updates-help">{opts.updatesLocked ? t('ui.pluginOptions.updatesLocked') : t('ui.pluginOptions.updatesHelp')}</Help>
      {saveFailed && (
        <p role="alert" className="px-2 pb-1 pl-[3.25rem] text-xs text-danger">
          {t('ui.pluginOptions.saveFailed')}
        </p>
      )}
      <div className="my-1 h-px bg-line" />
      <ViewRow
        name="answers"
        icon={
          <RowIcon tint="bg-warn-bg text-waiting-text">
            <path d="M9 9a3 3 0 1 1 4 2.8c-.6.3-1 .9-1 1.6V14" />
            <path d="M12 18h.01" />
          </RowIcon>
        }
        label={t('ui.pluginOptions.answers')}
        state={onOff(opts.answers)}
        help={t('ui.pluginOptions.answersHelp')}
        command={`${CMD} answers ${opts.answers ? 'off' : 'on'}`}
      />
      <ViewRow
        name="terminal"
        icon={
          <RowIcon tint="bg-field text-ink">
            <path d="M5 8l4 4-4 4M11 16h8" />
          </RowIcon>
        }
        label={t('ui.pluginOptions.terminal')}
        state={onOff(opts.terminal)}
        help={t('ui.pluginOptions.terminalHelp')}
        note={platform === 'win32' ? t('ui.pluginOptions.terminalWindows') : undefined}
        command={`${CMD} terminal ${opts.terminal ? 'off' : 'on'}`}
      />
      <ViewRow
        name="usage"
        icon={
          <RowIcon tint="bg-field text-ok">
            <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
          </RowIcon>
        }
        label={t('ui.pluginOptions.usage')}
        state={opts.usage}
        help={t('ui.pluginOptions.usageHelp')}
        note={opts.usage === 'unknown' ? t('ui.pluginOptions.usageUnknown') : undefined}
        command={`${CMD} usage ${opts.usage === 'on' ? 'off' : 'on'}`}
      />
      <p className="m-2 rounded-[10px] bg-field p-2 text-xs text-muted">{t('ui.pluginOptions.terminalOnly')}</p>
    </div>
  );
}
