import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, ProviderChange, SessionsResponse } from '@shared/types';

vi.mock('./api', () => ({
  getSessions: vi.fn(),
  getEvents: vi.fn(),
  sendMessage: vi.fn(),
  openStream: vi.fn(),
  verifyHub: vi.fn(),
  forgetToken: vi.fn(),
  removeSession: vi.fn(),
  editQueued: vi.fn(),
  cancelQueued: vi.fn(),
  resendQueued: vi.fn(),
  restoreQueued: vi.fn(),
  sendQueuedNow: vi.fn(),
}));

import * as api from './api';
import { LOST_MS, mergeEvents, nextDelay, useLiveSessions } from './useLiveSessions';

const sessions: SessionsResponse = {
  connected: [
    { sessionId: 's1', name: 'one', cwd: '/a', state: 'idle', pendingAppMessageIds: [] },
    { sessionId: 's2', name: 'two', cwd: '/b', state: 'idle', pendingAppMessageIds: [] },
  ],
  others: [],
};
const a = (id: string, ts: string, text = id): ChatEvent => ({ kind: 'assistant', id, ts, text });

let push: (c: ProviderChange) => void;
let handlers: { onOpen?: () => void; onError?: () => void };

beforeEach(() => {
  vi.mocked(api.verifyHub).mockResolvedValue('ok');
  vi.mocked(api.forgetToken).mockReset();
  vi.mocked(api.getSessions).mockResolvedValue(sessions);
  vi.mocked(api.getEvents).mockResolvedValue([a('e1', '2026-01-01T10:00:00Z')]);
  vi.mocked(api.openStream).mockImplementation((cb, h) => {
    push = cb;
    handlers = h ?? {};
    return () => {};
  });
});
afterEach(() => vi.useRealTimers());

describe('mergeEvents', () => {
  it('replaces by id, appends new and keeps ts order stably', () => {
    const base = [a('1', '2026-01-01T10:00:00Z', 'old'), a('2', '2026-01-01T10:05:00Z')];
    const out = mergeEvents(base, [a('1', '2026-01-01T10:00:00Z', 'new'), a('3', '2026-01-01T10:02:00Z'), a('4', '2026-01-01T10:02:00Z')]);
    expect(out.map((e) => e.id)).toEqual(['1', '3', '4', '2']);
    expect((out[0] as { text: string }).text).toBe('new');
  });
});

describe('mergeEvents ordering', () => {
  it('treats an unparseable ts as 0', () => {
    const out = mergeEvents([a('1', '2026-01-01T10:00:00Z')], [a('2', 'garbage')]);
    expect(out.map((e) => e.id)).toEqual(['2', '1']);
  });
});

describe('nextDelay', () => {
  it('doubles and caps at 10s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(nextDelay)).toEqual([1000, 2000, 4000, 8000, 10000, 10000, 10000]);
  });
});

describe('useLiveSessions', () => {
  it('fetches events only on first open, then SSE keeps them current', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    expect(api.getEvents).not.toHaveBeenCalled();
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toHaveLength(1));
    act(() => push({ type: 'events', sessionId: 's1', events: [a('e2', '2026-01-01T10:01:00Z')] }));
    expect(result.current.eventsById.s1.map((e) => e.id)).toEqual(['e1', 'e2']);
    act(() => result.current.select(null));
    act(() => result.current.select('s1'));
    expect(api.getEvents).toHaveBeenCalledTimes(1);
  });

  it('reconnects with backoff and resyncs after reconnect', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useLiveSessions());
    await act(async () => {});
    act(() => result.current.select('s1'));
    await act(async () => {});
    expect(api.openStream).toHaveBeenCalledTimes(1);
    vi.mocked(api.getSessions).mockClear();
    vi.mocked(api.getEvents).mockClear();
    act(() => handlers.onError?.());
    await act(async () => void vi.advanceTimersByTime(999));
    expect(api.openStream).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(api.openStream).toHaveBeenCalledTimes(2);
    act(() => handlers.onError?.());
    await act(async () => void vi.advanceTimersByTime(1999));
    expect(api.openStream).toHaveBeenCalledTimes(2);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(api.openStream).toHaveBeenCalledTimes(3);
    await act(async () => void handlers.onOpen?.());
    expect(api.getSessions).toHaveBeenCalled();
    expect(api.getEvents).toHaveBeenCalledWith('s1');
  });

  it('send adds a pending item that is dropped when the matching user event arrives', async () => {
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await act(async () => result.current.send('s1', 'hi'));
    expect(result.current.pending.s1).toEqual([expect.objectContaining({ id: 'm1', text: 'hi' })]);
    act(() =>
      push({
        type: 'events',
        sessionId: 's1',
        events: [{ kind: 'user', id: 'u', ts: '2026-01-01T10:03:00Z', text: 'hi', origin: 'app', appMessageId: 'm1' }],
      }),
    );
    expect(result.current.pending.s1 ?? []).toEqual([]);
  });

  const withPending = (ids: string[], state: 'idle' | 'busy' | 'waiting' | 'disconnected' = 'busy'): SessionsResponse => ({
    ...sessions,
    connected: [{ ...sessions.connected[0], state, pendingAppMessageIds: ids }, sessions.connected[1]],
  });
  const userEv = (appMessageId: string): ChatEvent => ({
    kind: 'user',
    id: 'u-' + appMessageId,
    ts: '2026-01-01T10:03:00Z',
    text: 'hi',
    origin: 'app',
    appMessageId,
  });

  // Spec 2026-12-01-queue-edit: a message in edit left the queue but is not lost.
  it('a message in edit is never marked failed, and a resend updates its text', async () => {
    vi.useFakeTimers();
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1'], 'idle'));
    const { result } = renderHook(() => useLiveSessions());
    await act(async () => {});
    await act(async () => result.current.send('s1', 'hi'));
    await act(async () => void vi.advanceTimersByTime(10));
    const editing: SessionsResponse = {
      ...sessions,
      connected: [{ ...sessions.connected[0], state: 'idle', pendingAppMessageIds: [], editingAppMessages: [{ id: 'm1', text: 'hi', createdAt: '2026-01-01T10:00:00Z' }] }, sessions.connected[1]],
    };
    vi.mocked(api.getSessions).mockResolvedValue(editing);
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(result.current.pending.s1[0].failed).toBeUndefined();
    vi.mocked(api.resendQueued).mockResolvedValue();
    await act(async () => result.current.resendQueued('s1', 'm1', 'hi again'));
    expect(api.resendQueued).toHaveBeenCalledWith('s1', 'm1', 'hi again');
    expect(result.current.pending.s1[0].text).toBe('hi again');
    vi.mocked(api.cancelQueued).mockResolvedValue();
    await act(async () => result.current.cancelQueued('s1', 'm1'));
    expect(result.current.pending.s1).toEqual([]);
  });

  // Spec 2026-12-02-send-now.
  it('send now: a new message and a queued one are marked now', async () => {
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1']));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await act(async () => result.current.send('s1', 'hi', { now: true }));
    expect(api.sendMessage).toHaveBeenLastCalledWith('s1', 'hi', { now: true });
    expect(result.current.pending.s1).toEqual([expect.objectContaining({ id: 'm1', now: true })]);
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm2' });
    await act(async () => result.current.send('s1', 'later'));
    expect(api.sendMessage).toHaveBeenLastCalledWith('s1', 'later');
    expect(result.current.pending.s1[1].now).toBeUndefined();
    vi.mocked(api.sendQueuedNow).mockResolvedValue();
    await act(async () => result.current.sendQueuedNow('s1', 'm2'));
    expect(api.sendQueuedNow).toHaveBeenCalledWith('s1', 'm2');
    expect(result.current.pending.s1[1].now).toBe(true);
  });

  it('send now: a message the hub lists as now is adopted with the mark', async () => {
    const listed: SessionsResponse = {
      ...sessions,
      connected: [{ ...sessions.connected[0], state: 'busy', pendingAppMessageIds: ['q9'], pendingAppMessages: [{ id: 'q9', text: 'x', createdAt: '2026-01-01T10:00:00Z', now: true }] }, sessions.connected[1]],
    };
    vi.mocked(api.getSessions).mockResolvedValue(listed);
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.pending.s1).toEqual([expect.objectContaining({ id: 'q9', now: true })]));
  });

  it('pending clears when user event arrives', async () => {
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1']));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await act(async () => result.current.send('s1', 'hi'));
    expect(result.current.pending.s1).toHaveLength(1);
    act(() => push({ type: 'events', sessionId: 's1', events: [userEv('m1')] }));
    expect(result.current.pending.s1).toEqual([]);
  });

  it('pending becomes not-delivered when it leaves pendingAppMessageIds without an event', async () => {
    vi.useFakeTimers();
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1']));
    const { result } = renderHook(() => useLiveSessions());
    await act(async () => {});
    await act(async () => result.current.send('s1', 'hi'));
    await act(async () => void vi.advanceTimersByTime(10));
    vi.mocked(api.getSessions).mockResolvedValue(withPending([], 'idle'));
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(4900));
    expect(result.current.pending.s1[0].failed).toBeUndefined();
    await act(async () => void vi.advanceTimersByTime(200));
    expect(result.current.pending.s1[0].failed).toBe(true);
    // retry re-sends the text
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm2' });
    await act(async () => result.current.retry('s1', 'm1'));
    expect(api.sendMessage).toHaveBeenLastCalledWith('s1', 'hi');
    expect(result.current.pending.s1.map((m) => m.id)).toEqual(['m2']);
  });

  it.each(['busy', 'waiting'] as const)('never marks a message failed while the session is %s', async (state) => {
    vi.useFakeTimers();
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1'], 'idle'));
    const { result } = renderHook(() => useLiveSessions());
    await act(async () => {});
    await act(async () => result.current.send('s1', 'hi'));
    await act(async () => void vi.advanceTimersByTime(10));
    // drained (left the queue) and the session is working on it
    vi.mocked(api.getSessions).mockResolvedValue(withPending([], state));
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(result.current.pending.s1[0].failed).toBeUndefined();
    // still queued while busy: no failure either
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1'], state));
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(result.current.pending.s1[0].failed).toBeUndefined();
  });

  it('a grace window started while idle is cancelled when the session turns busy', async () => {
    vi.useFakeTimers();
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1'], 'idle'));
    const { result } = renderHook(() => useLiveSessions());
    await act(async () => {});
    await act(async () => result.current.send('s1', 'hi'));
    await act(async () => void vi.advanceTimersByTime(10));
    vi.mocked(api.getSessions).mockResolvedValue(withPending([], 'idle'));
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(1000));
    vi.mocked(api.getSessions).mockResolvedValue(withPending([], 'busy'));
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(result.current.pending.s1[0].failed).toBeUndefined();
    // back to idle without the event: a fresh grace window, then not delivered
    vi.mocked(api.getSessions).mockResolvedValue(withPending([], 'idle'));
    await act(async () => push({ type: 'sessions' }));
    await act(async () => void vi.advanceTimersByTime(4900));
    expect(result.current.pending.s1[0].failed).toBeUndefined();
    await act(async () => void vi.advanceTimersByTime(200));
    expect(result.current.pending.s1[0].failed).toBe(true);
  });

  it('pending becomes not-delivered on disconnect', async () => {
    vi.mocked(api.sendMessage).mockResolvedValue({ id: 'm1' });
    vi.mocked(api.getSessions).mockResolvedValue(withPending(['m1']));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await act(async () => result.current.send('s1', 'hi'));
    vi.mocked(api.getSessions).mockResolvedValue(withPending([], 'disconnected'));
    await act(async () => push({ type: 'sessions' }));
    expect(result.current.pending.s1[0].failed).toBe(true);
  });

  it('a failed conversation load is reported for that session and can be tried again', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    vi.mocked(api.getEvents).mockRejectedValueOnce(new Error('offline'));
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.loadFailed.s1).toBe(true));
    expect(result.current.loading).toBe(false);
    expect(result.current.loadFailed.s2).toBeUndefined();
    act(() => result.current.reload('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toHaveLength(1));
    expect(result.current.loadFailed.s1).toBeUndefined();
    expect(api.getEvents).toHaveBeenCalledTimes(2);
  });

  it('a conversation that failed to load is tried again when the stream comes back after an error', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    vi.mocked(api.getEvents).mockClear();
    vi.mocked(api.getEvents).mockRejectedValueOnce(new Error('offline'));
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.loadFailed.s1).toBe(true));
    act(() => handlers.onError?.());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1050));
    });
    await act(async () => void handlers.onOpen?.());
    await waitFor(() => expect(result.current.eventsById.s1).toHaveLength(1));
    expect(result.current.loadFailed.s1).toBeUndefined();
  });

  it('reconnect invalidates non-selected conversations', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toBeDefined());
    act(() => result.current.select('s2'));
    await waitFor(() => expect(result.current.eventsById.s2).toBeDefined());
    act(() => result.current.select('s1'));
    expect(api.getEvents).toHaveBeenCalledTimes(2);
    act(() => handlers.onError?.());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1050));
    });
    await act(async () => void handlers.onOpen?.());
    expect(api.getEvents).toHaveBeenCalledTimes(3); // s1 (selected) refetched
    act(() => result.current.select('s2'));
    expect(api.getEvents).toHaveBeenCalledTimes(4); // s2 invalidated
  });
});

// Audit RT5: opening the UI (or a hub restart, or /cc again) replays history over SSE; that
// history must not fire one browser notification per old assistant message. Since 0.6.7 no reply does.
describe('notifications', () => {
  let shown: string[];
  beforeEach(() => {
    shown = [];
    class N {
      static permission = 'granted';
      constructor(_t: string, o: { body: string }) {
        shown.push(o.body);
      }
    }
    vi.stubGlobal('Notification', N);
    localStorage.setItem('acc.notify', '1');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem('acc.notify');
  });

  // Since 0.6.7 the notifications follow state changes (useSystemNotifications) and never carry reply text.
  it('replies, old or new, fire no notification with their text', async () => {
    const old = Array.from({ length: 25 }, (_, i) => a(`h${i}`, `2025-12-01T10:00:${String(i).padStart(2, '0')}Z`, `old ${i}`));
    vi.mocked(api.getSessions).mockResolvedValue({ connected: [{ ...sessions.connected[0], lastEvent: old.at(-1) }], others: [] });
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(1));
    act(() => push({ type: 'events', sessionId: 's1', events: old }));
    act(() => push({ type: 'events', sessionId: 's1', events: [a('n1', new Date(Date.now() + 1000).toISOString(), 'fresh reply')] }));
    expect(shown).toEqual([]);
  });
});

// Audit R3-F5: queued bubbles lived only in React state: a reload, or a second tab, did not show a
// message that was still queued. The hub now returns the queued messages with their text.
describe('queued messages from the hub', () => {
  it('a message still queued in the hub shows as a queued bubble after a reload', async () => {
    vi.mocked(api.getSessions).mockResolvedValue({
      connected: [
        {
          sessionId: 's1', name: 'one', cwd: '/a', state: 'idle',
          pendingAppMessageIds: ['p1'],
          pendingAppMessages: [{ id: 'p1', text: 'sent before the reload', createdAt: '2026-01-01T10:00:00Z' }],
        },
      ],
      others: [],
    });
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.pending.s1?.map((m) => [m.id, m.text, m.failed ?? false])).toEqual([['p1', 'sent before the reload', false]]));
  });
  it('a message left in edit shows too after a reload (spec 2026-12-01-queue-edit)', async () => {
    vi.mocked(api.getSessions).mockResolvedValue({
      connected: [
        {
          sessionId: 's1', name: 'one', cwd: '/a', state: 'idle',
          pendingAppMessageIds: [],
          editingAppMessages: [{ id: 'e1', text: 'held back', createdAt: '2026-01-01T10:00:00Z' }],
        },
      ],
      others: [],
    });
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.pending.s1?.map((m) => [m.id, m.text, m.failed ?? false])).toEqual([['e1', 'held back', false]]));
  });
  it('is not added twice, and not at all once its event arrived', async () => {
    const view = {
      sessionId: 's1', name: 'one', cwd: '/a', state: 'idle' as const,
      pendingAppMessageIds: ['p1'],
      pendingAppMessages: [{ id: 'p1', text: 'x', createdAt: '2026-01-01T10:00:00Z' }],
    };
    vi.mocked(api.getSessions).mockResolvedValue({ connected: [view], others: [] });
    vi.mocked(api.getEvents).mockResolvedValue([
      { kind: 'user', id: 'u1', ts: '2026-01-01T10:00:01Z', text: 'x', origin: 'app', appMessageId: 'p1' },
    ]);
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.pending.s1).toHaveLength(1));
    act(() => push({ type: 'sessions' }));
    await act(async () => {});
    expect(result.current.pending.s1).toHaveLength(1);
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.pending.s1 ?? []).toHaveLength(0));
    act(() => push({ type: 'sessions' }));
    await act(async () => {});
    expect(result.current.pending.s1 ?? []).toHaveLength(0);
  });
});

// Audit S3-L3 / R3-F8: browsers keep EventSource open in background tabs, so the hub ran `claude agents`
// every 5 s as long as any tab existed. The stream now closes while the page is hidden (unless browser
// notifications are on: they are what a hidden tab is for) and reopens, resynced, when it is visible.
describe('page visibility', () => {
  const setHidden = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  afterEach(() => setHidden(false));
  it('closes the stream while hidden and reopens it, with a resync, when visible', async () => {
    const closes: number[] = [];
    vi.mocked(api.openStream).mockImplementation((cb, h) => {
      push = cb;
      handlers = h ?? {};
      const n = vi.mocked(api.openStream).mock.calls.length;
      return () => void closes.push(n);
    });
    vi.mocked(api.openStream).mockClear();
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    expect(api.openStream).toHaveBeenCalledTimes(1);
    const fetches = vi.mocked(api.getSessions).mock.calls.length;
    act(() => setHidden(true));
    expect(closes).toEqual([1]);
    act(() => setHidden(false));
    await waitFor(() => expect(api.openStream).toHaveBeenCalledTimes(2));
    act(() => handlers.onOpen?.());
    await waitFor(() => expect(vi.mocked(api.getSessions).mock.calls.length).toBeGreaterThan(fetches));
  });
  // The hub keeps what it read while no stream was open and sends it on the first poll once the stream
  // reopens: a clean pause refetches a conversation only when it changed while hidden (another window may
  // have taken those events from the hub), never when nothing new was written.
  it('a clean pause with nothing new refetches no conversation', async () => {
    const list = (last: Record<string, string>): SessionsResponse => ({
      ...sessions,
      connected: sessions.connected.map((s) => (last[s.sessionId] ? { ...s, lastEvent: a(last[s.sessionId], '2026-01-01T10:00:00Z') } : s)),
    });
    vi.mocked(api.getSessions).mockResolvedValue(list({ s1: 'e1', s2: 'e1' }));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s2'));
    await waitFor(() => expect(result.current.eventsById.s2).toBeDefined());
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toBeDefined());
    vi.mocked(api.getEvents).mockClear();
    vi.mocked(api.getSessions).mockClear();
    act(() => setHidden(true));
    act(() => setHidden(false));
    await waitFor(() => expect(api.openStream).toHaveBeenCalledTimes(2));
    await act(async () => void handlers.onOpen?.());
    await waitFor(() => expect(api.getSessions).toHaveBeenCalled());
    await act(async () => {});
    expect(api.getEvents).not.toHaveBeenCalled();
    act(() => result.current.select('s2'));
    expect(api.getEvents).not.toHaveBeenCalled();
  });

  it('a clean pause refetches the open conversation, and drops the others, that changed while hidden', async () => {
    vi.mocked(api.openStream).mockClear();
    const list = (last: Record<string, string>): SessionsResponse => ({
      ...sessions,
      connected: sessions.connected.map((s) => (last[s.sessionId] ? { ...s, lastEvent: a(last[s.sessionId], '2026-01-01T10:00:00Z') } : s)),
    });
    vi.mocked(api.getSessions).mockResolvedValue(list({ s1: 'e1', s2: 'e1' }));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s2'));
    await waitFor(() => expect(result.current.eventsById.s2).toBeDefined());
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toBeDefined());
    vi.mocked(api.getEvents).mockClear();
    act(() => setHidden(true));
    vi.mocked(api.getSessions).mockResolvedValue(list({ s1: 'e2', s2: 'e3' }));
    vi.mocked(api.getEvents).mockResolvedValue([a('e1', '2026-01-01T10:00:00Z'), a('e2', '2026-01-01T10:01:00Z')]);
    act(() => setHidden(false));
    await waitFor(() => expect(api.openStream).toHaveBeenCalledTimes(2));
    await act(async () => void handlers.onOpen?.());
    await waitFor(() => expect(api.getEvents).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(result.current.eventsById.s1.map((e) => e.id)).toEqual(['e1', 'e2']));
    act(() => result.current.select('s2'));
    expect(api.getEvents).toHaveBeenCalledTimes(2); // s2 changed too: fetched again on open
  });

  it('a stream error before the pause still refetches the open conversation on resume', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.openStream).mockClear();
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toBeDefined());
    vi.mocked(api.getEvents).mockClear();
    act(() => handlers.onError?.());
    act(() => setHidden(true));
    act(() => setHidden(false));
    await waitFor(() => expect(api.openStream).toHaveBeenCalledTimes(2));
    await act(async () => void handlers.onOpen?.());
    expect(api.getEvents).toHaveBeenCalledWith('s1');
  });

  it('keeps the stream open while hidden when browser notifications are on', async () => {
    const notify = await import('./notify');
    const spy = vi.spyOn(notify, 'notificationsEnabled').mockReturnValue(true);
    let closed = 0;
    vi.mocked(api.openStream).mockImplementation((cb, h) => {
      push = cb;
      handlers = h ?? {};
      return () => void closed++;
    });
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => setHidden(true));
    expect(closed).toBe(0);
    spy.mockRestore();
  });
});

// Audit S4-S3: every (re)connect proves the hub first.
describe('useLiveSessions: hub verification', () => {
  it('a server that cannot prove the token gets no stream: the token is dropped', async () => {
    vi.mocked(api.verifyHub).mockResolvedValue('mismatch');
    vi.mocked(api.openStream).mockClear();
    renderHook(() => useLiveSessions());
    await waitFor(() => expect(api.forgetToken).toHaveBeenCalled());
    expect(api.openStream).not.toHaveBeenCalled();
  });
  it('a reconnect after a stream error verifies again before opening, and stops on a mismatch', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.openStream).mockClear();
    vi.mocked(api.verifyHub).mockClear();
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await waitFor(() => expect(api.openStream).toHaveBeenCalledTimes(1));
    expect(api.verifyHub).toHaveBeenCalledTimes(1);
    vi.mocked(api.verifyHub).mockResolvedValue('mismatch');
    act(() => handlers.onError?.());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    await waitFor(() => expect(api.verifyHub).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.forgetToken).toHaveBeenCalled());
    expect(api.openStream).toHaveBeenCalledTimes(1);
  });
  it('a hub that stays unreachable for LOST_MS ends the page like a token loss (spec 2026-11-27-old-window-after-update)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await waitFor(() => expect(api.openStream).toHaveBeenCalled());
    vi.mocked(api.verifyHub).mockResolvedValue('unreachable');
    act(() => handlers.onError?.());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOST_MS - 15_000);
    });
    expect(api.forgetToken).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await waitFor(() => expect(api.forgetToken).toHaveBeenCalled());
  });
  // Audit R4-L1: the hub's poll can make a sessions refresh adopt the message before the POST answers.
  it('a sent message shows once even when the hub lists it before the POST response arrives', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    await waitFor(() => expect(api.openStream).toHaveBeenCalled());
    let resolvePost!: (v: { id: string }) => void;
    vi.mocked(api.sendMessage).mockReturnValue(new Promise((r) => (resolvePost = r)));
    let sending!: Promise<void>;
    act(() => {
      sending = result.current.send('s1', 'hi');
    });
    vi.mocked(api.getSessions).mockResolvedValue({
      connected: [
        { ...sessions.connected[0], pendingAppMessageIds: ['m1'], pendingAppMessages: [{ id: 'm1', text: 'hi', createdAt: new Date().toISOString() }] },
        sessions.connected[1],
      ],
      others: [],
    });
    act(() => push({ type: 'sessions' }));
    await waitFor(() => expect(result.current.pending.s1?.length).toBe(1));
    await act(async () => {
      resolvePost({ id: 'm1' });
      await sending;
    });
    expect(result.current.pending.s1.map((m) => m.id)).toEqual(['m1']);
  });
});

describe('useLiveSessions selection after a refresh', () => {
  it('a selected session removed elsewhere is replaced by a neighbour, or by nothing when none is left', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, connected: [sessions.connected[1]] });
    await act(async () => push({ type: 'sessions' }));
    await waitFor(() => expect(result.current.data.connected).toHaveLength(1));
    expect(result.current.selectedId).toBe('s2');
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, connected: [] });
    await act(async () => push({ type: 'sessions' }));
    await waitFor(() => expect(result.current.data.connected).toHaveLength(0));
    expect(result.current.selectedId).toBeNull();
  });

  // Review 0.6.11: a removed session's conversation and last-seen time stayed in the tab and in storage.
  it('a session that leaves the list is dropped from memory and from acc.lastSeen', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    await waitFor(() => expect(result.current.eventsById.s1).toHaveLength(1));
    act(() => result.current.select('s2'));
    expect(Object.keys(JSON.parse(localStorage.getItem('acc.lastSeen') ?? '{}'))).toContain('s1');
    vi.mocked(api.getSessions).mockResolvedValue({ ...sessions, connected: [sessions.connected[1]] });
    await act(async () => push({ type: 'sessions' }));
    await waitFor(() => expect(result.current.eventsById.s1).toBeUndefined());
    expect(Object.keys(JSON.parse(localStorage.getItem('acc.lastSeen') ?? '{}'))).toEqual(['s2']);
  });

  it('keeps a selection the list has not shown yet (a /cc focus request ahead of the list)', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s9'));
    await act(async () => push({ type: 'sessions' }));
    expect(result.current.selectedId).toBe('s9');
  });
});

describe('useLiveSessions remove', () => {
  it('calls the hub, drops the session from the list at once and selects another', async () => {
    vi.mocked(api.removeSession).mockResolvedValue(undefined);
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    // The re-read after the removal never answers here: only the local drop can take s1 out.
    vi.mocked(api.getSessions).mockReturnValue(new Promise(() => {}));
    await act(() => result.current.remove('s1'));
    expect(api.removeSession).toHaveBeenCalledWith('s1');
    expect(api.getSessions).toHaveBeenCalledTimes(2);
    expect(result.current.data.connected.map((s) => s.sessionId)).toEqual(['s2']);
    expect(result.current.selectedId).toBe('s2');
  });
  it('selects nothing when no other session is left; keeps the selection when another one is removed', async () => {
    const gone = new Set<string>();
    vi.mocked(api.removeSession).mockImplementation(async (sid) => void gone.add(sid));
    vi.mocked(api.getSessions).mockImplementation(async () => ({ ...sessions, connected: sessions.connected.filter((s) => !gone.has(s.sessionId)) }));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s2'));
    await act(() => result.current.remove('s1'));
    expect(result.current.selectedId).toBe('s2');
    await act(() => result.current.remove('s2'));
    expect(result.current.selectedId).toBeNull();
  });
  it('picks the neighbour from the list as it was before the hub call, even if a refresh lands during it', async () => {
    const three: SessionsResponse = {
      ...sessions,
      connected: [...sessions.connected, { sessionId: 's3', name: 'three', cwd: '/c', state: 'idle', pendingAppMessageIds: [] }],
    };
    vi.mocked(api.getSessions).mockResolvedValue(three);
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(3));
    act(() => result.current.select('s2'));
    const after = { ...three, connected: three.connected.filter((s) => s.sessionId !== 's2') };
    vi.mocked(api.removeSession).mockImplementation(async () => {
      // The hub's SSE "sessions" change arrives before the DELETE answers: the list already lacks s2.
      vi.mocked(api.getSessions).mockResolvedValue(after);
      push({ type: 'sessions' });
      await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(() => result.current.remove('s2'));
    expect(result.current.selectedId).toBe('s3');
  });
  it('a failed remove changes nothing and rejects', async () => {
    vi.mocked(api.removeSession).mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    await act(async () => {
      await expect(result.current.remove('s1')).rejects.toThrow('boom');
    });
    expect(result.current.data.connected).toHaveLength(2);
    expect(result.current.selectedId).toBe('s1');
  });
});

// Side-by-side conversations: the conversation beside the selected one is loaded and read like it.
describe('useLiveSessions beside', () => {
  const three: SessionsResponse = {
    ...sessions,
    connected: [...sessions.connected, { sessionId: 's3', name: 'three', cwd: '/c', state: 'idle', pendingAppMessageIds: [] }],
  };

  it('loads the conversation beside and counts its new replies as seen while it shows, not once hidden', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    act(() => result.current.setBeside('s2'));
    await waitFor(() => expect(result.current.eventsById.s2).toHaveLength(1));
    expect(result.current.besideId).toBe('s2');
    act(() => push({ type: 'events', sessionId: 's2', events: [a('e2', new Date(Date.now() + 1000).toISOString())] }));
    expect(result.current.unread.counts.s2 ?? 0).toBe(0);
    // A narrow window shows only the selected one: the other one's replies count again.
    act(() => result.current.setBesideShown(false));
    act(() => push({ type: 'events', sessionId: 's2', events: [a('e3', new Date(Date.now() + 2000).toISOString())] }));
    expect(result.current.unread.counts.s2).toBe(1);
    // Shown again: read.
    act(() => result.current.setBesideShown(true));
    expect(result.current.unread.counts.s2).toBe(0);
  });

  it('swaps the selected and the beside conversation', async () => {
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(2));
    act(() => result.current.select('s1'));
    act(() => result.current.setBeside('s2'));
    act(() => result.current.swapBeside());
    expect(result.current.selectedId).toBe('s2');
    expect(result.current.besideId).toBe('s1');
  });

  it('a selected conversation that leaves the list is replaced by the one beside it; a beside one that leaves is dropped', async () => {
    vi.mocked(api.getSessions).mockResolvedValue(three);
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(3));
    act(() => result.current.select('s1'));
    act(() => result.current.setBeside('s3'));
    vi.mocked(api.getSessions).mockResolvedValue({ ...three, connected: three.connected.filter((s) => s.sessionId !== 's1') });
    await act(async () => push({ type: 'sessions' }));
    await waitFor(() => expect(result.current.selectedId).toBe('s3'));
    expect(result.current.besideId).toBeNull();
    act(() => result.current.setBeside('s2'));
    vi.mocked(api.getSessions).mockResolvedValue({ ...three, connected: [three.connected[2]] });
    await act(async () => push({ type: 'sessions' }));
    await waitFor(() => expect(result.current.besideId).toBeNull());
    expect(result.current.selectedId).toBe('s3');
  });

  it('removing the selected conversation from the app shows the one beside it', async () => {
    vi.mocked(api.removeSession).mockResolvedValue(undefined);
    vi.mocked(api.getSessions).mockResolvedValue(three);
    const { result } = renderHook(() => useLiveSessions());
    await waitFor(() => expect(result.current.data.connected).toHaveLength(3));
    act(() => result.current.select('s1'));
    act(() => result.current.setBeside('s3'));
    vi.mocked(api.getSessions).mockReturnValue(new Promise(() => {}));
    await act(() => result.current.remove('s1'));
    expect(result.current.selectedId).toBe('s3');
    expect(result.current.besideId).toBeNull();
  });
});
