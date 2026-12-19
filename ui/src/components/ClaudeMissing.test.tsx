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
        <SessionList connected={[]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} claudeMissing />
      </LangProvider>,
    );
    expect(screen.getByTestId('claude-missing').textContent).toContain("can't find the claude command");
    rerender(
      <LangProvider lang="en">
        <SessionList connected={[]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} />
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

  // Backlog "Retomar falhou com claude not found on the PATH" (0.11.9): the real cause was a deleted worktree.
  it('resume of a session whose folders are all gone says so, with the folder (not "still open in a terminal")', async () => {
    const session: SessionView = { sessionId: 'r1', name: 'n', cwd: '/repo/.claude/worktrees/w', state: 'disconnected', pendingAppMessageIds: [] };
    const onResume = async () => Promise.reject(Object.assign(new Error('409'), { status: 409, code: 'folder-missing' }));
    render(
      <LangProvider lang="en">
        <ChatView session={session} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={onResume} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Resume in the background' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('no longer exists (/repo/.claude/worktrees/w)');
    expect(alert.textContent).not.toContain('still open in a terminal');
  });

  it('the Resume item of the conversation menu says so too, and when claude is nowhere', async () => {
    const session: SessionView = { sessionId: 'r1', name: 'n', cwd: '/p', state: 'disconnected', pendingAppMessageIds: [] };
    let code = 'folder-missing';
    const onResume = async () => Promise.reject(Object.assign(new Error('x'), { status: 409, code }));
    render(
      <LangProvider lang="en">
        <ChatView session={session} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={onResume} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Resume in the background' }));
    expect(await screen.findByText(/main folder no longer exist/)).toBeTruthy();
    code = 'claude-missing';
    await userEvent.click(screen.getByRole('menuitem', { name: 'Resume in the background' }));
    expect(await screen.findByText(/can't find the claude command/)).toBeTruthy();
  });
});
