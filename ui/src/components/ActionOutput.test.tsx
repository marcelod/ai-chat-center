import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChatEvent, SessionView, SubagentInfo, ToolAction } from '@shared/types';
import { LangProvider } from '../i18n';
import { ActionsGroup } from './ActionsGroup';
import { ChatView } from './ChatView';
import type { PanelApi } from './SidePanel';

// Backlog idea 33: a failed action opens the last lines of its output.

const wrap = (n: React.ReactNode) => <LangProvider lang="en">{n}</LangProvider>;
const failed: ToolAction = { toolUseId: 't1', name: 'Bash', summary: 'ls nope; make', result: "ls: cannot access 'nope'\nbuilt ok", isError: true };
const worked: ToolAction = { toolUseId: 't2', name: 'Read', summary: 'src/a.ts', result: 'file text' };

async function openGroup(items: ToolAction[]) {
  const r = render(wrap(<ActionsGroup items={items} />));
  await userEvent.click(screen.getByRole('button', { name: /actions?/ }));
  return r;
}

describe('a failed action shows its output', () => {
  it('is closed by default; a click opens the output below the row, another closes it', async () => {
    const { container } = await openGroup([failed, worked]);
    const row = screen.getByRole('button', { name: /Bash.*ls nope; make.*error.*output/ });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('[data-action-output]')).toBeNull();
    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    const out = container.querySelector('[data-action-output]')!;
    expect(out.querySelector('pre')).toHaveTextContent("ls: cannot access 'nope'");
    expect(row.getAttribute('aria-controls')).toBe(out.id);
    expect(screen.queryByText(/Only the last lines/)).toBeNull();
    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('[data-action-output]')).toBeNull();
  });

  it('opens and closes with Enter and Space', async () => {
    const { container } = await openGroup([failed]);
    const row = screen.getByRole('button', { name: /Bash.*error/ });
    row.focus();
    await userEvent.keyboard('{Enter}');
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('[data-action-output] pre')).toBeTruthy();
    await userEvent.keyboard(' ');
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('[data-action-output]')).toBeNull();
  });

  it('an action that worked, one still running and a failed one with no output do not open', async () => {
    const running: ToolAction = { toolUseId: 't3', name: 'Grep', summary: 'x' };
    const empty: ToolAction = { toolUseId: 't4', name: 'Glob', summary: '*.ts', result: '', isError: true };
    const { container } = await openGroup([worked, running, empty]);
    expect(screen.getAllByRole('button')).toHaveLength(1); // the group only
    expect(container.querySelector('[data-action-output]')).toBeNull();
    expect(screen.queryByText('file text')).toBeNull();
  });

  it('says when only the last lines were kept', async () => {
    await openGroup([{ ...failed, resultTruncated: true }]);
    await userEvent.click(screen.getByRole('button', { name: /Bash.*error/ }));
    expect(screen.getByText('Only the last lines of the output are shown.')).toBeTruthy();
  });

  it('masks the app link and key again before showing them', async () => {
    const tok = 'ab'.repeat(32);
    const { container } = await openGroup([{ ...failed, result: `http://127.0.0.1:7777/#token=${tok}\nAI Chat Center key: k-123456789` }]);
    await userEvent.click(screen.getByRole('button', { name: /Bash.*error/ }));
    const pre = container.querySelector('[data-action-output] pre')!;
    expect(pre.textContent).toContain('#token=••••');
    expect(pre.textContent).not.toContain(tok);
    expect(pre.textContent).not.toContain('k-123456789');
  });

  it('`!` shell output still shows at once (no button), with the cut note when cut', async () => {
    const shell: ToolAction = { toolUseId: 's', name: 'Shell', summary: 'false', result: 'boom', isError: true, resultTruncated: true };
    await openGroup([shell]);
    expect(screen.getByText('boom')).toBeTruthy();
    expect(screen.getByText('Only the last lines of the output are shown.')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1); // the group only
  });
});

describe("an agent's failed action (subagents panel)", () => {
  const session: SessionView = { sessionId: 's1', name: 'proj', cwd: '/home/me/proj', state: 'busy', pendingAppMessageIds: [] };
  const subEvents: ChatEvent[] = [
    { kind: 'user', id: 'u', ts: '2026-11-26T10:05:00.000Z', text: 'Find it', origin: 'terminal' },
    { kind: 'actions', id: 'x', ts: '2026-11-26T10:06:00.000Z', items: [{ ...failed, resultTruncated: true }] },
  ];
  it('opens the same way', async () => {
    const panel: PanelApi = {
      file: vi.fn(async () => new Blob([''])),
      filesExist: vi.fn(async () => []),
      subagents: vi.fn(async (): Promise<SubagentInfo[]> => [
        { id: 'a1', description: 'Finder', agentType: 'Explore', background: false, status: 'running', startedAt: '2026-11-26T10:05:00.000Z', lastActivityAt: '2026-11-26T10:29:00.000Z', lastTool: 'Bash' },
      ]),
      subagentEvents: vi.fn(async () => subEvents),
    };
    render(
      wrap(<ChatView session={session} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} panel={panel} now={() => Date.parse('2026-11-26T10:30:00.000Z')} />),
    );
    await userEvent.click(screen.getByRole('button', { name: /Show subagents/ }));
    const side = await screen.findByTestId('side-panel');
    await userEvent.click((await within(side).findAllByTestId('subagent'))[0]);
    await userEvent.click(await within(side).findByRole('button', { name: /1 action/ }));
    const row = within(side).getByRole('button', { name: /Bash.*error/ });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(within(side).getByText(/cannot access 'nope'/)).toBeTruthy();
    expect(within(side).getByText('Only the last lines of the output are shown.')).toBeTruthy();
  });
});
