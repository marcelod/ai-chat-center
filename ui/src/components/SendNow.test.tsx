import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { saveDraft } from '../drafts';
import { ChatView } from './ChatView';
import type { PendingMessage } from '../useLiveSessions';
import type { QueueActions } from '../useQueueEdit';

// Spec 2026-12-02-send-now: "Send now" on a queued message, and Ctrl/⌘+Enter in the message field.
const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'billing-api',
  cwd: '/home/me/billing-api',
  state: 'busy',
  pendingAppMessageIds: ['q1'],
  ...over,
});
const pending: PendingMessage[] = [{ id: 'q1', text: 'use the other file', ts: new Date(2026, 0, 5, 10, 1).toISOString() }];
const conflict = (code: string) => Object.assign(new Error('409'), { status: 409, code });

function setup(actions: Partial<QueueActions> = {}, over: { session?: SessionView; pending?: PendingMessage[] } = {}) {
  const onQueue: QueueActions = {
    edit: vi.fn(async () => 'use the other file'),
    cancel: vi.fn(async () => {}),
    resend: vi.fn(async () => {}),
    restore: vi.fn(async () => {}),
    now: vi.fn(async () => {}),
    ...actions,
  };
  const onSend = vi.fn(async (_text: string, _opts?: { now?: boolean }) => {});
  render(
    <LangProvider lang="en">
      <ChatView session={over.session ?? session()} events={[]} pending={over.pending ?? pending} loading={false} onSend={onSend} onQueue={onQueue} onBack={() => {}} />
    </LangProvider>,
  );
  const bubble = () => document.querySelector('[data-bubble="queued"]') as HTMLElement;
  return { onQueue, onSend, bubble, user: userEvent.setup() };
}

describe('send now', () => {
  beforeEach(() => saveDraft('s1', ''));

  it('the queued bubble has Send now next to Edit and Cancel; it marks the message', async () => {
    const { bubble, onQueue, user } = setup();
    const b = within(bubble());
    expect(b.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(b.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await user.click(b.getByRole('button', { name: 'Send now' }));
    expect(onQueue.now).toHaveBeenCalledWith('q1');
  });

  it('a message marked now says it arrives at the next step, and has no Send now button', () => {
    const { bubble } = setup({}, { pending: [{ ...pending[0], now: true }] });
    expect(bubble()).toHaveAttribute('data-now', 'true');
    expect(bubble()).toHaveTextContent("arrives at Claude's next step");
    expect(within(bubble()).queryByRole('button', { name: 'Send now' })).toBeNull();
    // still editable and cancellable
    expect(within(bubble()).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('a mark made in another tab (the hub list) shows too', () => {
    const { bubble } = setup({}, { session: session({ pendingAppMessages: [{ id: 'q1', text: 'use the other file', createdAt: pending[0].ts, now: true }] }) });
    expect(bubble()).toHaveAttribute('data-now', 'true');
  });

  it('a message already delivered: the same warning as edit', async () => {
    const { bubble, user } = setup({ now: vi.fn(async () => Promise.reject(conflict('already-delivered'))) });
    await user.click(within(bubble()).getByRole('button', { name: 'Send now' }));
    expect(await screen.findByTestId('queue-notice')).toHaveTextContent('This message was already delivered.');
  });

  it('a message in edit elsewhere: says so', async () => {
    const { bubble, user } = setup({ now: vi.fn(async () => Promise.reject(conflict('editing'))) });
    await user.click(within(bubble()).getByRole('button', { name: 'Send now' }));
    expect(await screen.findByTestId('queue-notice')).toHaveTextContent('This message is being edited');
  });

  it('no Send now while the message is in edit, nor without the action', () => {
    const { bubble } = setup({}, { session: session({ pendingAppMessageIds: [], editingAppMessages: [{ id: 'q1', text: 'x', createdAt: pending[0].ts }] }) });
    expect(within(bubble()).queryByRole('button', { name: 'Send now' })).toBeNull();
  });

  it('Ctrl+Enter and ⌘+Enter send now; Enter sends as usual', async () => {
    const { onSend, user } = setup({}, { pending: [] });
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await user.type(box, 'plain{Enter}');
    expect(onSend).toHaveBeenLastCalledWith('plain');
    await user.type(box, 'urgent');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onSend).toHaveBeenLastCalledWith('urgent', { now: true });
    await user.type(box, 'mac');
    await user.keyboard('{Meta>}{Enter}{/Meta}');
    expect(onSend).toHaveBeenLastCalledWith('mac', { now: true });
    expect(box.value).toBe('');
  });

  it('Ctrl+Enter while editing a queued message resends it as now; Enter does not', async () => {
    const { bubble, onQueue, user } = setup();
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('use the other file'));
    await user.type(box, ' now');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onQueue.resend).toHaveBeenCalledWith('q1', 'use the other file now', { now: true });
  });

  it('↑ still recalls a sent message, which Ctrl+Enter then sends now', async () => {
    const { onSend, user } = setup();
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await user.click(box);
    await user.keyboard('{ArrowUp}');
    expect(box.value).toBe('use the other file');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onSend).toHaveBeenLastCalledWith('use the other file', { now: true });
  });
});
