import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { PhoneOnboarding, type OnboardingDeps } from './PhoneOnboarding';
import { deviceName } from '../phone';

const CODE = 'c'.repeat(64);

function deps(o: Partial<OnboardingDeps> = {}): OnboardingDeps {
  return {
    trusted: vi.fn(async () => true),
    pair: vi.fn(async () => ({ state: 'pending' as const, id: 'i', poll: 'p' })),
    status: vi.fn(async () => ({ state: 'allowed' as const })),
    hello: vi.fn(async () => ({ host: null, port: 7800 })),
    reaches: vi.fn(async () => false),
    go: vi.fn(),
    pollMs: 1,
    ...o,
  };
}

const show = (d: OnboardingDeps, code: string | null, onPaired = vi.fn()) =>
  render(
    <LangProvider lang="en">
      <PhoneOnboarding pairCode={code} deps={d} onPaired={onPaired} />
    </LangProvider>,
  );

describe('phone onboarding', () => {
  it('without the CA installed: the install steps and the download, never the pairing form', async () => {
    const d = deps({ trusted: vi.fn(async () => false) });
    show(d, CODE);
    expect(await screen.findByText(/does not trust this computer's certificate yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download the certificate' })).toHaveAttribute('href', '/ca-download.crt');
    expect(screen.getByText(/Encryption and credentials/)).toBeInTheDocument();
    expect(screen.getByText(/Certificate Trust Settings/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Code shown on the computer')).not.toBeInTheDocument();
    expect(d.pair).not.toHaveBeenCalled();
  });

  it('with the code from the QR: pairs, waits for the computer, and is in once allowed', async () => {
    const onPaired = vi.fn();
    const status = vi.fn().mockResolvedValueOnce({ state: 'pending' }).mockResolvedValueOnce({ state: 'allowed' });
    const d = deps({ status });
    show(d, CODE, onPaired);
    await vi.waitFor(() => expect(onPaired).toHaveBeenCalled());
    expect(d.pair).toHaveBeenCalledWith(CODE, expect.any(String));
    expect(status).toHaveBeenCalledWith('i', 'p');
  });

  it('moves to the .local name first when the phone reaches it', async () => {
    const d = deps({ hello: vi.fn(async () => ({ host: 'mybox.local', port: 7800 })), reaches: vi.fn(async () => true) });
    show(d, CODE);
    await vi.waitFor(() => expect(d.go).toHaveBeenCalledWith(`https://mybox.local:7800/#phone-pair=${CODE}`));
    expect(d.pair).not.toHaveBeenCalled();
    expect(screen.getByText('Moving to mybox.local…')).toBeInTheDocument();
  });

  it('stays on the address when .local does not answer', async () => {
    const d = deps({ hello: vi.fn(async () => ({ host: 'mybox.local', port: 7800 })), reaches: vi.fn(async () => false), status: vi.fn(async () => ({ state: 'denied' as const })) });
    show(d, CODE);
    expect(await screen.findByText('The computer did not allow this phone.')).toBeInTheDocument();
    expect(d.go).not.toHaveBeenCalled();
  });

  it('without a code: the short code form; a wrong code says so', async () => {
    const d = deps({ pair: vi.fn(async () => ({ state: 'bad-code' as const })) });
    const user = userEvent.setup();
    show(d, null);
    await user.type(await screen.findByLabelText('Code shown on the computer'), 'abcd-efgh');
    await user.click(screen.getByRole('button', { name: 'Pair' }));
    expect(d.pair).toHaveBeenCalledWith('abcd-efgh', expect.any(String));
    expect(await screen.findByRole('alert')).toHaveTextContent('That code does not work');
  });

  it('names the phone from its browser', () => {
    expect(deviceName('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Android Pixel 8 (Chrome)');
    expect(deviceName('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Android (Chrome)');
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('iPhone (Safari)');
  });
});
