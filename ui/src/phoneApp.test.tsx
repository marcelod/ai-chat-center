import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionsResponse } from '@shared/types';

// Spec 2026-12-13-phone-access, 3.7: on a paired phone the same app, with what stays on the computer hidden.

const phoneMode = vi.hoisted(() => ({ on: true }));
vi.mock('./phoneMode', () => ({ isPhone: () => phoneMode.on }));
vi.mock('./api', () => ({
  hasToken: vi.fn(() => true),
  isPairing: vi.fn(() => false),
  ready: vi.fn(async () => true),
  checkPhone: vi.fn(async () => 'paired'),
  onAuthLost: vi.fn(() => () => {}),
  onHubStopped: vi.fn(() => () => {}),
  getSessions: vi.fn(),
  getEvents: vi.fn(async () => []),
  getConfig: vi.fn(async () => ({ language: 'en', answersFromApp: false, terminal: false, platform: 'linux', phone: true })),
  setConfig: vi.fn(async (c: unknown) => c),
  openStream: vi.fn(() => () => {}),
  sendMessage: vi.fn(),
  sendCommand: vi.fn(async () => {}),
  verifyHub: vi.fn(async () => 'ok'),
  forgetToken: vi.fn(),
  pingWindow: vi.fn(async () => null),
  searchAll: vi.fn(async () => []),
  panelApi: vi.fn(() => ({ file: vi.fn(), filesExist: vi.fn(async () => []), subagents: vi.fn(async () => []), subagentEvents: vi.fn(async () => []), screen: vi.fn(async () => ''), listFolder: vi.fn() })),
  getBackgroundImage: vi.fn(async () => null),
  getChangelog: vi.fn(async () => []),
  listSchedules: vi.fn(async () => ({ schedules: [] })),
  phoneMe: vi.fn(async () => ({ id: 'd', name: 'Android (Chrome)', expiresAt: 0, push: false, vapidKey: 'k' })),
  phoneForget: vi.fn(async () => {}),
  phonePushOn: vi.fn(),
  phonePushOff: vi.fn(),
  phonePair: vi.fn(),
  phonePairStatus: vi.fn(),
  phoneHello: vi.fn(async () => null),
  phoneReaches: vi.fn(async () => false),
  getPhone: vi.fn(async () => ({ state: 'on', port: 7800, network: '192.168.1.0/24', addresses: ['192.168.1.23'], host: 'mybox', lockouts: [], devices: [], requests: [] })),
  decidePhoneRequest: vi.fn(async () => ({})),
  PHONE_EVENT: 'acc:phone',
  WINDOW_FOCUS_EVENT: 'acc:window-focus',
}));

import * as api from './api';
import { App } from './App';

const sessions: SessionsResponse = {
  connected: [{ sessionId: 'b1', name: 'bg conn', cwd: '/home/me/bgc', state: 'idle', bgId: 'abcdef34', model: 'opus', pendingAppMessageIds: [] }],
  others: [],
};

beforeEach(() => {
  phoneMode.on = true;
  vi.mocked(api.getSessions).mockResolvedValue(sessions);
  vi.mocked(api.checkPhone).mockResolvedValue('paired');
});

describe('the app on a paired phone', () => {
  it('has no new session, Schedules or cleanup; ⚙ has its notifications and "Forget this computer"', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('bg conn');
    expect(screen.queryByRole('button', { name: 'New session' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedules-button')).not.toBeInTheDocument();
    expect(api.listSchedules).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const menu = screen.getByTestId('settings-menu');
    expect(within(menu).getByRole('button', { name: 'Forget this computer' })).toBeInTheDocument();
    expect(await within(menu).findByRole('switch', { name: 'Notifications with the app closed' })).toBeInTheDocument();
    expect(within(menu).queryByRole('switch', { name: 'System notifications' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: /^Phone/ })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: /Clean up stopped sessions/ })).not.toBeInTheDocument();
    await user.click(within(menu).getByRole('button', { name: 'Forget this computer' }));
    await user.click(within(menu).getByRole('button', { name: 'Forget' }));
    expect(api.phoneForget).toHaveBeenCalled();
  });

  it('a conversation: Stop stays; terminal, restart, remove, files and the session screen do not; /model is refused', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click((await screen.findByText('bg conn')).closest('button') as HTMLElement);
    await screen.findByRole('region', { name: 'bg conn' });
    const controls = await screen.findByTestId('session-controls');
    expect(within(controls).queryByRole('button', { name: /^Switch model/ })).not.toBeInTheDocument();
    expect(within(controls).getByLabelText(/only on the computer/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Conversation actions' })[0]);
    expect(screen.getByRole('menuitem', { name: /Stop session/ })).toBeInTheDocument();
    for (const name of [/Restart session/, /Remove from Claude Code/, /Remove from app/, /Disconnect/, /Session screen/, /^Files/, /Open in a terminal/]) {
      expect(screen.queryByRole('menuitem', { name })).not.toBeInTheDocument();
    }
    await user.keyboard('{Escape}');
    const box = screen.getByRole('textbox', { name: /Message/i });
    await user.type(box, '/model opus{Enter}');
    expect(await screen.findByText('/model runs only on the computer.')).toBeInTheDocument();
    expect(api.sendCommand).not.toHaveBeenCalled();
    await user.clear(box);
    await user.type(box, '/compact{Enter}');
    await vi.waitFor(() => expect(api.sendCommand).toHaveBeenCalledWith('b1', '/compact'));
  });

  it('not paired: the onboarding (no service worker here, so the certificate steps)', async () => {
    vi.mocked(api.checkPhone).mockResolvedValue('unpaired');
    render(<App />);
    expect(await screen.findByTestId('phone-onboarding')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Download the certificate' })).toBeInTheDocument();
    expect(api.getSessions).not.toHaveBeenCalled();
  });

  it('the hub does not answer: says it stops when unused and how to start it', async () => {
    vi.mocked(api.checkPhone).mockResolvedValue('unreachable');
    render(<App />);
    expect(await screen.findByText(/It stops after 2 hours unused/)).toBeInTheDocument();
  });
});

describe('the computer', () => {
  it('⚙ → Phone opens the phone access dialog; a pairing request asks to allow the phone', async () => {
    phoneMode.on = false;
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('bg conn');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(within(screen.getByTestId('settings-menu')).getByRole('button', { name: 'Phone' }));
    expect(await screen.findByTestId('phone-dialog')).toBeInTheDocument();
    expect(await screen.findByTestId('phone-state')).toHaveTextContent('On · port 7800');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    vi.mocked(api.getPhone).mockResolvedValue({ state: 'on', port: 7800, addresses: [], host: null, lockouts: [], devices: [], requests: [{ id: 'r'.repeat(32), name: 'Android (Chrome)', address: '192.168.1.40', createdAt: 0, expiresAt: 1 }] });
    await act(async () => window.dispatchEvent(new Event('acc:phone')));
    expect(await screen.findByTestId('phone-request')).toHaveTextContent('"Android (Chrome)" (192.168.1.40)');
    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(api.decidePhoneRequest).toHaveBeenCalledWith('r'.repeat(32), true);
  });
});
