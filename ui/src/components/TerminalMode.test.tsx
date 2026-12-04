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
  default: ({ sessionId, onBackToChat }: { sessionId: string; onBackToChat(): void }) => (
    <div data-testid="terminal-view-stub">
      terminal of {sessionId}
      <button type="button" onClick={onBackToChat}>
        stub back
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

function setup(s = session(), opts: { terminalAvailable?: boolean; pending?: PendingMessage[] } = {}) {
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

  it('a live background session: two icon buttons, chat pressed, no visible words', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Conversation mode' });
    const chat = within(group).getByRole('button', { name: 'Chat mode' });
    const term = within(group).getByRole('button', { name: 'Terminal mode' });
    expect(chat).toHaveAttribute('aria-pressed', 'true');
    expect(term).toHaveAttribute('aria-pressed', 'false');
    expect(chat).toHaveAttribute('title', 'Chat mode');
    expect(group.textContent?.trim()).toBe('');
  });

  it('an interactive session: the terminal button is disabled and says why', () => {
    setup(session({ bgId: undefined }));
    const term = screen.getByRole('button', { name: 'Terminal mode' });
    expect(term).toBeDisabled();
    expect(term).toHaveAttribute('title', 'Terminal mode works with background sessions only.');
  });

  it('switching to terminal replaces the conversation, the composer, search and the command buttons', async () => {
    setup();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Terminal mode' }));
    expect(await screen.findByTestId('terminal-view-stub')).toHaveTextContent('terminal of s1');
    expect(screen.queryByRole('log')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search in this conversation' })).toBeNull();
    expect(screen.queryByTestId('session-bar')).toBeNull();
    expect(screen.getByText('terminal open')).toBeInTheDocument();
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
        <SessionList connected={[session(), session({ sessionId: 's2', name: 'other' })]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} onLanguage={() => {}} terminalAvailable />
      </LangProvider>,
    );
    expect(screen.getAllByText('in terminal mode')).toHaveLength(1);
  });
});
