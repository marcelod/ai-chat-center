import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderChange, SessionsResponse } from '@shared/types';

vi.mock('./api', () => ({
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
  sideApi: vi.fn(() => undefined),
  getBackgroundImage: vi.fn(async () => null),
  listFolders: vi.fn(async () => []),
  newSession: vi.fn(async () => ({})),
  connectBackground: vi.fn(async () => {}),
  getChangelog: vi.fn(async () => []),
  resumeSession: vi.fn(async () => {}),
  WINDOW_FOCUS_EVENT: 'acc:window-focus',
}));

import * as api from './api';
import { App } from './App';

const now = new Date();
const sessions: SessionsResponse = {
  connected: [
    {
      sessionId: 's1',
      name: 'billing-api',
      cwd: '/home/me/work/billing-api',
      state: 'busy',
      pendingAppMessageIds: [],
      lastEvent: { kind: 'assistant', id: 'e1', ts: now.toISOString(), text: 'Refactoring the invoice module' },
    },
    {
      sessionId: 's2',
      name: 'site',
      cwd: '/home/me/play/site',
      state: 'waiting',
      waitingKind: 'permission',
      pendingAppMessageIds: [],
    },
    { sessionId: 's3', name: 'old', cwd: '/tmp/old', state: 'disconnected', pendingAppMessageIds: [] },
  ],
  others: [
    { pid: 1, cwd: '/home/me/other/proj', kind: 'interactive', sessionId: 'o1', name: 'proj', status: 'idle' },
    { pid: 2, cwd: '/home/me/other/second', kind: 'interactive', sessionId: 'o2', name: 'second', status: 'busy' },
    { pid: 3, cwd: '/home/me/other/third', kind: 'interactive', sessionId: 'o3', name: 'third', status: 'waiting' },
  ],
};

beforeEach(() => {
  vi.mocked(api.hasToken).mockReturnValue(true);
  vi.mocked(api.getSessions).mockResolvedValue(sessions);
  vi.mocked(api.getConfig).mockResolvedValue({ language: 'en', answersFromApp: false });
});

describe('App', () => {
  it('renders connected sessions with status and preview', async () => {
    render(<App />);
    const row = (await screen.findByText('billing-api')).closest('[data-session]') as HTMLElement;
    expect(within(row).getByText('Refactoring the invoice module')).toBeInTheDocument();
    expect(row).toHaveAttribute('data-state', 'busy');
    expect(screen.getByText('Waiting for you in the terminal')).toBeInTheDocument();
    expect(screen.getByText('Disconnected — type /cc again')).toBeInTheDocument();
    expect(screen.getByText('Select a conversation')).toBeInTheDocument();
  });

  it('search filters by name and cwd', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('billing-api');
    const box = screen.getByRole('searchbox');
    await user.type(box, 'play/site');
    expect(screen.queryByText('billing-api')).not.toBeInTheDocument();
    expect(screen.getByText('site')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'BILLING');
    expect(screen.getByText('billing-api')).toBeInTheDocument();
    expect(screen.queryByText('site')).not.toBeInTheDocument();
  });

  it('others section shows hint', async () => {
    const user = userEvent.setup();
    render(<App />);
    const toggle = await screen.findByRole('button', { name: /Other open sessions \(3\)/ });
    expect(screen.queryByText(/type \/cc in the session's terminal/)).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByText("To chat with them here, type /cc in the session's terminal.")).toBeInTheDocument();
    expect(screen.getByText('/home/me/other/proj')).toBeInTheDocument();
  });

  it('others row with status waiting shows the waiting label', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Other open sessions/ }));
    const row = screen.getByText('third').closest('li') as HTMLElement;
    expect(within(row).getByText('Status: waiting for you in the terminal')).toBeInTheDocument();
  });

  it('⚙ opens Settings in place of the conversation, pressed; Escape closes it and gives the focus back to ⚙', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('billing-api');
    const gear = screen.getByRole('button', { name: 'Settings' });
    expect(gear).toHaveAttribute('aria-pressed', 'false');
    await user.click(gear);
    expect(screen.getByTestId('settings')).toBeInTheDocument();
    expect(gear).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('settings')).toBeNull();
    await waitFor(() => expect(gear).toHaveFocus());
    // Opening a conversation, or the overview, leaves Settings.
    await user.click(gear);
    await user.click(screen.getByRole('button', { name: /^Overview/ }));
    expect(screen.queryByTestId('settings')).toBeNull();
    expect(screen.getByTestId('overview')).toBeInTheDocument();
    await user.click(gear);
    await user.click(screen.getByText('billing-api'));
    expect(screen.queryByTestId('settings')).toBeNull();
  });

  it('switching language re-renders labels', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('billing-api');
    expect(screen.getByPlaceholderText('Search conversations and messages')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Português (Brasil)' }));
    expect(api.setConfig).toHaveBeenCalledWith({ language: 'pt-BR' });
    expect(await screen.findByPlaceholderText('Buscar conversas e mensagens')).toBeInTheDocument();
    expect(screen.getByText('Esperando por você no terminal')).toBeInTheDocument();
  });

  it('stream events for another session bump its badge without fetching events', async () => {
    let push: (c: ProviderChange) => void = () => {};
    vi.mocked(api.openStream).mockImplementation((cb) => {
      push = cb;
      return () => {};
    });
    vi.mocked(api.getEvents).mockClear();
    render(<App />);
    await screen.findByText('billing-api');
    act(() =>
      push({
        type: 'events',
        sessionId: 's1',
        events: [{ kind: 'assistant', id: 'new1', ts: new Date(Date.now() + 5000).toISOString(), text: 'Done!' }],
      }),
    );
    const row = screen.getByText('billing-api').closest('[data-session]') as HTMLElement;
    expect(within(row).getByText('1 unread')).toBeInTheDocument();
    expect(within(row).getByText('Done!')).toBeInTheDocument();
    expect(api.getEvents).not.toHaveBeenCalled();
  });

  it('a Resume that continued in a copy opens the copy; the old conversation then says where it went on', async () => {
    const user = userEvent.setup();
    const copy = { sessionId: 'c1', name: 'billing copy', cwd: '/tmp/old', state: 'idle' as const, pendingAppMessageIds: [], continuedFrom: 's3' };
    const linked: SessionsResponse = {
      ...sessions,
      connected: [...sessions.connected.map((x) => (x.sessionId === 's3' ? { ...x, continuedAs: 'c1' } : x)), copy],
    };
    render(<App />);
    await user.click(await screen.findByText('old'));
    vi.mocked(api.getSessions).mockResolvedValue(linked);
    await user.click(await screen.findByRole('button', { name: 'Resume in the background' }));
    expect(api.resumeSession).toHaveBeenCalledWith('s3');
    expect(await screen.findByRole('heading', { name: 'billing copy' })).toBeInTheDocument();
    expect(screen.getByTestId('continued-from').textContent).toContain('Continues “old”');
    // Going back to the old conversation keeps it open, with the notice instead of Resume.
    await user.click(screen.getByRole('button', { name: 'Open the earlier conversation' }));
    expect(await screen.findByRole('heading', { name: 'old' })).toBeInTheDocument();
    expect(screen.getByTestId('continued-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('resume-panel')).toBeNull();
  });

  it('a message hit opens the search bar once: not again after leaving the conversation and coming back', async () => {
    vi.mocked(api.searchAll).mockResolvedValue([
      { sessionId: 's1', name: 'billing-api', eventId: 'e1', ts: now.toISOString(), kind: 'assistant', snippet: 'Refactoring the invoice module' },
    ]);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('billing-api');
    await user.type(screen.getByRole('searchbox'), 'invoice');
    const hits = await screen.findByRole('list', { name: 'Messages' }, { timeout: 2000 });
    await user.click(within(hits).getByText('Refactoring the invoice module'));
    expect(await screen.findByRole('searchbox', { name: 'Search in this conversation' })).toHaveValue('invoice');
    await user.clear(screen.getByPlaceholderText('Search conversations and messages'));
    await user.click(screen.getByText('site').closest('button') as HTMLElement);
    await user.click(screen.getByText('billing-api').closest('button') as HTMLElement);
    expect(screen.queryByRole('searchbox', { name: 'Search in this conversation' })).not.toBeInTheDocument();
  });

  describe('overview panel (spec 2026-12-02-overview-panel)', () => {
    const button = () => screen.getByTestId('overview-button');
    it('the footer button counts the waiting sessions and swaps the conversation for the panel and back', async () => {
      const user = userEvent.setup();
      render(<App />);
      await screen.findByText('billing-api');
      expect(button()).toHaveAccessibleName('Overview, 2 waiting for you');
      expect(screen.getByTestId('overview-count')).toHaveTextContent('2');
      await user.click(screen.getByText('billing-api').closest('button') as HTMLElement);
      expect(await screen.findByRole('region', { name: 'billing-api' })).toBeInTheDocument();
      await user.click(button());
      expect(screen.getByTestId('overview')).toBeInTheDocument();
      expect(button()).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByRole('region', { name: 'billing-api' })).not.toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByTestId('overview')).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'billing-api' })).toBeInTheDocument();
      await user.click(button());
      await user.click(button());
      expect(screen.queryByTestId('overview')).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'billing-api' })).toBeInTheDocument();
    });
    it('a row opens its conversation; a list selection closes the panel too', async () => {
      const user = userEvent.setup();
      render(<App />);
      await screen.findByText('billing-api');
      await user.click(button());
      // On a phone the panel takes the whole screen: the list is hidden below md, the main pane shown.
      expect(document.querySelector('aside')).toHaveClass('hidden');
      expect(screen.getByTestId('overview').closest('main')).toHaveClass('flex');
      await user.click(document.querySelector('[data-open="s2"]') as HTMLElement);
      expect(screen.queryByTestId('overview')).not.toBeInTheDocument();
      expect(await screen.findByRole('region', { name: 'site' })).toHaveFocus();
      await user.click(button());
      await user.click(document.querySelector('[data-session="s1"]') as HTMLElement);
      expect(screen.queryByTestId('overview')).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'billing-api' })).toBeInTheDocument();
    });
    it('the conversation left for the panel counts new replies as unread', async () => {
      let push: (c: ProviderChange) => void = () => {};
      vi.mocked(api.openStream).mockImplementation((cb) => {
        push = cb;
        return () => {};
      });
      const user = userEvent.setup();
      render(<App />);
      await user.click((await screen.findByText('billing-api')).closest('button') as HTMLElement);
      await user.click(button());
      act(() => push({ type: 'events', sessionId: 's1', events: [{ kind: 'assistant', id: 'n1', ts: new Date(Date.now() + 5000).toISOString(), text: 'Done!' }] }));
      const row = document.querySelector('[data-session="s1"]') as HTMLElement;
      expect(within(row).getByText('1 unread')).toBeInTheDocument();
    });
    it('Connect on a background session not connected calls the hub', async () => {
      vi.mocked(api.getSessions).mockResolvedValue({
        ...sessions,
        others: [...sessions.others, { pid: 9, cwd: '/home/me/bg', kind: 'background', bgId: 'abcdef12', sessionId: 'b1', name: 'bg one', status: 'idle' }],
      });
      const user = userEvent.setup();
      render(<App />);
      await screen.findByText('billing-api');
      // The list's "Other open sessions" keeps the interactive ones only.
      expect(screen.getByRole('button', { name: /Other open sessions \(3\)/ })).toBeInTheDocument();
      await user.click(button());
      await user.click(document.querySelector('[data-group="/home/me/bg"]') as HTMLElement);
      await user.click(document.querySelector('[data-open="other:b1"]') as HTMLElement);
      await user.click(screen.getByTestId('connect'));
      expect(api.connectBackground).toHaveBeenCalledWith('abcdef12');
    });
  });

  // Review 2026-11-27 (Windows): the hub cannot type commands nor read the screen there, so the app hides them.
  describe('hub on Windows', () => {
    const bgConnected = { sessionId: 'b2', name: 'bg conn', cwd: '/home/me/bgc', state: 'idle' as const, bgId: 'abcdef34', model: 'opus', pendingAppMessageIds: [] };
    const panel = { file: vi.fn(), filesExist: vi.fn(async () => []), subagents: vi.fn(async () => []), subagentEvents: vi.fn(async () => []), screen: vi.fn(async () => '') };
    const open = async (platform: string) => {
      vi.mocked(api.getConfig).mockResolvedValue({ language: 'en', answersFromApp: false, platform } as never);
      vi.mocked(api.panelApi).mockReturnValue(panel as never);
      vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, connected: [...sessions.connected, bgConnected] });
      const user = userEvent.setup();
      render(<App />);
      await user.click((await screen.findByText('bg conn')).closest('button') as HTMLElement);
      await screen.findByRole('region', { name: 'bg conn' });
      return user;
    };

    it('elsewhere: model and effort and the session screen are offered for a background session', async () => {
      const user = await open('linux');
      expect(await screen.findByRole('button', { name: /^Switch model/ })).toBeInTheDocument();
      await user.click(screen.getAllByRole('button', { name: 'Conversation actions' })[0]);
      expect(screen.getByRole('menuitem', { name: /Session screen/ })).toBeInTheDocument();
    });

    it('on Windows: no session screen, and model and effort say they change in the terminal', async () => {
      const user = await open('win32');
      const controls = await screen.findByTestId('session-controls');
      await vi.waitFor(() => expect(within(controls).queryByRole('button', { name: /^Switch model/ })).not.toBeInTheDocument());
      expect(within(controls).getByLabelText(/not available on Windows yet/)).toBeInTheDocument();
      await user.click(screen.getAllByRole('button', { name: 'Conversation actions' })[0]);
      expect(screen.queryByRole('menuitem', { name: /Session screen/ })).not.toBeInTheDocument();
      await user.keyboard('{Escape}');
      // Typing a command: no command list, and a note that commands do not work from the app on Windows.
      await user.type(screen.getByRole('textbox', { name: /Message/i }), '/mod');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(screen.getByTestId('terminal-commands-hint')).toHaveTextContent('Commands from the app do not work on Windows yet.');
    });

    it('on Windows: the overview has no Connect button and says how to connect by hand', async () => {
      vi.mocked(api.getConfig).mockResolvedValue({ language: 'en', answersFromApp: false, platform: 'win32' } as never);
      vi.mocked(api.getSessions).mockResolvedValue({
        ...sessions,
        others: [...sessions.others, { pid: 9, cwd: '/home/me/bg', kind: 'background', bgId: 'abcdef12', sessionId: 'b1', name: 'bg one', status: 'idle' }],
      });
      const user = userEvent.setup();
      render(<App />);
      await screen.findByText('billing-api');
      await vi.waitFor(() => expect(api.getConfig).toHaveBeenCalled());
      await user.click(screen.getByTestId('overview-button'));
      await user.click(document.querySelector('[data-group="/home/me/bg"]') as HTMLElement);
      await user.click(document.querySelector('[data-open="other:b1"]') as HTMLElement);
      expect(screen.queryByTestId('connect')).not.toBeInTheDocument();
      expect(screen.getByText(/run claude attach and type \/cc in it/)).toBeInTheDocument();
    });
  });

  it('missing token shows instructions', () => {
    vi.mocked(api.hasToken).mockReturnValue(false);
    render(<App />);
    expect(screen.getByText('Open the link shown by /cc')).toBeInTheDocument();
    expect(api.getSessions).not.toHaveBeenCalled();
  });
});

describe("What's new (backlog idea 23)", () => {
  const notes = [
    { version: '0.8.10', body: '- Ten' },
    { version: '0.8.9', body: '- Nine' },
    { version: '0.8.3', body: '- Three' },
  ];
  beforeEach(() => {
    vi.mocked(api.getChangelog).mockResolvedValue(notes);
  });

  it('after an update: the card opens the new notes in the side panel and goes away', async () => {
    localStorage.setItem('acc.lastSeenVersion', '0.8.3');
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, hubVersion: '0.8.10' });
    const user = userEvent.setup();
    render(<App />);
    const card = await screen.findByTestId('whats-new-card');
    expect(card).toHaveTextContent('Updated to 0.8.10');
    await user.click(within(card).getByRole('button', { name: "See what's new" }));
    const panel = await screen.findByTestId('side-panel');
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent("What's new");
    expect((await within(panel).findAllByRole('heading', { level: 3 })).map((h) => h.textContent)).toEqual(['0.8.10', '0.8.9']);
    expect(screen.queryByTestId('whats-new-card')).toBeNull();
    expect(localStorage.getItem('acc.lastSeenVersion')).toBe('0.8.10');
    await user.click(within(panel).getByRole('button', { name: 'Close panel' }));
    expect(screen.queryByTestId('side-panel')).toBeNull();
  });

  it('a fresh install shows no card; the settings link opens the whole history', async () => {
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, hubVersion: '0.8.10' });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('billing-api');
    // The list shows before the effect that decides about the card has run; the stored version tells that it has.
    await waitFor(() => expect(localStorage.getItem('acc.lastSeenVersion')).toBe('0.8.10'));
    expect(screen.queryByTestId('whats-new-card')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: "What's new" }));
    const panel = await screen.findByTestId('side-panel');
    expect((await within(panel).findAllByRole('heading', { level: 3 })).map((h) => h.textContent)).toEqual(['0.8.10', '0.8.9', '0.8.3']);
  });

  it('the hub updated while the page is open: the card shows without a reload', async () => {
    let push: (c: ProviderChange) => void = () => {};
    vi.mocked(api.openStream).mockImplementation((cb) => {
      push = cb;
      return () => {};
    });
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, hubVersion: '0.8.9' });
    render(<App />);
    await screen.findByText('billing-api');
    await waitFor(() => expect(localStorage.getItem('acc.lastSeenVersion')).toBe('0.8.9'));
    expect(screen.queryByTestId('whats-new-card')).toBeNull();
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, hubVersion: '0.8.10' });
    await act(async () => push({ type: 'sessions' }));
    expect(await screen.findByTestId('whats-new-card')).toHaveTextContent('Updated to 0.8.10');
  });

  it('opening the history from the settings menu also clears the card', async () => {
    localStorage.setItem('acc.lastSeenVersion', '0.8.9');
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, hubVersion: '0.8.10' });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId('whats-new-card');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: "What's new" }));
    expect(await screen.findByTestId('side-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('whats-new-card')).toBeNull();
    expect(localStorage.getItem('acc.lastSeenVersion')).toBe('0.8.10');
  });

  it('closing the card stores the version', async () => {
    localStorage.setItem('acc.lastSeenVersion', '0.8.9');
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, hubVersion: '0.8.10' });
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(await screen.findByTestId('whats-new-card')).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('whats-new-card')).toBeNull();
    expect(localStorage.getItem('acc.lastSeenVersion')).toBe('0.8.10');
  });
});
