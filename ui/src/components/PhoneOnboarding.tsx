import { useEffect, useRef, useState } from 'react';
import * as api from '../api';
import type { PairAnswer } from '../api';
import { useT } from '../i18n';
import { deviceName, isIOS } from '../phone';

// The phone's first screen (spec 2026-12-13-phone-access, 2.4 and 3.6; author decision 1: the CA must be installed).
// It checks that the phone trusts this computer's certificate (the service worker registers only then) and shows
// the install steps until it does; then it moves to the computer's `.local` name when the phone resolves it, and
// pairs with the code from the QR (or a typed one), waiting for the computer to allow it.

type Step =
  | { kind: 'checking' }
  | { kind: 'untrusted' }
  | { kind: 'form'; note?: 'denied' | 'expired' | 'badCode' | 'locked' | 'failed' }
  | { kind: 'moving'; host: string }
  | { kind: 'waiting' };

export type OnboardingDeps = {
  /** Registers the service worker: the test of the installed CA. */
  trusted: () => Promise<boolean>;
  pair: (code: string, name: string) => Promise<PairAnswer>;
  status: (id: string, poll: string) => Promise<PairAnswer>;
  hello: () => Promise<{ host: string | null; port: number } | null>;
  reaches: (origin: string) => Promise<boolean>;
  /** Goes to another address (the `.local` one). */
  go: (url: string) => void;
  pollMs?: number;
};

const NOTE_OF: Partial<Record<PairAnswer['state'], 'denied' | 'expired' | 'badCode' | 'locked' | 'failed'>> = {
  denied: 'denied',
  expired: 'expired',
  'bad-code': 'badCode',
  locked: 'locked',
  failed: 'failed',
};

export function PhoneOnboarding({ pairCode, deps, onPaired }: { pairCode: string | null; deps: OnboardingDeps; onPaired: () => void }) {
  const t = useT();
  const [step, setStep] = useState<Step>({ kind: 'checking' });
  const [typed, setTyped] = useState('');
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const wait = async (id: string, poll: string) => {
    setStep({ kind: 'waiting' });
    for (;;) {
      await new Promise((r) => setTimeout(r, deps.pollMs ?? 1500));
      if (!alive.current) return;
      const s = await deps.status(id, poll);
      if (!alive.current) return;
      if (s.state === 'allowed') return onPaired();
      if (s.state !== 'pending') return setStep({ kind: 'form', note: NOTE_OF[s.state] ?? 'failed' });
    }
  };

  const pair = async (code: string) => {
    setStep({ kind: 'checking' });
    const r = await deps.pair(code, deviceName());
    if (!alive.current) return;
    if (r.state === 'allowed') return onPaired();
    if (r.state === 'pending') return wait(r.id, r.poll);
    setStep({ kind: 'form', note: NOTE_OF[r.state] ?? 'failed' });
  };

  useEffect(() => {
    void (async () => {
      if (!(await deps.trusted())) return alive.current && setStep({ kind: 'untrusted' });
      if (!pairCode) return alive.current && setStep({ kind: 'form' });
      // The stable address (spec 2.5): the device is paired on `<computer>.local` when the phone resolves it, so a
      // new IP address of the computer does not need a new pairing.
      const hello = await deps.hello();
      if (hello?.host && window.location.hostname !== hello.host) {
        const origin = `https://${hello.host}:${hello.port}`;
        if (await deps.reaches(origin)) {
          if (!alive.current) return;
          setStep({ kind: 'moving', host: hello.host });
          return deps.go(`${origin}/#phone-pair=${pairCode}`);
        }
      }
      if (alive.current) await pair(pairCode);
    })();
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ios = isIOS();
  return (
    <main className="flex min-h-full items-start justify-center overflow-y-auto p-4">
      <div data-testid="phone-onboarding" className="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-line bg-surface p-5 text-ink">
        <h1 className="font-display text-xl font-semibold">{t('ui.phone.onboard.title')}</h1>
        {step.kind === 'checking' && <p className="text-sm text-muted">{t('ui.phone.onboard.checking')}</p>}
        {step.kind === 'moving' && <p className="text-sm text-muted">{t('ui.phone.onboard.moving', { host: step.host })}</p>}
        {step.kind === 'untrusted' && (
          <>
            <p className="text-sm">{t('ui.phone.onboard.untrusted')}</p>
            <a
              href={ios ? '/ca.crt' : '/ca-download.crt'}
              download={ios ? undefined : 'ai-chat-center-ca.crt'}
              className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast"
            >
              {t('ui.phone.onboard.download')}
            </a>
            {(ios ? (['ios', 'android'] as const) : (['android', 'ios'] as const)).map((os, i) => (
                <details key={os} open={i === 0} className="rounded-xl border border-line p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">{t(`ui.phone.onboard.${os}.title`)}</summary>
                  <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-muted">
                    {[1, 2, 3, 4].map((n) => (
                      <li key={n}>{t(`ui.phone.onboard.${os}.${n}`)}</li>
                    ))}
                  </ol>
                </details>
            ))}
            <p className="text-xs text-muted">{t('ui.phone.onboard.fingerprintHint')}</p>
            <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold hover:bg-field">
              {t('ui.phone.onboard.retry')}
            </button>
          </>
        )}
        {step.kind === 'waiting' && (
          <p role="status" className="text-sm">
            {t('ui.phone.onboard.waiting')}
          </p>
        )}
        {step.kind === 'form' && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) void pair(typed.trim());
            }}
          >
            {step.note && (
              <p role="alert" className="text-sm text-danger">
                {t(`ui.phone.onboard.${step.note}`)}
              </p>
            )}
            <label htmlFor="acc-phone-code" className="text-sm font-semibold">
              {t('ui.phone.onboard.codeLabel')}
            </label>
            <input
              id="acc-phone-code"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={9}
              placeholder="ABCD-EFGH"
              className="min-h-11 rounded-lg border border-field-border bg-field px-3 font-mono text-lg tracking-widest"
            />
            <p className="text-xs text-muted">{t('ui.phone.onboard.codeHint')}</p>
            <button type="submit" disabled={!typed.trim()} className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast disabled:opacity-60">
              {t('ui.phone.onboard.submit')}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

/** The real dependencies. */
export const realOnboardingDeps = (trusted: () => Promise<boolean>): OnboardingDeps => ({
  trusted,
  pair: api.phonePair,
  status: api.phonePairStatus,
  hello: api.phoneHello,
  reaches: (origin) => api.phoneReaches(origin),
  go: (url) => window.location.replace(url),
});
