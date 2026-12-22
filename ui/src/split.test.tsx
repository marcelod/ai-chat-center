import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionsResponse } from '@shared/types';

// Side-by-side conversations: two conversations at once, opened from the list's ⋮ or by dragging a row.

vi.mock('./api', () => ({
  hasToken: vi.fn(() => true),
  isPairing: vi.fn(() => false),
  ready: vi.fn(async () => true),
  onAuthLost: vi.fn(() => () => {}),
  onHubStopped: vi.fn(() => () => {}),
  getSessions: vi.fn(),
  getEvents: vi.fn(async () => []),
  getConfig: vi.fn(async () => ({ language: 'en' })),
  setConfig: vi.fn(async (c: { language: string }) => c),
  openStream: vi.fn(() => () => {}),
  sendMessage: vi.fn(),
  verifyHub: vi.fn(async () => 'ok'),
  forgetToken: vi.fn(),
  pingWindow: vi.fn(async () => null),
  searchAll: vi.fn(async () => []),
  panelApi: vi.fn(() => undefined),
  sideApi: vi.fn(() => undefined),
  getBackgroundImage: vi.fn(async () => null),
  listFolders: vi.fn(async () => []),
  WINDOW_FOCUS_EVENT: 'acc:window-focus',
}));

import * as api from './api';
import { App } from './App';
import { SESSION_MIME } from './split';

const sessions: SessionsResponse = {
  connected: [
    { sessionId: 's1', name: 'billing-api', cwd: '/home/me/billing-api', state: 'idle', pendingAppMessageIds: [] },
    { sessionId: 's2', name: 'site', cwd: '/home/me/site', state: 'idle', pendingAppMessageIds: [] },
    { sessionId: 's3', name: 'notes', cwd: '/home/me/notes', state: 'idle', pendingAppMessageIds: [] },
  ],
  others: [],
};

/** The window's inner width (the list takes 360px of it at md and up; two halves need 720px). */
function setWidth(w: number) {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true, writable: true });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

/** A DataTransfer stand-in: jsdom has none. */
function transfer() {
  const data = new Map<string, string>();
  return {
    data,
    get types() {
      return [...data.keys()];
    },
    setData: vi.fn((k: string, v: string) => void data.set(k, v)),
    getData: (k: string) => data.get(k) ?? '',
    effectAllowed: 'all',
    dropEffect: 'none',
  };
}

const row = (name: string) => screen.getAllByText(name).map((el) => el.closest('[data-session]')).find(Boolean) as HTMLElement;
const half = (place: 'left' | 'right' | 'only') => document.querySelector(`[data-half="${place}"]`) as HTMLElement | null;
const halfName = (place: 'left' | 'right' | 'only') => half(place)?.querySelector('section')?.getAttribute('aria-label');

async function openFirst(user: ReturnType<typeof userEvent.setup>, name = 'billing-api') {
  render(<App />);
  await screen.findAllByText(name);
  await user.click(row(name));
  await waitFor(() => expect(halfName('only')).toBe(name));
}

async function openBeside(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: `More options for ${name}` }));
  await user.click(screen.getByRole('menuitem', { name: 'Open beside' }));
}

beforeEach(() => {
  vi.mocked(api.getSessions).mockResolvedValue(sessions);
  vi.mocked(api.getConfig).mockResolvedValue({ language: 'en', answersFromApp: false });
  vi.mocked(api.panelApi).mockReturnValue(undefined as never);
  setWidth(1400);
});
afterEach(() => setWidth(1024));

describe('side-by-side conversations', () => {
  it('"Open beside" in a row\'s ⋮ opens it on the right, as the active half, and remembers both', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    // The open conversation has no "Open beside".
    expect(screen.queryByRole('button', { name: 'More options for billing-api' })).toBeNull();
    await openBeside(user, 'site');
    expect(screen.getByTestId('split')).toBeInTheDocument();
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('site');
    expect(half('right')).toHaveAttribute('data-active', 'true');
    expect(within(half('right')!).getByTestId('active-frame')).toBeInTheDocument();
    expect(within(half('left')!).queryByTestId('active-frame')).toBeNull();
    // Both rows are marked in the list; only the active one is the current one.
    expect(row('site')).toHaveAttribute('aria-current', 'true');
    expect(row('billing-api')).toHaveAttribute('data-beside', 'true');
    expect(screen.queryByRole('button', { name: 'More options for site' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('acc.split')!)).toEqual({ left: 's1', right: 's2', active: 'right' });
  });

  it('dropping a row on the right of the open conversation opens it beside; only the session type is carried', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    const dt = transfer();
    fireEvent.dragStart(row('site').closest('li')!, { dataTransfer: dt });
    expect(dt.setData).toHaveBeenCalledWith(SESSION_MIME, 's2');
    expect(dt.types).toEqual([SESSION_MIME]);
    const zone = await screen.findByTestId('drop-beside');
    expect(zone).toHaveTextContent('Drop to open beside');
    fireEvent.dragEnter(zone, { dataTransfer: dt });
    fireEvent.dragOver(zone, { dataTransfer: dt });
    expect(zone).toHaveAttribute('data-over', 'true');
    fireEvent.drop(zone, { dataTransfer: dt });
    expect(screen.getByTestId('split')).toBeInTheDocument();
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('site');
    expect(screen.queryByTestId('drop-beside')).toBeNull();
  });

  it('dragging the conversation already open does not offer to split; a file drag is not taken', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    const dt = transfer();
    fireEvent.dragStart(row('billing-api').closest('li')!, { dataTransfer: dt });
    await act(async () => new Promise((r) => setTimeout(r, 5)));
    expect(screen.queryByTestId('drop-beside')).toBeNull();
    fireEvent.dragEnd(row('billing-api').closest('li')!, { dataTransfer: dt });
    // A drag of another row shows the target, but a drag that carries files only is not accepted there.
    fireEvent.dragStart(row('site').closest('li')!, { dataTransfer: transfer() });
    const zone = await screen.findByTestId('drop-beside');
    const files = { types: ['Files'], getData: () => '', dropEffect: 'none' };
    fireEvent.dragOver(zone, { dataTransfer: files });
    expect(zone).not.toHaveAttribute('data-over');
    fireEvent.drop(zone, { dataTransfer: files });
    expect(screen.queryByTestId('split')).toBeNull();
  });

  it('a click in the list replaces the active half; a click in the other half makes it the active one', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    await user.click(row('notes'));
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('notes');
    fireEvent.pointerDown(within(half('left')!).getByRole('log'));
    expect(half('left')).toHaveAttribute('data-active', 'true');
    expect(half('right')).toHaveAttribute('data-active', 'false');
    await user.click(row('site'));
    expect(halfName('left')).toBe('site');
    expect(halfName('right')).toBe('notes');
    // The row of the other half's conversation makes that half active instead of opening it twice.
    await user.click(row('notes'));
    expect(halfName('left')).toBe('site');
    expect(halfName('right')).toBe('notes');
    expect(half('right')).toHaveAttribute('data-active', 'true');
    expect(JSON.parse(localStorage.getItem('acc.split')!)).toEqual({ left: 's2', right: 's3', active: 'right' });
  });

  it('a conversation dropped on a half takes it, as the active one', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    const dt = transfer();
    fireEvent.dragStart(row('notes').closest('li')!, { dataTransfer: dt });
    await waitFor(() => expect(screen.getAllByTestId('drop-here')).toHaveLength(2));
    const leftZone = within(half('left')!).getByTestId('drop-here');
    fireEvent.dragOver(leftZone, { dataTransfer: dt });
    fireEvent.drop(leftZone, { dataTransfer: dt });
    expect(halfName('left')).toBe('notes');
    expect(halfName('right')).toBe('site');
    expect(half('left')).toHaveAttribute('data-active', 'true');
  });

  it('the X of a half closes it: the other one stays alone and the split is forgotten', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    expect(screen.getAllByRole('button', { name: 'Close this side' })).toHaveLength(2);
    await user.click(within(half('right')!).getByRole('button', { name: 'Close this side' }));
    expect(screen.queryByTestId('split')).toBeNull();
    expect(halfName('only')).toBe('billing-api');
    expect(screen.queryByRole('button', { name: 'Close this side' })).toBeNull();
    expect(localStorage.getItem('acc.split')).toBeNull();
    // Closing the left (inactive or not) keeps the right one.
    await openBeside(user, 'notes');
    await user.click(within(half('left')!).getByRole('button', { name: 'Close this side' }));
    expect(halfName('only')).toBe('notes');
  });

  it('a narrow window shows the active conversation with a switch to the other; widening brings both back', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    setWidth(1000);
    expect(screen.queryByTestId('split')).toBeNull();
    expect(halfName('only')).toBe('site');
    expect(document.querySelectorAll('[data-half]')).toHaveLength(1);
    const bar = screen.getByTestId('split-switch');
    expect(within(bar).getByRole('button', { name: 'site' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(bar).getByRole('button', { name: 'Show the other conversation: billing-api' }));
    expect(halfName('only')).toBe('billing-api');
    setWidth(1400);
    expect(screen.queryByTestId('split-switch')).toBeNull();
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('site');
    expect(half('left')).toHaveAttribute('data-active', 'true');
  });

  it('reopens with the remembered pair and divider; one gone: the other alone, the pair forgotten', async () => {
    localStorage.setItem('acc.split', JSON.stringify({ left: 's1', right: 's3', active: 'left' }));
    localStorage.setItem('acc.splitRatio', '0.6');
    const first = render(<App />);
    await waitFor(() => expect(screen.queryByTestId('split')).toBeInTheDocument());
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('notes');
    expect(half('left')).toHaveAttribute('data-active', 'true');
    expect(half('left')!.style.flex).toBe('0 0 60%');
    first.unmount();

    localStorage.setItem('acc.split', JSON.stringify({ left: 's1', right: 'gone', active: 'right' }));
    render(<App />);
    await waitFor(() => expect(halfName('only')).toBe('billing-api'));
    expect(screen.queryByTestId('split')).toBeNull();
    expect(localStorage.getItem('acc.split')).toBeNull();
  });

  it('the divider is a separator that the arrow keys, Home and End move, within the halves\' minimum', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    const divider = screen.getByRole('separator', { name: 'Width of the two conversations' });
    expect(divider).toHaveAttribute('aria-valuenow', '50');
    // 1400 - 360 (list) = 1040 for both halves; each keeps 360.
    expect(divider).toHaveAttribute('aria-valuemin', '35');
    expect(divider).toHaveAttribute('aria-valuemax', '65');
    divider.focus();
    await user.keyboard('{ArrowRight}');
    expect(divider).toHaveAttribute('aria-valuenow', '52');
    expect(localStorage.getItem('acc.splitRatio')).toBe('0.52');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(divider).toHaveAttribute('aria-valuenow', '48');
    await user.keyboard('{End}');
    expect(divider).toHaveAttribute('aria-valuenow', '65');
    await user.keyboard('{ArrowRight}');
    expect(divider).toHaveAttribute('aria-valuenow', '65');
    await user.keyboard('{Home}');
    expect(divider).toHaveAttribute('aria-valuenow', '35');
    expect(half('left')!.style.flex).toMatch(/^0 0 34\.6/);
  });

  it('Escape closes the side panel of the active half only', async () => {
    vi.mocked(api.panelApi).mockClear();
    vi.mocked(api.panelApi).mockImplementation(
      () =>
        ({
          file: vi.fn(async () => new Blob([''])),
          filesExist: vi.fn(async () => []),
          listFolder: vi.fn(async () => ({ path: '', entries: [], truncated: false })),
        }) as never,
    );
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    const openFiles = async (place: 'left' | 'right') => {
      await user.click(within(half(place)!).getByRole('button', { name: 'Conversation actions' }));
      await user.click(within(half(place)!).getByRole('menuitem', { name: 'Files' }));
      await within(half(place)!).findByTestId('side-panel');
    };
    await openFiles('left');
    await openFiles('right');
    expect(half('right')).toHaveAttribute('data-active', 'true');
    await user.keyboard('{Escape}');
    expect(within(half('right')!).queryByTestId('side-panel')).toBeNull();
    expect(within(half('left')!).getByTestId('side-panel')).toBeInTheDocument();
    fireEvent.pointerDown(within(half('left')!).getByRole('log'));
    await user.keyboard('{Escape}');
    expect(within(half('left')!).queryByTestId('side-panel')).toBeNull();
    // Each conversation kept its own loaders while the active half changed: nothing reloads on a click.
    expect(vi.mocked(api.panelApi).mock.calls.filter(([sid]) => sid === 's1')).toHaveLength(1);
    expect(vi.mocked(api.panelApi).mock.calls.filter(([sid]) => sid === 's2')).toHaveLength(1);
  });

  it('the overview takes the whole area and, closed, brings the two conversations back', async () => {
    const user = userEvent.setup();
    await openFirst(user);
    await openBeside(user, 'site');
    await user.click(screen.getByRole('button', { name: /^Overview/ }));
    expect(screen.queryByTestId('split')).toBeNull();
    expect(screen.getByTestId('overview')).toBeInTheDocument();
    // The pair is still remembered while a page takes the area.
    expect(JSON.parse(localStorage.getItem('acc.split')!)).toEqual({ left: 's1', right: 's2', active: 'right' });
    await user.click(screen.getByRole('button', { name: /^Overview/ }));
    expect(screen.getByTestId('split')).toBeInTheDocument();
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('site');
    // Leaving the overview for the other half's conversation: the same two, with that one active.
    await user.click(screen.getByRole('button', { name: /^Overview/ }));
    await user.click(row('billing-api'));
    expect(halfName('left')).toBe('billing-api');
    expect(halfName('right')).toBe('site');
    expect(half('left')).toHaveAttribute('data-active', 'true');
    // And for a third one: it takes the active half.
    await user.click(screen.getByRole('button', { name: /^Overview/ }));
    await user.click(row('notes'));
    expect(halfName('left')).toBe('notes');
    expect(halfName('right')).toBe('site');
  });
});
