import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import type { PhoneCode, PhoneDevice, PhoneRequest, PhoneState } from '../api';
import { useLang, useT } from '../i18n';
import { useDialogKeys } from './useDialogKeys';

// Phone access in ⚙ on the computer (spec 2026-12-13-phone-access, 3.6): the state, a QR and short code to pair a
// phone, the paired phones with Revoke, turning it off and resetting it, and the firewall help. Turning it on is
// only `/ai-chat-center:cc phone on` in a Claude session (never from the app).

export type PhoneActions = {
  load: () => Promise<PhoneState>;
  pairCode: () => Promise<PhoneCode>;
  revoke: (id: string) => Promise<unknown>;
  revokeAll: () => Promise<unknown>;
  off: () => Promise<unknown>;
  reset: () => Promise<unknown>;
};

/** A QR code drawn as one SVG path (black modules on white, with the quiet zone), made in the browser. */
export function QrCode({ text, label, size = 208 }: { text: string; label: string; size?: number }) {
  const { path, n } = useMemo(() => {
    const qr = encode(text, { ecc: 'M', border: 2 });
    let d = '';
    qr.data.forEach((row, y) => row.forEach((on, x) => (d += on ? `M${x} ${y}h1v1h-1z` : '')));
    return { path: d, n: qr.size };
  }, [text]);
  return (
    <svg role="img" aria-label={label} data-testid="phone-qr" width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className="rounded-lg">
      <rect width={n} height={n} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

function useCountdown(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  return until === null ? 0 : Math.max(0, until - now);
}

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function PairingPanel({ code, onAgain, onHide }: { code: PhoneCode; onAgain: () => void; onHide: () => void }) {
  const t = useT();
  const left = useCountdown(code.expiresAt);
  const address = new URL(code.url).origin;
  const short = `${code.short.slice(0, 4)}-${code.short.slice(4)}`;
  if (left === 0) {
    return (
      <div data-testid="phone-pairing" className="rounded-xl border border-line p-3 text-sm">
        <p className="text-muted">{t('ui.phone.pairing.expired')}</p>
        <button type="button" onClick={onAgain} className="mt-2 min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast">
          {t('ui.phone.pairing.again')}
        </button>
      </div>
    );
  }
  return (
    <div data-testid="phone-pairing" className="flex flex-col items-center gap-2 rounded-xl border border-line p-3 text-sm">
      <QrCode text={code.url} label={t('ui.phone.pairing.qr')} />
      <p className="text-center text-muted">{t('ui.phone.pairing.scan', { address })}</p>
      <p className="font-mono text-2xl font-semibold tracking-widest" aria-label={`${t('ui.phone.pairing.code')}: ${code.short.split('').join(' ')}`} data-testid="phone-short-code">
        {short}
      </p>
      <p className="text-center text-xs text-muted">{t('ui.phone.pairing.expires', { time: mmss(left) })}</p>
      <p className="text-center text-xs text-muted">{t('ui.phone.pairing.firstVisit')}</p>
      <div className="w-full">
        <p className="text-xs text-muted">{t('ui.phone.pairing.fingerprint')}</p>
        <p className="break-all font-mono text-[11px]" data-testid="phone-fingerprint">
          {code.fingerprint}
        </p>
      </div>
      <button type="button" onClick={onHide} className="min-h-11 rounded-lg px-3 text-sm text-muted hover:bg-field">
        {t('ui.phone.pairing.hide')}
      </button>
    </div>
  );
}

function DeviceRow({ d, onRevoke }: { d: PhoneDevice; onRevoke: () => void }) {
  const t = useT();
  const lang = useLang();
  const when = new Date(d.lastSeenAt).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' });
  const date = new Date(d.expiresAt).toLocaleDateString(lang, { dateStyle: 'medium' });
  return (
    <li className="flex items-start gap-2 border-t border-line py-2 first:border-t-0" data-testid="phone-device">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{d.name}</p>
        <p className="text-xs text-muted">{t('ui.phone.devices.lastSeen', { when, address: d.lastAddress })}</p>
        <p className="text-xs text-muted">
          {t('ui.phone.devices.expires', { date })}
          {d.push ? ` · ${t('ui.phone.devices.push')}` : ''}
        </p>
      </div>
      <button type="button" onClick={onRevoke} aria-label={t('ui.phone.devices.revokeAria', { name: d.name })} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-danger hover:bg-field">
        {t('ui.phone.devices.revoke')}
      </button>
    </li>
  );
}

function FirewallHelp({ s, windows }: { s: PhoneState; windows: boolean }) {
  const t = useT();
  const network = s.network ?? '192.168.1.0/24';
  return (
    <details className="rounded-xl border border-line p-3 text-xs text-muted">
      <summary className="cursor-pointer text-sm font-semibold text-ink">{t('ui.phone.firewall.title')}</summary>
      <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4">
        <li className="select-text break-words">{t('ui.phone.firewall.linux', { network, port: String(s.port) })}</li>
        <li>{t('ui.phone.firewall.mac')}</li>
        <li>
          {t('ui.phone.firewall.windows')}
          {windows ? ` ${t('ui.phone.windows')}` : ''}
        </li>
        <li>{t('ui.phone.firewall.router')}</li>
        <li>{t('ui.phone.firewall.dhcp')}</li>
      </ul>
    </details>
  );
}

/** ⚙ → Phone on the computer. */
export function PhoneSettingsDialog({ actions, onClose, windows = false }: { actions: PhoneActions; onClose: () => void; windows?: boolean }) {
  const t = useT();
  const lang = useLang();
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogKeys(box, onClose);
  const [s, setS] = useState<PhoneState | null>(null);
  const [code, setCode] = useState<PhoneCode | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    actions.load().then(setS, () => setFailed(true));
  }, [actions]);
  useEffect(() => {
    refresh();
    // While open: the state, the devices and their last use follow the hub.
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [refresh]);
  // The code is shown only while phone access is on.
  useEffect(() => {
    if (s && s.state !== 'on') setCode(null);
  }, [s]);
  const run = (fn: () => Promise<unknown>) => () => {
    setFailed(false);
    fn().then(refresh, () => setFailed(true));
  };
  const newCode = () => {
    setFailed(false);
    actions.pairCode().then(setCode, () => setFailed(true));
  };
  const stateText = !s
    ? ''
    : s.state === 'on'
      ? t('ui.phone.state.on', { port: String(s.port), network: s.network ?? '' })
      : s.state === 'error'
        ? t(`ui.phone.state.${s.error ?? 'failed'}`, { port: String(s.port) })
        : s.state === 'paused' && s.paused === 'left'
          ? t('ui.phone.state.pausedLeft')
          : t(`ui.phone.state.${s.state}`);
  // Shorter than /24: more than 254 other devices count as "the same network" (an office or campus network).
  const large = s && s.state !== 'off' && s.network && Number(s.network.split('/')[1]) < 24 ? s.network : null;
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={box}
        data-testid="phone-dialog"
        className="flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-surface p-4 text-ink shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-base font-semibold">
            {t('ui.phone.title')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('ui.phone.close')} className="flex h-11 w-11 items-center justify-center rounded-lg text-lg text-muted hover:bg-field">
            ×
          </button>
        </div>
        <p className="text-sm text-muted">{t('ui.phone.intro')}</p>
        {windows && <p className="text-xs font-semibold text-waiting-text">{t('ui.phone.windows')}</p>}
        {s && (
          <p data-testid="phone-state" className={`rounded-lg p-2 text-sm ${s.state === 'on' ? 'bg-field text-ink' : s.state === 'off' ? 'bg-field text-muted' : 'bg-warn-bg text-waiting-text'}`}>
            {stateText}
          </p>
        )}
        {large && (
          <p data-testid="phone-large-network" className="rounded-lg bg-warn-bg p-2 text-xs text-waiting-text">
            {t('ui.phone.largeNetwork', { network: large })}
          </p>
        )}
        {s?.lockouts.map((l) => (
          <p key={l.address} role="alert" className="text-xs text-danger">
            {t('ui.phone.lockout', { address: l.address, time: new Date(l.until).toLocaleTimeString(lang, { timeStyle: 'short' }) })}
          </p>
        ))}
        {s?.state === 'on' &&
          (code ? (
            <PairingPanel code={code} onAgain={newCode} onHide={() => setCode(null)} />
          ) : (
            <button type="button" onClick={newCode} className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast">
              {t('ui.phone.pair')}
            </button>
          ))}
        {failed && (
          <p role="alert" className="text-sm text-danger">
            {t('ui.phone.failed')}
          </p>
        )}
        {s && (
          <section aria-labelledby={`${titleId}-dev`}>
            <h3 id={`${titleId}-dev`} className="mb-1 text-sm font-semibold">
              {t('ui.phone.devices.title')}
            </h3>
            {s.devices.length === 0 ? (
              <p className="text-sm text-muted">{t('ui.phone.devices.empty')}</p>
            ) : (
              <ul>
                {s.devices.map((d) => (
                  <DeviceRow key={d.id} d={d} onRevoke={run(() => actions.revoke(d.id))} />
                ))}
              </ul>
            )}
            {s.devices.length > 1 && (
              <button type="button" onClick={run(actions.revokeAll)} className="mt-1 min-h-11 rounded-lg px-3 text-sm font-semibold text-danger hover:bg-field">
                {t('ui.phone.devices.revokeAll')}
              </button>
            )}
          </section>
        )}
        {s && s.state !== 'off' && <FirewallHelp s={s} windows={windows} />}
        {s && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
            {confirmReset ? (
              <div role="alertdialog" aria-label={t('ui.phone.reset')} className="flex flex-col gap-2">
                <p className="text-sm">{t('ui.phone.resetConfirm')}</p>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setConfirmReset(false)} className="min-h-11 rounded-lg px-4 text-sm hover:bg-field">
                    {t('ui.phone.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      setCode(null);
                      run(actions.reset)();
                    }}
                    className="min-h-11 rounded-lg bg-danger px-4 text-sm font-semibold text-white"
                  >
                    {t('ui.phone.resetYes')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button type="button" onClick={() => setConfirmReset(true)} className="min-h-11 rounded-lg px-3 text-sm text-muted hover:bg-field">
                  {t('ui.phone.reset')}
                </button>
                {s.state !== 'off' && (
                  <button type="button" onClick={run(actions.off)} className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold hover:bg-field">
                    {t('ui.phone.turnOff')}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** The first pairing of a phone, asked on the computer (author decision 4, 2026-12-13). */
export function PhoneRequestDialog({ request, onAnswer }: { request: PhoneRequest; onAnswer: (allow: boolean) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useDialogKeys(box, () => onAnswer(false));
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        ref={box}
        data-testid="phone-request"
        className="flex w-full max-w-md flex-col rounded-xl border border-line bg-surface p-4 text-ink shadow-lg"
      >
        <h3 id={titleId} className="mb-1 text-base font-semibold">
          {t('ui.phone.request.title')}
        </h3>
        <p id={bodyId} className="text-sm text-muted">
          {t('ui.phone.request.body', { name: request.name, address: request.address })}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => onAnswer(false)} className="min-h-11 rounded-lg px-4 text-sm hover:bg-field">
            {t('ui.phone.request.deny')}
          </button>
          <button type="button" onClick={() => onAnswer(true)} className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast">
            {t('ui.phone.request.allow')}
          </button>
        </div>
      </div>
    </div>
  );
}
