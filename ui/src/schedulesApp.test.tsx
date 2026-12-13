import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionsResponse } from '@shared/types';
import type { SchedulesResponse } from '@shared/schedules';

// Spec 2026-12-12-scheduled-tasks: run sessions stay out of the list, the footer button, the missed-run question on
// open, and Back from a run's conversation returning to its schedule.

vi.mock('./api', () => ({
  getPhone: vi.fn(async () => ({ state: 'off', port: 7800, addresses: [], host: null, lockouts: [], devices: [], requests: [] })),
  decidePhoneRequest: vi.fn(async () => ({})),
  PHONE_EVENT: 'acc:phone',
  hasToken: vi.fn(() => true),
  isPairing: vi.fn(() => false),
  ready: vi.fn(async () => true),
  onAuthLost: vi.fn(() => () => {}),
  onHubStopped: vi.fn(() => () => {}),
  getSessions: vi.fn(),
  getEvents: vi.fn(async () => []),
  getConfig: vi.fn(async () => ({ language: 'en' })),
  setConfig: vi.fn(async (c: { language: string }) => c),
  openStream: vi.fn(() => () => {}),
  sendMessage: vi.fn(),
  verifyHub: vi.fn(async () => 'ok'),
  forgetToken: vi.fn(),
  pingWindow: vi.fn(async () => null),
  searchAll: vi.fn(async () => []),
  panelApi: vi.fn(() => undefined),
  getBackgroundImage: vi.fn(async () => null),
  listFolders: vi.fn(async () => []),
  getChangelog: vi.fn(async () => []),
  listSchedules: vi.fn(),
  decideMissed: vi.fn(async () => {}),
  WINDOW_FOCUS_EVENT: 'acc:window-focus',
}));

import * as api from './api';
import { App } from './App';

const sessions: SessionsResponse = {
  connected: [
    { sessionId: 's1', name: 'billing-api', cwd: '/home/me/billing', state: 'idle', pendingAppMessageIds: [] },
    { sessionId: 'run1', name: 'Changelog run', cwd: '/home/me/proj', state: 'idle', pendingAppMessageIds: [], scheduleId: 'abc123def456' },
  ],
  others: [{ pid: 2, cwd: '/home/me/proj', kind: 'background', sessionId: 'run2', name: 'Starting run', status: 'busy', bgId: 'aaaa0001', scheduleId: 'abc123def456' }],
};
const schedules = (missed: boolean): SchedulesResponse => ({
  osScheduler: 'systemd',
  maxKeepRuns: 200,
  schedules: [
    {
      id: 'abc123def456',
      name: 'Changelog',
      prompt: 'Read it',
      cwd: '/home/me/proj',
      frequency: { kind: 'daily' },
      time: '08:07',
      mode: 'auto',
      maxMinutes: 30,
      keepRuns: 32,
      askMissed: true,
      notify: true,
      timezone: 'UTC',
      paused: false,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      runs: [
        ...(missed ? [{ id: 'miss00000001', trigger: 'schedule' as const, firedAt: '2026-12-11T08:07:00Z', slot: '2026-12-11T08:07:00Z', status: 'missed' as const, decision: 'pending' as const }] : []),
        { id: 'run000000001', trigger: 'schedule', firedAt: '2026-12-10T08:07:00Z', status: 'done', sessionId: 'run1', summary: 'All good' },
      ],
    },
  ],
});

beforeEach(() => {
  vi.mocked(api.getSessions).mockResolvedValue(sessions);
  vi.mocked(api.getConfig).mockResolvedValue({ language: 'en', answersFromApp: false });
  vi.mocked(api.listSchedules).mockResolvedValue(schedules(false));
});

describe('App with schedules', () => {
  it('run sessions never show in the conversation list nor among the other sessions', async () => {
    render(<App />);
    await screen.findByText('billing-api');
    expect(screen.queryByText('Changelog run')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Other open sessions/ })).not.toBeInTheDocument();
  });

  it('the footer button opens the Schedules page; a run opens its conversation and Back returns to the schedule', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('billing-api');
    await user.click(screen.getByTestId('schedules-button'));
    expect(await screen.findByTestId('schedules')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Changelog' }));
    const runs = await screen.findByTestId('schedule-runs');
    await user.click(within(runs).getByRole('button', { name: 'Open conversation' }));
    await waitFor(() => expect(screen.queryByTestId('schedule-detail')).not.toBeInTheDocument());
    expect(screen.getAllByText('Changelog run').length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole('button', { name: /^Back/ })[0]);
    expect(await screen.findByTestId('schedule-detail')).toBeInTheDocument();
  });

  it('a missed run is asked about when the app opens, and the footer counts it', async () => {
    vi.mocked(api.listSchedules).mockResolvedValue(schedules(true));
    const user = userEvent.setup();
    render(<App />);
    const dialog = await screen.findByTestId('missed-dialog');
    expect(screen.getByTestId('schedules-count')).toHaveTextContent('1');
    await user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    expect(api.decideMissed).toHaveBeenCalledWith('abc123def456', 'miss00000001', 'skip');
    await user.click(within(dialog).getByRole('button', { name: 'Decide later' }));
    expect(screen.queryByTestId('missed-dialog')).not.toBeInTheDocument();
  });
});
