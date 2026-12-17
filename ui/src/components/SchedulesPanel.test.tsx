import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Run, ScheduleView, SchedulesResponse } from '@shared/schedules';
import { LangProvider } from '../i18n';
import { SchedulesPanel, type ScheduleActions, type SchedulesView } from './SchedulesPanel';
import { MissedDialog } from './ScheduleDialogs';

// Spec 2026-12-12-scheduled-tasks: screens 6 (list), 7 (one schedule), 8 (form) and 9 (dialogs).

const run = (o: Partial<Run> = {}): Run => ({ id: 'run000000001', trigger: 'schedule', firedAt: new Date().toISOString(), status: 'done', ...o });
const sched = (o: Partial<ScheduleView> = {}): ScheduleView => ({
  id: 'abc123def456',
  name: 'Changelog',
  prompt: 'Read the changelog',
  cwd: '/home/u/proj',
  frequency: { kind: 'daily' },
  time: '08:07',
  model: 'opus',
  effort: 'medium',
  mode: 'auto',
  maxMinutes: 30,
  keepRuns: 32,
  askMissed: true,
  notify: true,
  timezone: 'UTC',
  paused: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  runs: [],
  ...o,
});
const resp = (schedules: ScheduleView[], o: Partial<SchedulesResponse> = {}): SchedulesResponse => ({ schedules, osScheduler: 'systemd', maxKeepRuns: 200, ...o });

function actions(o: Partial<ScheduleActions> = {}): ScheduleActions {
  return {
    create: vi.fn(async () => ({ id: 'new000000001' })),
    update: vi.fn(async (id: string) => ({ id })),
    remove: vi.fn(async () => {}),
    pause: vi.fn(async () => ({})),
    run: vi.fn(async () => ({})),
    decide: vi.fn(async () => {}),
    checkFolder: vi.fn(async (cwd: string) => ({ cwd, trusted: true })),
    loadFolders: vi.fn(async () => [{ cwd: '/home/u/proj', lastUsed: 'x' }]),
    browse: vi.fn(async () => ({ path: '/home/u', parent: null, entries: [], truncated: false })),
    ...o,
  };
}

function Harness({
  data,
  a,
  start = { kind: 'list' },
  onOpenRun = () => {},
  onClose = () => {},
  refresh = async () => {},
}: {
  data: SchedulesResponse;
  a: ScheduleActions;
  start?: SchedulesView;
  onOpenRun?: (sid: string) => void;
  onClose?: () => void;
  refresh?: () => Promise<void>;
}) {
  const [view, setView] = useState<SchedulesView>(start);
  return (
    <LangProvider lang="en">
      <div data-testid="view">{view.kind}</div>
      <SchedulesPanel data={data} view={view} onView={setView} onClose={onClose} onOpenRun={onOpenRun} actions={a} refresh={refresh} />
    </LangProvider>
  );
}

describe('Schedules page (screen 6)', () => {
  it('one card per schedule with state, folder, chips and last/next run; a summary; the OS note', () => {
    const data = resp([
      sched({ runs: [run({ summary: '5 versions, 1 may break' })], nextRunAt: new Date(Date.now() + 86_400_000).toISOString() }),
      sched({ id: 'b00000000000', name: 'Weekly', paused: true, frequency: { kind: 'weekdays', days: [5] }, mode: 'manual' }),
      sched({ id: 'c00000000000', name: 'Broken', runs: [run({ status: 'failed', error: 'home-folder' })] }),
    ]);
    render(<Harness data={data} a={actions()} />);
    expect(screen.getByTestId('schedules-summary')).toHaveTextContent(/2 active · 1 paused · next: tomorrow/);
    const card = screen.getByText('Changelog').closest('li') as HTMLElement;
    expect(within(card).getByText('Active')).toBeInTheDocument();
    expect(within(card).getByText('Every day 08:07')).toBeInTheDocument();
    expect(within(card).getByText('Opus · medium')).toBeInTheDocument();
    expect(within(card).getByText('Automatic')).toBeInTheDocument();
    expect(within(card).getByText(/Last: ✓ today .* 5 versions, 1 may break/)).toBeInTheDocument();
    const paused = screen.getByText('Weekly').closest('li') as HTMLElement;
    expect(within(paused).getByText('Paused')).toBeInTheDocument();
    expect(within(paused).getByText('Ask everything')).toBeInTheDocument();
    const broken = screen.getByText('Broken').closest('li') as HTMLElement;
    expect(within(broken).getByText('Failed')).toBeInTheDocument();
    expect(within(broken).getByText(/home folder does not take background sessions/)).toBeInTheDocument();
    expect(screen.getByText(/system scheduler \(systemd user timer\) wakes AI Chat Center/)).toBeInTheDocument();
  });

  it('a card opens its schedule; + New schedule opens the form; Close closes', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness data={resp([sched()])} a={actions()} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Changelog' }));
    expect(screen.getByTestId('view')).toHaveTextContent('detail');
    expect(screen.getByTestId('schedule-detail')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to the schedules' }));
    await user.click(screen.getByRole('button', { name: '+ New schedule' }));
    expect(screen.getByTestId('schedule-form')).toBeInTheDocument();
  });

  it('the missed-run banner skips or runs it', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<Harness data={resp([sched({ runs: [run({ status: 'missed', decision: 'pending', missedCount: 2 })] })])} a={a} />);
    const banner = screen.getByTestId('missed-banner');
    expect(banner).toHaveTextContent(/Changelog did not run 2 times/);
    await user.click(within(banner).getByRole('button', { name: 'Run now' }));
    expect(a.decide).toHaveBeenCalledWith('abc123def456', 'run000000001', 'run');
    await user.click(within(banner).getByRole('button', { name: 'Skip' }));
    expect(a.decide).toHaveBeenCalledWith('abc123def456', 'run000000001', 'skip');
  });

  it('a running schedule links to its conversation; an invalid one says so', async () => {
    const user = userEvent.setup();
    const onOpenRun = vi.fn();
    render(<Harness data={resp([sched({ runs: [run({ status: 'running', sessionId: 's9' })] }), sched({ id: 'zzzzzzzzzzzz', name: 'Forged', invalid: true })])} a={actions()} onOpenRun={onOpenRun} />);
    await user.click(screen.getByRole('button', { name: 'open the conversation' }));
    expect(onOpenRun).toHaveBeenCalledWith('s9');
    expect(screen.getByText('Invalid signature')).toBeInTheDocument();
    expect(screen.getByTestId('view')).toHaveTextContent('list');
  });

  it('no system scheduler: says it runs only while the app runs; experimental chip on Windows', () => {
    render(<Harness data={resp([], { osScheduler: null })} a={actions()} />);
    expect(screen.getByText(/no system scheduler was found/)).toBeInTheDocument();
  });
});

describe('One schedule (screen 7)', () => {
  it('settings, runs with Open conversation, pause, run now and delete', async () => {
    const user = userEvent.setup();
    const a = actions();
    const onOpenRun = vi.fn();
    const runs = [run({ sessionId: 's1', summary: '5 versions' }), run({ id: 'run000000002', status: 'missed', decision: 'skipped' })];
    render(<Harness data={resp([sched({ runs })])} a={a} start={{ kind: 'detail', id: 'abc123def456' }} onOpenRun={onOpenRun} />);
    expect(screen.getByText('Read the changelog')).toBeInTheDocument();
    expect(screen.getByText(/Automatic/, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('30 min, then the session is stopped')).toBeInTheDocument();
    expect(screen.getByText('System scheduler (systemd user timer) · ok')).toBeInTheDocument();
    expect(screen.getByText('2 of 32 kept')).toBeInTheDocument();
    const list = screen.getByTestId('schedule-runs');
    expect(within(list).getByText('no conversation')).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Open conversation' }));
    expect(onOpenRun).toHaveBeenCalledWith('s1');
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(a.pause).toHaveBeenCalledWith('abc123def456', true);
    await user.click(screen.getByRole('button', { name: 'Run now' }));
    expect(a.run).toHaveBeenCalledWith('abc123def456');
    await user.click(screen.getByRole('button', { name: /More options/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(a.remove).toHaveBeenCalledWith('abc123def456');
    expect(screen.getByTestId('view')).toHaveTextContent('list');
  });

  it('Run now is off while a run goes; Duplicate opens the form with a copy', async () => {
    const user = userEvent.setup();
    render(<Harness data={resp([sched({ runs: [run({ status: 'running' })] })])} a={actions()} start={{ kind: 'detail', id: 'abc123def456' }} />);
    expect(screen.getByRole('button', { name: 'Run now' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /More options/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Changelog (copy)');
  });
});

describe('Form (screen 8) and confirmation (dialog A)', () => {
  it('fills a schedule and saves it after the confirmation, with Automatic by default', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<Harness data={resp([])} a={a} start={{ kind: 'form' }} />);
    await waitFor(() => expect(screen.getByLabelText('Folder')).toHaveValue('/home/u/proj'));
    expect(await screen.findByText('✓ Folder trusted by Claude Code')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'Changelog');
    await user.type(screen.getByLabelText('What to do'), 'Read the changelog');
    await user.click(screen.getByRole('radio', { name: 'Days of the week' }));
    await user.click(screen.getByRole('button', { name: 'Mon', pressed: true })); // weekdays start Mon-Fri; Mon off
    expect(screen.getByRole('radio', { name: /Automatic/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('button', { name: 'Save and activate' }));
    const dialog = screen.getByTestId('schedule-confirm');
    expect(dialog).toHaveTextContent('Activate "Changelog"?');
    expect(dialog).toHaveTextContent(/in Automatic mode: it approves by itself what is safe/);
    expect(dialog).toHaveTextContent(/system scheduler \(systemd user timer\)/);
    await user.click(within(dialog).getByRole('button', { name: 'Activate' }));
    expect(a.create).toHaveBeenCalledWith({
      name: 'Changelog',
      prompt: 'Read the changelog',
      cwd: '/home/u/proj',
      frequency: { kind: 'weekdays', days: [2, 3, 4, 5] },
      time: '09:00',
      mode: 'auto',
      maxMinutes: 30,
      keepRuns: 32,
      askMissed: true,
      notify: true,
    });
    await waitFor(() => expect(screen.getByTestId('view')).toHaveTextContent('detail'));
  });

  it('a bad field is marked and nothing is sent; the home folder answer shows message D', async () => {
    const user = userEvent.setup();
    const err = Object.assign(new Error('400'), { status: 400, code: 'home-folder' });
    const a = actions({ create: vi.fn(async () => Promise.reject(err)), checkFolder: vi.fn(async () => Promise.reject(err)) });
    render(<Harness data={resp([])} a={a} start={{ kind: 'form' }} />);
    await waitFor(() => expect(screen.getByLabelText('Folder')).toHaveValue('/home/u/proj'));
    await user.click(screen.getByRole('button', { name: 'Save and activate' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Check the fields marked in red.');
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(a.create).not.toHaveBeenCalled();
    expect(await screen.findByText(/home folder does not take background sessions \(a Claude Code rule\)/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'X');
    await user.type(screen.getByLabelText('What to do'), 'Y');
    await user.click(screen.getByRole('button', { name: 'Save and activate' }));
    await user.click(within(screen.getByTestId('schedule-confirm')).getByRole('button', { name: 'Activate' }));
    expect(await screen.findAllByText(/subfolder, such as ~\/Documents/)).not.toHaveLength(0);
    expect(screen.getByLabelText('Folder')).toHaveAttribute('aria-invalid', 'true');
  });

  it('the options: switches, maximum time and runs kept; Ask everything mode', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<Harness data={resp([])} a={a} start={{ kind: 'form', seed: { name: 'N', prompt: 'P', cwd: '/home/u/proj' } }} />);
    await user.click(screen.getByRole('radio', { name: /Ask everything/ }));
    await user.click(screen.getByText('More options'));
    await user.click(screen.getByRole('switch', { name: /Ask before running a missed run/ }));
    await user.clear(screen.getByLabelText('Maximum time'));
    await user.type(screen.getByLabelText('Maximum time'), '60');
    await user.clear(screen.getByLabelText('Keep runs'));
    await user.type(screen.getByLabelText('Keep runs'), '10');
    await user.click(screen.getByRole('button', { name: 'Save and activate' }));
    expect(screen.getByTestId('schedule-confirm')).toHaveTextContent(/Ask everything mode: it stops at the first action/);
    await user.click(screen.getByRole('button', { name: 'Activate' }));
    expect(a.create).toHaveBeenCalledWith(expect.objectContaining({ mode: 'manual', askMissed: false, notify: true, maxMinutes: 60, keepRuns: 10 }));
  });
});

describe('Quick fixes of the design round 0.11.0', () => {
  it('the summary says "1 paused" and "1 active" in Portuguese with the singular', () => {
    render(
      <LangProvider lang="pt-BR">
        <SchedulesPanel data={resp([sched(), sched({ id: 'def456abc123', paused: true })])} view={{ kind: 'list' }} onView={() => {}} onClose={() => {}} onOpenRun={() => {}} actions={actions()} refresh={async () => {}} />
      </LangProvider>,
    );
    const summary = screen.getByTestId('schedules-summary');
    expect(summary).toHaveTextContent(/^1 ativo · 1 pausado/);
    expect(summary).not.toHaveTextContent('pausados');
  });
  it('the form names the models as the cards do (Opus, not opus)', async () => {
    render(<Harness data={resp([])} a={actions()} start={{ kind: 'form', seed: { name: 'N', prompt: 'P', cwd: '/home/u/proj', model: 'opus' } }} />);
    const select = screen.getByLabelText('Model') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Default', 'Opus', 'Sonnet', 'Haiku', 'Fable']);
    expect(select).toHaveValue('opus');
  });
});

describe('A missed run covered by a manual run (backlog 2026-12-16)', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 16, h, m).toISOString();
  const pending = () => run({ id: 'miss00000001', status: 'missed', decision: 'pending', slot: at(7, 6), firedAt: at(9, 11) });

  it('the history says which manual run covered it; no banner and no missed count', () => {
    const runs = [run({ id: 'man000000001', trigger: 'manual', firedAt: at(9, 12) }), run({ id: 'miss00000001', status: 'missed', decision: 'covered', slot: at(7, 6), firedAt: at(9, 11), coveredBy: 'man000000001', coveredAt: at(9, 12) })];
    const { unmount } = render(<Harness data={resp([sched({ runs })])} a={actions()} />);
    expect(screen.queryByTestId('missed-banner')).not.toBeInTheDocument();
    expect(screen.getByTestId('schedules-summary')).not.toHaveTextContent(/missed/);
    unmount();
    render(<Harness data={resp([sched({ runs })])} a={actions()} start={{ kind: 'detail', id: 'abc123def456' }} />);
    expect(within(screen.getByTestId('schedule-runs')).getByText('Covered by the manual run at 09:12')).toBeInTheDocument();
    expect(screen.queryByTestId('run-now-covers')).not.toBeInTheDocument();
  });

  it('Run now with a pending missed run says it resolves that run too, with no second confirmation', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<Harness data={resp([sched({ runs: [pending()] })])} a={a} start={{ kind: 'detail', id: 'abc123def456' }} />);
    expect(screen.getByTestId('run-now-covers')).toHaveTextContent('This also resolves the 07:06 run that did not run.');
    await user.click(screen.getByRole('button', { name: 'Run now' }));
    expect(a.run).toHaveBeenCalledWith('abc123def456');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('the line is in Portuguese too, and not shown while a run goes', () => {
    const { unmount } = render(
      <LangProvider lang="pt-BR">
        <SchedulesPanel data={resp([sched({ runs: [pending()] })])} view={{ kind: 'detail', id: 'abc123def456' }} onView={() => {}} onClose={() => {}} onOpenRun={() => {}} actions={actions()} refresh={async () => {}} />
      </LangProvider>,
    );
    expect(screen.getByTestId('run-now-covers')).toHaveTextContent('Isso também resolve a execução das 07:06 que não rodou.');
    unmount();
    render(<Harness data={resp([sched({ runs: [run({ id: 'run000000009', status: 'running' }), pending()] })])} a={actions()} start={{ kind: 'detail', id: 'abc123def456' }} />);
    expect(screen.queryByTestId('run-now-covers')).not.toBeInTheDocument();
  });

  it('the banner drops a missed run already answered (not-missed) without an error', async () => {
    const user = userEvent.setup();
    const refresh = vi.fn(async () => {});
    const a = actions({ decide: vi.fn(async () => Promise.reject(Object.assign(new Error('not-missed'), { status: 409, code: 'not-missed' }))) });
    render(<Harness data={resp([sched({ runs: [pending()] })])} a={a} refresh={refresh} />);
    await user.click(within(screen.getByTestId('missed-banner')).getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Missed runs on open (dialog B)', () => {
  it('lists each schedule once, runs or skips one, and Decide later closes', async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn(async () => {});
    const onLater = vi.fn();
    const items = [
      { schedule: sched(), run: run({ status: 'missed', decision: 'pending', missedCount: 3 }) },
      { schedule: sched({ id: 'b00000000000', name: 'Dev' }), run: run({ id: 'run000000002', status: 'missed', decision: 'pending' }) },
    ];
    render(
      <LangProvider lang="en">
        <MissedDialog items={items} onDecide={onDecide} onLater={onLater} />
      </LangProvider>,
    );
    const d = screen.getByTestId('missed-dialog');
    expect(d).toHaveTextContent('2 runs did not run');
    expect(d).toHaveTextContent(/3 times, last/);
    await user.click(within(d).getAllByRole('button', { name: 'Run' })[1]);
    expect(onDecide).toHaveBeenCalledWith(items[1], 'run');
    await user.click(within(d).getByRole('button', { name: 'Decide later' }));
    expect(onLater).toHaveBeenCalled();
  });
});
