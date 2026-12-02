import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChatEvent, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';

// Focus asked by the overview panel (spec 2026-12-02-overview-panel): "Reply" goes to the control that answers.
const ts = new Date(2026, 0, 5, 10, 0).toISOString();
const base: SessionView = { sessionId: 's1', name: 'billing-api', cwd: '/x', state: 'idle', pendingAppMessageIds: [] };
const question = { toolUseId: 'tu1', createdAt: ts, questions: [{ question: 'Pick one?', options: [{ label: 'Alpha' }, { label: 'Beta' }] }] };
const qEvent: ChatEvent = { kind: 'question', id: 'q1', ts, toolUseId: 'tu1', questions: question.questions };

type Opts = { answersFromApp?: boolean; events?: ChatEvent[]; onOpenTerminal?: () => Promise<void> };
function view(session: SessionView, focusRequest?: { kind: 'reply' | 'view'; n: number }, opts: Opts = {}) {
  return (
    <LangProvider lang="en">
      <ChatView
        session={session}
        events={opts.events ?? []}
        pending={[]}
        loading={false}
        onSend={vi.fn(async () => {})}
        onBack={() => {}}
        answersFromApp={opts.answersFromApp}
        onAnswer={vi.fn(async () => {})}
        onRelease={vi.fn(async () => {})}
        onOpenTerminal={opts.onOpenTerminal}
        focusRequest={focusRequest}
      />
    </LangProvider>
  );
}

describe('ChatView focusRequest', () => {
  it('reply: the message field of an idle session (needs input)', async () => {
    render(view({ ...base, needsInput: true }, { kind: 'reply', n: 1 }));
    await waitFor(() => expect(document.activeElement?.tagName).toBe('TEXTAREA'));
  });
  it('reply: "Resume" for an ended session Claude Code keeps stopped at "Needs input"', async () => {
    render(
      <LangProvider lang="en">
        <ChatView session={{ ...base, state: 'disconnected', needsInput: true }} events={[]} pending={[]} loading={false} onSend={vi.fn(async () => {})} onBack={() => {}} onResume={vi.fn(async () => {})} focusRequest={{ kind: 'reply', n: 1 }} />
      </LangProvider>,
    );
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-resume'));
  });
  it('reply: the first option of a question the app may answer', async () => {
    render(view({ ...base, state: 'waiting', waitingKind: 'question', pendingQuestion: question }, { kind: 'reply', n: 1 }, { answersFromApp: true, events: [qEvent] }));
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName(/Alpha/));
  });
  it('reply: "Open in a terminal" for a permission of a background session', async () => {
    render(view({ ...base, state: 'waiting', waitingKind: 'permission', bgId: 'abcdef12' }, { kind: 'reply', n: 1 }, { onOpenTerminal: async () => {} }));
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-open-terminal'));
  });
  it('view: the conversation itself; no request, no focus change', async () => {
    const { rerender } = render(view(base));
    await new Promise((r) => setTimeout(r, 10));
    expect(document.body).toHaveFocus();
    rerender(view(base, { kind: 'view', n: 2 }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'billing-api' })).toHaveFocus());
  });
});
