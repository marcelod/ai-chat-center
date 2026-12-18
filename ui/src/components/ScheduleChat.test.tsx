import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SchedulesResponse } from '@shared/schedules';
import { LangProvider } from '../i18n';
import { SchedulesPanel, type ScheduleActions, type SchedulesView } from './SchedulesPanel';
import type { AskDraft } from './ScheduleChat';

// Spec 2026-12-12-scheduled-tasks, screen 10: configure with Claude. Claude only fills the draft; the form's
// confirmation activates it.

const data: SchedulesResponse = { schedules: [], osScheduler: 'cron', maxKeepRuns: 200 };
const actions = (): ScheduleActions => ({
  create: vi.fn(async () => ({ id: 'new000000001' })),
  update: vi.fn(),
  remove: vi.fn(),
  pause: vi.fn(),
  run: vi.fn(),
  decide: vi.fn(),
  checkFolder: vi.fn(async (cwd: string) => ({ cwd, trusted: true })),
  loadFolders: vi.fn(async () => [{ cwd: '/home/u/other', lastUsed: 'x' }]),
  browse: vi.fn(),
});

function Harness({ ask, a }: { ask: AskDraft; a: ScheduleActions }) {
  const [view, setView] = useState<SchedulesView>({ kind: 'form' });
  return (
    <LangProvider lang="en">
      <SchedulesPanel data={data} view={view} onView={setView} onClose={() => {}} onOpenRun={() => {}} actions={a} refresh={async () => {}} askDraft={ask} />
    </LangProvider>
  );
}

describe('Configure with Claude (screen 10)', () => {
  it('the form links to the chat; Claude fills the draft; Review and activate opens the confirmation', async () => {
    const user = userEvent.setup();
    const a = actions();
    const ask = vi.fn<AskDraft>(async (messages) =>
      messages.length === 1
        ? { reply: 'Which folder and what time?', draft: { name: 'Changelog', prompt: 'Read the changelog' } }
        : { reply: 'Done, review it.', draft: { name: 'Changelog', prompt: 'Read the changelog', cwd: '/home/u/proj', time: '08:07', frequency: { kind: 'daily' }, mode: 'auto' } },
    );
    render(<Harness ask={ask} a={a} />);
    await user.click(screen.getByRole('button', { name: 'Configure with Claude instead' }));
    expect(screen.getByTestId('schedule-chat')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message to Claude'), 'read the changelog every morning{Enter}');
    expect(await screen.findByText('Which folder and what time?')).toBeInTheDocument();
    expect(within(screen.getByTestId('schedule-draft')).getByText('Changelog')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message to Claude'), '~/proj at 8:07{Enter}');
    await screen.findByText('Done, review it.');
    expect(ask).toHaveBeenLastCalledWith(
      [
        { role: 'user', text: 'read the changelog every morning' },
        { role: 'assistant', text: 'Which folder and what time?' },
        { role: 'user', text: '~/proj at 8:07' },
      ],
      { name: 'Changelog', prompt: 'Read the changelog' },
    );
    expect(a.create).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Review and activate' }));
    const dialog = await screen.findByTestId('schedule-confirm');
    expect(dialog).toHaveTextContent('Activate "Changelog"?');
    expect(a.create).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(a.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Changelog', cwd: '/home/u/proj', time: '08:07', mode: 'auto' })));
  });

  it('keeps working where scrollIntoView returns a promise (Chrome 154): sending and leaving for the form', async () => {
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown };
    const had = Object.prototype.hasOwnProperty.call(proto, 'scrollIntoView');
    const before = proto.scrollIntoView;
    proto.scrollIntoView = () => Promise.resolve();
    try {
      const user = userEvent.setup();
      const ask = vi.fn<AskDraft>(async () => ({ reply: 'Which folder?', draft: { name: 'Daily' } }));
      render(<Harness ask={ask} a={actions()} />);
      await user.click(screen.getByRole('button', { name: 'Configure with Claude instead' }));
      await user.type(screen.getByLabelText('Message to Claude'), 'every morning{Enter}');
      expect(await screen.findByText('Which folder?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Fill it in myself' }));
      expect(screen.getByTestId('schedule-form')).toBeInTheDocument();
    } finally {
      if (had) proto.scrollIntoView = before;
      else delete proto.scrollIntoView;
    }
  });

  it('a failed answer says so; the draft opens in the form to finish by hand', async () => {
    const user = userEvent.setup();
    const ask = vi.fn<AskDraft>(async () => Promise.reject(Object.assign(new Error('502'), { code: 'draft-unreadable' })));
    render(<Harness ask={ask} a={actions()} />);
    await user.click(screen.getByRole('button', { name: 'Configure with Claude instead' }));
    await user.type(screen.getByLabelText('Message to Claude'), 'x{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent("Claude's answer could not be read");
    await user.click(screen.getByRole('button', { name: 'Open in the form' }));
    expect(screen.getByTestId('schedule-form')).toBeInTheDocument();
  });
  it('claude nowhere (claude-missing) says so', async () => {
    const user = userEvent.setup();
    const ask = vi.fn<AskDraft>(async () => Promise.reject(Object.assign(new Error('503'), { code: 'claude-missing' })));
    render(<Harness ask={ask} a={actions()} />);
    await user.click(screen.getByRole('button', { name: 'Configure with Claude instead' }));
    await user.type(screen.getByLabelText('Message to Claude'), 'x{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent("can't find the claude command");
  });
});
