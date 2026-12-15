import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { SessionList } from './SessionList';
import { readTerminalMode, saveTerminalMode } from '../prefs';
import type { PendingMessage } from '../useLiveSessions';

// Terminal mode (spec 2026-12-03-terminal-mode): the per-conversation Chat/Terminal toggle.

vi.mock('./TerminalView', () => ({
  default: ({ sessionId, onBackToChat, onTicket }: { sessionId: string; onBackToChat(): void; onTicket?: (t: string | null) => void }) => (
    <div data-testid="terminal-view-stub">
      terminal of {sessionId}
      <button type="button" onClick={onBackToChat}>
        stub back
      </button>
      <button type="button" onClick={() => onTicket?.('T1')}>
        stub open
      </button>
    </div>
  ),
}));

const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'proj',
  cwd: '/home/me/proj',
  state: 'idle',
  bgId: '5e1b5e9b',
  pendingAppMessageIds: [],
  ...over,
});

function setup(s = session(), opts: { terminalAvailable?: boolean; pending?: PendingMessage[]; onSwitchMode?: (m: string, ticket?: string) => Promise<string> } = {}) {
  return render(
    <LangProvider lang="en">
      <ChatView
        session={s}
        events={[]}
        pending={opts.pending ?? []}
        loading={false}
        onSend={async () => {}}
        onBack={() => {}}
        onCommand={async () => {}}
        terminalAvailable={opts.terminalAvailable ?? true}
        onSwitchMode={opts.onSwitchMode}
      />
    </LangProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
});

describe('Chat/Terminal toggle', () => {
  it('no toggle when terminal mode is not available or the session is disconnected', () => {
    const { unmount } = setup(session(), { terminalAvailable: false });
    expect(screen.queryByRole('group', { name: 'Conversation mode' })).toBeNull();
    unmount();
    setup(session({ state: 'disconnected' }));
    expect(screen.queryByRole('group', { name: 'Conversation mode' })).toBeNull();
  });

  it('a live background session: two buttons with icon and name (the name only in a wide header), chat pressed', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Conversation mode' });
    const chat = within(group).getByRole('button', { name: 'Chat mode' });
    const term = within(group).getByRole('button', { name: 'Terminal mode' });
    expect(chat).toHaveAttribute('aria-pressed', 'true');
    expect(term).toHaveAttribute('aria-pressed', 'false');
    expect(chat).toHaveAttribute('title', 'Chat mode');
    expect(chat).toHaveTextContent('Chat');
    expect(term).toHaveTextContent('Terminal');
    expect(within(chat).getByText('Chat')).toHaveClass('hidden', '@2xl:inline');
    // A fixed width each, so the bold name of the pressed one never changes the group's width.
    expect(chat.className).toContain('@2xl:w-[5.25rem]');
    expect(term.className).toContain('@2xl:w-[6.75rem]');
  });

  it('the header tools never move between modes: search stays (dimmed in the terminal) before the toggle', async () => {
    setup();
    const tools = screen.getByTestId('header-tools');
    const order = () => [...tools.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    const before = order();
    expect(before).toEqual(['Search in this conversation', 'Chat mode', 'Terminal mode']);
    await userEvent.click(screen.getByRole('button', { name: 'Terminal mode' }));
    await screen.findByTestId('terminal-view-stub');
    expect(order()).toEqual(before);
    const search = within(tools).getByRole('button', { name: 'Search in this conversation' });
    expect(search).toHaveAttribute('aria-disabled', 'true');
    expect(search).toHaveAttribute('title', 'Search works in chat mode');
    await userEvent.click(search);
    expect(screen.queryByRole('searchbox')).toBeNull();
    // Nothing else sits in the header between the title and the tools in terminal mode (the old badge is gone).
    expect(screen.queryByText('terminal open')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Chat mode' }));
    expect(order()).toEqual(before);
    expect(within(tools).getByRole('button', { name: 'Search in this conversation' })).not.toHaveAttribute('aria-disabled');
  });

  it('a session in a terminal window: the terminal button explains how to get there, and stays in chat', async () => {
    setup(session({ bgId: undefined }));
    const term = screen.getByRole('button', { name: 'Terminal mode' });
    expect(term).toBeEnabled();
    expect(term).toHaveAttribute('title', 'Terminal mode works with background sessions only.');
    await userEvent.click(term);
    const notice = screen.getByTestId('terminal-window-notice');
    expect(notice).toHaveTextContent('Close that window (or type /exit in it); then Resume here');
    expect(screen.queryByTestId('terminal-view-stub')).toBeNull();
    expect(screen.getByRole('log')).toBeInTheDocument();
    // The choice is kept: once resumed in the background, the conversation opens in terminal mode.
    expect(readTerminalMode('s1')).toBe(true);
    await userEvent.click(within(notice).getByRole('button', { name: 'Stay in chat' }));
    expect(screen.queryByTestId('terminal-window-notice')).toBeNull();
    expect(readTerminalMode('s1')).toBe(false);
  });

  it('terminal mode chosen in the window opens once the session runs in the background', async () => {
    saveTerminalMode('s1', true);
    const { rerender } = setup(session({ bgId: undefined }));
    expect(screen.getByTestId('terminal-window-notice')).toBeInTheDocument();
    rerender(
      <LangProvider lang="en">
        <ChatView session={session()} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} terminalAvailable />
      </LangProvider>,
    );
    expect(await screen.findByTestId('terminal-view-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('terminal-window-notice')).toBeNull();
  });

  it('switching to terminal replaces the conversation, the composer, search and the command buttons', async () => {
    setup();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Terminal mode' }));
    expect(await screen.findByTestId('terminal-view-stub')).toHaveTextContent('terminal of s1');
    expect(screen.queryByRole('log')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Search in this conversation' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByTestId('session-bar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Terminal mode' })).toHaveAttribute('aria-pressed', 'true');
    expect(readTerminalMode('s1')).toBe(true);
    expect(readTerminalMode('s2')).toBe(false);
  });

  it('the choice is remembered per conversation', async () => {
    saveTerminalMode('s1', true);
    setup();
    expect(await screen.findByTestId('terminal-view-stub')).toBeInTheDocument();
  });

  it('back to chat from the terminal view', async () => {
    saveTerminalMode('s1', true);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'stub back' }));
    expect(screen.getByRole('log')).toBeInTheDocument();
    expect(readTerminalMode('s1')).toBe(false);
  });

  it('back to chat shows the newest messages, not the top of the conversation', async () => {
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(5000);
    try {
      saveTerminalMode('s1', true);
      setup();
      await userEvent.click(await screen.findByRole('button', { name: 'stub back' }));
      expect(screen.getByRole('log').scrollTop).toBe(5000);
    } finally {
      height.mockRestore();
    }
  });

  it('with queued messages, switching asks first', async () => {
    setup(session(), { pending: [{ id: 'p1', text: 'later', ts: '2026-12-04T10:00:00Z' }] });
    await userEvent.click(screen.getByRole('button', { name: 'Terminal mode' }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Messages from the app in the queue: 1.');
    expect(screen.queryByTestId('terminal-view-stub')).toBeNull();
    await userEvent.click(within(alert).getByRole('button', { name: 'Stay in chat' }));
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Terminal mode' }));
    await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Open terminal' }));
    expect(await screen.findByTestId('terminal-view-stub')).toBeInTheDocument();
  });

  it('the approval banner of a background session offers terminal mode', async () => {
    setup(session({ state: 'waiting', waitingKind: 'permission' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open in terminal mode' }));
    expect(await screen.findByTestId('terminal-view-stub')).toBeInTheDocument();
  });

  it('no banner button when terminal mode is not available', () => {
    setup(session({ state: 'waiting', waitingKind: 'permission' }), { terminalAvailable: false });
    expect(screen.queryByRole('button', { name: 'Open in terminal mode' })).toBeNull();
  });
});

describe('session list', () => {
  it('says "in terminal mode" for a conversation in terminal mode', () => {
    saveTerminalMode('s1', true);
    render(
      <LangProvider lang="en">
        <SessionList connected={[session(), session({ sessionId: 's2', name: 'other' })]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} terminalAvailable />
      </LangProvider>,
    );
    expect(screen.getAllByText('in terminal mode')).toHaveLength(1);
  });
});

describe('permission mode in terminal mode (spec 2026-12-15-permission-mode)', () => {
  it('the chip moves to the header, first in the tools; it switches through the open terminal, Bypass included', async () => {
    const onSwitchMode = vi.fn(async (m: string) => m);
    setup(session({ mode: 'plan' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Terminal mode' }));
    await screen.findByTestId('terminal-view-stub');
    const tools = screen.getByTestId('header-tools');
    // Before the terminal is open (no ticket yet) the chip only shows the mode.
    expect(within(tools).queryByRole('button', { name: /^Switch the permission mode/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'stub open' }));
    const chip = within(tools).getByRole('button', { name: 'Switch the permission mode: Plan' });
    expect(tools.firstElementChild).toContainElement(chip);
    await user.click(chip);
    await user.click(screen.getByRole('menuitemradio', { name: /^Bypass permissions/ }));
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    expect(onSwitchMode).toHaveBeenCalledWith('bypassPermissions', 'T1');
  });

  it('a busy session: the header chip says to wait for the turn, or to use Shift+Tab in the terminal', async () => {
    setup(session({ mode: 'auto', state: 'busy' }), { onSwitchMode: vi.fn(async (m: string) => m) });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Terminal mode' }));
    await user.click(await screen.findByRole('button', { name: 'stub open' }));
    await user.click(screen.getByRole('button', { name: 'Switch the permission mode: Automatic' }));
    expect(screen.getByRole('menuitemradio', { name: /^Plan/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('mode-menu-reason')).toHaveTextContent('or press Shift+Tab in the terminal');
  });
});
