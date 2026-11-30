import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { SessionList } from './SessionList';
import { ChatView } from './ChatView';

// Bug 2026-11-30: without claude on the hub's PATH, the app only said "Could not resume the session".
describe('claude not found by the hub', () => {
  it('the list says so', () => {
    const { rerender } = render(
      <LangProvider lang="en">
        <SessionList connected={[]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} onLanguage={() => {}} claudeMissing />
      </LangProvider>,
    );
    expect(screen.getByTestId('claude-missing').textContent).toContain("can't find the claude command");
    rerender(
      <LangProvider lang="en">
        <SessionList connected={[]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} onLanguage={() => {}} />
      </LangProvider>,
    );
    expect(screen.queryByTestId('claude-missing')).toBeNull();
  });

  it('resume shows the real reason', async () => {
    const session: SessionView = { sessionId: 'r1', name: 'n', cwd: '/p', state: 'disconnected', pendingAppMessageIds: [] };
    const onResume = async () => Promise.reject(Object.assign(new Error('503'), { status: 503, code: 'claude-missing' }));
    render(
      <LangProvider lang="en">
        <ChatView session={session} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={onResume} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Resume in the background' }));
    expect((await screen.findByRole('alert')).textContent).toContain("can't find the claude command");
  });
});
