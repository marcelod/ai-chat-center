import { useEffect, useState } from 'react';
import * as api from '../api';
import { useT } from '../i18n';
import { pushSupported, setPush, type PushState } from '../phone';
import { RowIcon, SwitchRow } from './SettingsMenu';

/**
 * ⚙ on a paired phone (spec 2026-12-13-phone-access): Web Push with the app closed (author decision 6: through the
 * phone's push service, with the session name only) and "Forget this computer".
 */
type Deps = { me: typeof api.phoneMe; setPush: typeof setPush; forget: () => Promise<void>; supported: () => boolean };
/** One object for every render: the effect that reads the device runs once. */
const REAL: Deps = { me: () => api.phoneMe(), setPush, forget: () => api.phoneForget(), supported: pushSupported };

export function PhoneSettings({ deps = REAL }: { deps?: Deps }) {
  const t = useT();
  const [me, setMe] = useState<api.PhoneMe | null>(null);
  const [push, setPushState] = useState<PushState | 'failed'>('off');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let live = true;
    deps
      .me()
      .then((m) => {
        if (!live) return;
        setMe(m);
        setPushState(!deps.supported() || !m.vapidKey ? 'unsupported' : m.push ? 'on' : 'off');
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [deps]);
  const toggle = (on: boolean) => {
    setBusy(true);
    deps
      .setPush(on, me?.vapidKey)
      .then(setPushState, () => setPushState('failed'))
      .finally(() => setBusy(false));
  };
  const note = push === 'unsupported' ? 'ui.phone.push.unsupported' : push === 'denied' ? 'ui.phone.push.denied' : push === 'failed' ? 'ui.phone.push.failed' : 'ui.phone.push.hint';
  return (
    <>
      <SwitchRow
        icon={
          <RowIcon tint="bg-warn-bg text-waiting-text">
            <path d="M7 16v-5a5 5 0 0 1 10 0v5l1.5 1.5h-13z" />
            <path d="M10.5 20h3" />
          </RowIcon>
        }
        label={t('ui.phone.push.label')}
        on={push === 'on'}
        disabled={busy || push === 'unsupported'}
        describedBy="acc-phone-push"
        onChange={toggle}
      />
      <p id="acc-phone-push" className="px-2 pb-1 pl-[3.25rem] text-xs text-muted">
        {t(note)}
      </p>
      <div className="my-1 h-px bg-line" />
      {confirm ? (
        <div role="alertdialog" aria-label={t('ui.phone.forget')} className="flex flex-col gap-2 p-2">
          <p className="text-xs">{t('ui.phone.forgetConfirm')}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirm(false)} className="min-h-11 rounded-lg px-3 text-sm hover:bg-field">
              {t('ui.phone.cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                void deps.forget().catch(() => {});
              }}
              className="min-h-11 rounded-lg bg-danger px-3 text-sm font-semibold text-white"
            >
              {t('ui.phone.forgetYes')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm text-danger hover:bg-field">
          <RowIcon tint="bg-field text-danger">
            <rect x="7" y="3" width="10" height="18" rx="2" />
            <path d="M4 4l16 16" />
          </RowIcon>
          <span className="min-w-0 flex-1">{t('ui.phone.forget')}</span>
        </button>
      )}
    </>
  );
}
