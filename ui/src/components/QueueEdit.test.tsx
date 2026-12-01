import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { saveDraft } from '../drafts';
import { ChatView } from './ChatView';
import type { PendingMessage } from '../useLiveSessions';
import type { QueueActions } from '../useQueueEdit';

// Spec 2026-12-01-queue-edit: Edit and Cancel on a queued message.
const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'billing-api',
  cwd: '/home/me/billing-api',
  state: 'busy',
  pendingAppMessageIds: ['q1'],
  ...over,
});
const pending: PendingMessage[] = [{ id: 'q1', text: 'first version', ts: new Date(2026, 0, 5, 10, 1).toISOString() }];
const conflict = (code: string) => Object.assign(new Error('409'), { status: 409, code });

function setup(actions: Partial<QueueActions> = {}, over: { session?: SessionView; pending?: PendingMessage[] } = {}) {
  const onQueue: QueueActions = {
    edit: vi.fn(async () => 'first version'),
    cancel: vi.fn(async () => {}),
    resend: vi.fn(async () => {}),
    restore: vi.fn(async () => {}),
    ...actions,
  };
  const onSend = vi.fn(async () => {});
  render(
    <LangProvider lang="en">
      <ChatView session={over.session ?? session()} events={[]} pending={over.pending ?? pending} loading={false} onSend={onSend} onQueue={onQueue} onBack={() => {}} />
    </LangProvider>,
  );
  const bubble = () => document.querySelector('[data-bubble="queued"]') as HTMLElement;
  return { onQueue, onSend, bubble, user: userEvent.setup() };
}

describe('queued message: edit and cancel', () => {
  beforeEach(() => saveDraft('s1', ''));
  it('the queued bubble has Edit and Cancel buttons', () => {
    const { bubble } = setup();
    expect(within(bubble()).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(within(bubble()).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('Cancel asks the hub to remove it', async () => {
    const { bubble, onQueue, user } = setup();
    await user.click(within(bubble()).getByRole('button', { name: 'Cancel' }));
    expect(onQueue.cancel).toHaveBeenCalledWith('q1');
  });

  it('Edit puts the text in the composer with an editing banner; Send sends the edited text', async () => {
    const { bubble, onQueue, onSend, user } = setup();
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await user.type(box, 'my draft');
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    expect(onQueue.edit).toHaveBeenCalledWith('q1');
    await waitFor(() => expect(box.value).toBe('first version'));
    expect(screen.getByTestId('editing-queued')).toHaveTextContent('Editing queued message');
    expect(bubble()).toHaveAttribute('data-editing', 'true');
    expect(within(bubble()).queryByRole('button', { name: 'Edit' })).toBeNull();
    await user.clear(box);
    await user.type(box, 'second version{Enter}');
    expect(onQueue.resend).toHaveBeenCalledWith('q1', 'second version');
    expect(onSend).not.toHaveBeenCalled();
    // the edit is over: the draft comes back
    await waitFor(() => expect(box.value).toBe('my draft'));
    expect(screen.queryByTestId('editing-queued')).toBeNull();
  });

  it('Cancel edit puts it back unchanged and gives the box back', async () => {
    const { bubble, onQueue, user } = setup();
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('first version'));
    await user.click(screen.getByRole('button', { name: 'Cancel edit' }));
    expect(onQueue.restore).toHaveBeenCalledWith('q1');
    expect(onQueue.resend).not.toHaveBeenCalled();
    await waitFor(() => expect(box.value).toBe(''));
  });

  it('Esc in the composer cancels the edit', async () => {
    const { bubble, onQueue, user } = setup();
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(screen.getByTestId('editing-queued')).toBeInTheDocument());
    await user.keyboard('{Escape}');
    expect(onQueue.restore).toHaveBeenCalledWith('q1');
  });

  it('a message already delivered: the app says so and keeps it shown', async () => {
    const { bubble, user } = setup({ edit: vi.fn(async () => Promise.reject(conflict('already-delivered'))) });
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    expect(await screen.findByTestId('queue-notice')).toHaveTextContent('This message was already delivered.');
    expect(screen.queryByTestId('editing-queued')).toBeNull();
    expect(screen.getByText('first version')).toBeInTheDocument();
  });

  it('cancel of a message already delivered says so too', async () => {
    const { bubble, user } = setup({ cancel: vi.fn(async () => Promise.reject(conflict('already-delivered'))) });
    await user.click(within(bubble()).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByTestId('queue-notice')).toHaveTextContent('This message was already delivered.');
  });

  it('a resend the hub refused keeps the edited text in the box', async () => {
    const { bubble, user } = setup({ resend: vi.fn(async () => Promise.reject(conflict('not-editing'))) });
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('first version'));
    await user.type(box, ' plus{Enter}');
    expect(await screen.findByTestId('queue-notice')).toHaveTextContent('no longer being edited');
    expect(box.value).toBe('first version plus');
  });

  it('a message left in edit (after a reload) is shown as in edit, with Edit to go on', async () => {
    const { bubble, onQueue, user } = setup({}, { session: session({ pendingAppMessageIds: [], editingAppMessages: [{ id: 'q1', text: 'first version', createdAt: pending[0].ts }] }) });
    expect(bubble()).toHaveAttribute('data-editing', 'true');
    expect(bubble()).toHaveTextContent('being edited');
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    expect(onQueue.edit).toHaveBeenCalledWith('q1');
  });

  it('attachment lines stay with the message and are not put in the box', async () => {
    const raw = 'look at this\n[Attachment: /tmp/acc/0123456789abcdef-shot.png]';
    const { bubble, onQueue, user } = setup({ edit: vi.fn(async () => raw) }, { pending: [{ ...pending[0], text: raw }] });
    await user.click(within(bubble()).getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('look at this'));
    expect(screen.getByTestId('editing-queued')).toHaveTextContent('Attachments kept: shot.png');
    await user.type(box, '!{Enter}');
    expect(onQueue.resend).toHaveBeenCalledWith('q1', 'look at this!\n[Attachment: /tmp/acc/0123456789abcdef-shot.png]');
  });
});
