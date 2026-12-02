import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LiveSession, SessionView, Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import { SessionList } from './SessionList';

// The overview panel's button in the list footer (spec 2026-12-02-overview-panel).
const usage: Usage = { fiveHour: { usedPercentage: 42, resetsAt: new Date(Date.now() + 3600_000).toISOString() }, updatedAt: new Date().toISOString() };
const others: LiveSession[] = [
  { pid: 1, cwd: '/t', kind: 'interactive', sessionId: 'i', name: 'term', status: 'idle' },
  { pid: 2, cwd: '/b', kind: 'background', bgId: 'abcdef12', sessionId: 'b', name: 'bg', status: 'idle' },
];
function list(p: { usage?: Usage; count?: number; open?: boolean; collapsed?: boolean; onOverview?: () => void } = {}) {
  return render(
    <LangProvider lang="en">
      <SessionList
        connected={[{ sessionId: 'a', name: 'Alpha', cwd: '/a', state: 'idle', pendingAppMessageIds: [] } as SessionView]}
        others={others}
        usage={p.usage}
        unread={{}}
        selectedId={null}
        onSelect={() => {}}
        onLanguage={() => {}}
        collapsed={p.collapsed}
        onOverview={p.onOverview ?? (() => {})}
        overviewOpen={p.open}
        waitingCount={p.count}
      />
    </LangProvider>,
  );
}

describe('overview button', () => {
  it('icon only, named "Overview", no count at zero; shows without the usage meter', () => {
    list();
    const b = screen.getByTestId('overview-button');
    expect(b).toHaveAccessibleName('Overview');
    expect(b).toHaveAttribute('title', 'Overview');
    expect(b).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('overview-count')).toBeNull();
    expect(screen.queryByRole('button', { name: /5-hour usage/ })).toBeNull();
  });
  it('the count of waiting sessions, capped at 99+, in the name too; pressed while open', async () => {
    const onOverview = vi.fn();
    const user = userEvent.setup();
    const { unmount } = list({ count: 3, open: true, usage, onOverview });
    const b = screen.getByTestId('overview-button');
    expect(b).toHaveAccessibleName('Overview, 3 waiting for you');
    expect(screen.getByTestId('overview-count')).toHaveTextContent('3');
    expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /5-hour usage/ })).toBeInTheDocument();
    await user.click(b);
    expect(onOverview).toHaveBeenCalledTimes(1);
    unmount();
    list({ count: 120 });
    expect(screen.getByTestId('overview-count')).toHaveTextContent('99+');
  });
  it('stays in the collapsed list', () => {
    list({ collapsed: true, usage, count: 1 });
    expect(screen.getByTestId('overview-button')).toBeInTheDocument();
  });
  it('the list keeps only interactive sessions in "Other open sessions"', async () => {
    const user = userEvent.setup();
    list();
    await user.click(screen.getByRole('button', { name: 'Other open sessions (1)' }));
    const section = screen.getByText('term').closest('section') as HTMLElement;
    expect(within(section).queryByText('bg')).toBeNull();
  });
});
