import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { PhoneRequestDialog, PhoneSettingsDialog, QrCode, type PhoneActions } from './PhoneAccess';
import type { PhoneState } from '../api';

const base: PhoneState = { state: 'on', port: 7800, network: '192.168.1.0/24', addresses: ['192.168.1.23'], host: 'mybox', fingerprint: 'AB:CD', lockouts: [], devices: [], requests: [] };
const CODE = { code: 'c'.repeat(64), short: 'ABCDEFGH', expiresAt: Date.now() + 180_000, url: `https://192.168.1.23:7800/#phone-pair=${'c'.repeat(64)}`, fingerprint: 'AB:CD:EF' };

function actions(state: Partial<PhoneState> = {}): PhoneActions & { [k: string]: ReturnType<typeof vi.fn> } {
  return {
    load: vi.fn(async () => ({ ...base, ...state })),
    pairCode: vi.fn(async () => CODE),
    revoke: vi.fn(async () => ({})),
    revokeAll: vi.fn(async () => ({})),
    off: vi.fn(async () => ({})),
    reset: vi.fn(async () => ({})),
  } as never;
}

const show = (a: PhoneActions, onClose = vi.fn()) =>
  render(
    <LangProvider lang="en">
      <PhoneSettingsDialog actions={a} onClose={onClose} />
    </LangProvider>,
  );

describe('⚙ → Phone on the computer', () => {
  it('off: says how to turn it on with /cc, offers no pairing', async () => {
    show(actions({ state: 'off', addresses: [] }));
    expect(await screen.findByTestId('phone-state')).toHaveTextContent('/ai-chat-center:cc phone on');
    expect(screen.queryByRole('button', { name: 'Pair a phone' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Turn off' })).not.toBeInTheDocument();
  });

  it('paused on another network: says so and how to turn it on here', async () => {
    show(actions({ state: 'paused', paused: 'network' }));
    expect(await screen.findByTestId('phone-state')).toHaveTextContent(/another network/);
  });

  it('paused after leaving a network whose router is unknown: asks for /cc phone on again', async () => {
    show(actions({ state: 'paused', paused: 'left' }));
    const state = await screen.findByTestId('phone-state');
    expect(state).toHaveTextContent(/router could not be identified/);
    expect(state).toHaveTextContent('/ai-chat-center:cc phone on');
  });

  it('warns when the network is larger than a /24 (everyone in it counts as the same network)', async () => {
    const { unmount } = show(actions({ network: '10.0.0.0/16' }));
    expect(await screen.findByTestId('phone-large-network')).toHaveTextContent('10.0.0.0/16 is a large network');
    unmount();
    show(actions());
    await screen.findByTestId('phone-state');
    expect(screen.queryByTestId('phone-large-network')).not.toBeInTheDocument();
  });

  it('on: shows the QR, the short code, the fingerprint and the address without the code', async () => {
    const a = actions();
    const user = userEvent.setup();
    show(a);
    expect(await screen.findByTestId('phone-state')).toHaveTextContent('On · port 7800 · network 192.168.1.0/24');
    await user.click(screen.getByRole('button', { name: 'Pair a phone' }));
    const panel = await screen.findByTestId('phone-pairing');
    expect(within(panel).getByRole('img', { name: 'QR code to pair a phone' })).toBeInTheDocument();
    expect(screen.getByTestId('phone-short-code')).toHaveTextContent('ABCD-EFGH');
    expect(screen.getByTestId('phone-fingerprint')).toHaveTextContent('AB:CD:EF');
    expect(panel).toHaveTextContent('https://192.168.1.23:7800');
    // The code is in the QR only, never as text.
    expect(panel.textContent).not.toContain('c'.repeat(64));
    await user.click(screen.getByRole('button', { name: 'Hide the code' }));
    expect(screen.queryByTestId('phone-pairing')).not.toBeInTheDocument();
  });

  it('lists the paired phones and revokes one; resets only after a confirmation', async () => {
    const a = actions({ devices: [{ id: 'd'.repeat(32), name: 'Android Pixel 8 (Chrome)', createdAt: 0, lastSeenAt: Date.now(), lastAddress: '192.168.1.40', expiresAt: Date.now() + 1e9, push: true }] });
    const user = userEvent.setup();
    show(a);
    const row = await screen.findByTestId('phone-device');
    expect(row).toHaveTextContent('Android Pixel 8 (Chrome)');
    expect(row).toHaveTextContent('192.168.1.40');
    expect(row).toHaveTextContent('notifications on');
    await user.click(screen.getByRole('button', { name: 'Revoke Android Pixel 8 (Chrome)' }));
    expect(a.revoke).toHaveBeenCalledWith('d'.repeat(32));
    await user.click(screen.getByRole('button', { name: 'Reset phone access' }));
    expect(a.reset).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(a.reset).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(a.off).toHaveBeenCalled();
  });

  it('shows the firewall help with this network and port', async () => {
    show(actions());
    await screen.findByTestId('phone-state');
    expect(screen.getByText(/sudo ufw allow from 192\.168\.1\.0\/24 to any port 7800 proto tcp/)).toBeInTheDocument();
  });

  it('a port taken by another program is an error', async () => {
    show(actions({ state: 'error', error: 'port-busy' }));
    expect(await screen.findByTestId('phone-state')).toHaveTextContent('Port 7800 is used by another program');
  });
});

describe('the first pairing is confirmed on the computer', () => {
  it('names the phone and its address; Deny is the default', async () => {
    const onAnswer = vi.fn();
    const user = userEvent.setup();
    render(
      <LangProvider lang="pt-BR">
        <PhoneRequestDialog request={{ id: 'r'.repeat(32), name: 'iPhone (Safari)', address: '192.168.1.41', createdAt: 0, expiresAt: 1 }} onAnswer={onAnswer} />
      </LangProvider>,
    );
    const d = screen.getByTestId('phone-request');
    expect(d).toHaveTextContent('"iPhone (Safari)" (192.168.1.41) pede para usar as sessões deste computador');
    expect(screen.getByRole('button', { name: 'Recusar' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Permitir' }));
    expect(onAnswer).toHaveBeenCalledWith(true);
    await act(async () => {
      await user.keyboard('{Escape}');
    });
    expect(onAnswer).toHaveBeenLastCalledWith(false);
  });
});

describe('QR code', () => {
  it('draws the modules as one path in a square with a quiet zone', () => {
    render(<QrCode text="https://192.168.1.23:7800/#phone-pair=abc" label="qr" />);
    const svg = screen.getByTestId('phone-qr');
    const size = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
    expect(size).toBeGreaterThanOrEqual(25);
    expect(svg.querySelector('path')!.getAttribute('d')!.length).toBeGreaterThan(100);
  });
});
