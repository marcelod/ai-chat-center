import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';

// Terminal mode (spec 2026-12-03-terminal-mode): the app side of the hub's terminal.

const term = vi.hoisted(() => ({
  instances: [] as { written: string[]; onDataCb: ((d: string) => void) | null; disposed: boolean; focused: number; host: HTMLElement | null }[],
}));

vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    written: string[] = [];
    onDataCb: ((d: string) => void) | null = null;
    disposed = false;
    focused = 0;
    host: HTMLElement | null = null;
    cols = 80;
    rows = 24;
    unicode = { activeVersion: '6' };
    constructor() {
      term.instances.push(this);
    }
    loadAddon() {}
    open(el: HTMLElement) {
      this.host = el;
    }
    write(d: string) {
      this.written.push(d);
    }
    onData(cb: (d: string) => void) {
      this.onDataCb = cb;
      return { dispose: () => {} };
    }
    focus() {
      this.focused++;
    }
    dispose() {
      this.disposed = true;
    }
  },
}));
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
    proposeDimensions() {
      return { cols: 100, rows: 30 };
    }
  },
}));
vi.mock('@xterm/addon-unicode11', () => ({ Unicode11Addon: class {} }));
vi.mock('@xterm/xterm/css/xterm.css', () => ({}));

type Handlers = { frame(a: string): void; notice(c: 'agent-view'): void; closed(r: string): void; error(): void };
const api = vi.hoisted(() => ({
  handlers: [] as Handlers[],
  closeStream: vi.fn(),
  openTerminalSession: vi.fn(),
  terminalStream: vi.fn(),
  terminalInput: vi.fn(async () => {}),
  terminalResize: vi.fn(async () => {}),
  closeTerminalSession: vi.fn(async () => {}),
}));
vi.mock('../api', () => ({
  ApiError: class extends Error {
    constructor(
      public status: number,
      public code?: string,
    ) {
      super(String(status));
    }
  },
  openTerminalSession: api.openTerminalSession,
  terminalStream: api.terminalStream,
  terminalInput: api.terminalInput,
  terminalResize: api.terminalResize,
  closeTerminalSession: api.closeTerminalSession,
}));

import TerminalView from './TerminalView';

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

function setup(onBackToChat = vi.fn()) {
  const r = render(
    <LangProvider lang="en">
      <TerminalView sessionId="s1" onBackToChat={onBackToChat} />
    </LangProvider>,
  );
  return { ...r, onBackToChat };
}

beforeEach(() => {
  term.instances.length = 0;
  api.handlers.length = 0;
  vi.clearAllMocks();
  api.openTerminalSession.mockResolvedValue({ ticket: 'T', lease: 'L' });
  api.terminalInput.mockImplementation(async () => {});
  api.terminalStream.mockImplementation((_sid: string, _t: string, _l: string, h: Handlers) => {
    api.handlers.push(h);
    return api.closeStream;
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TerminalView', () => {
  it('opens the terminal at the fitted size, then streams frames into xterm', async () => {
    setup();
    await flush();
    expect(api.openTerminalSession).toHaveBeenCalledWith('s1', { cols: 100, rows: 30 });
    expect(api.terminalStream).toHaveBeenCalledWith('s1', 'T', 'L', expect.any(Object));
    act(() => api.handlers[0].frame('\x1b[1;1Hhello'));
    expect(term.instances[0].written).toEqual(['\x1b[1;1Hhello']);
  });

  it('coalesces keys typed within 5 ms into one input', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setup();
    await flush();
    act(() => {
      term.instances[0].onDataCb!('a');
      term.instances[0].onDataCb!('b');
    });
    await act(async () => {
      vi.advanceTimersByTime(5);
    });
    expect(api.terminalInput).toHaveBeenCalledTimes(1);
    expect(api.terminalInput).toHaveBeenCalledWith('s1', 'T', 'ab');
  });

  describe('input queue: one request at a time, in order', () => {
    const typeKeys = (...keys: string[]) =>
      act(() => {
        for (const k of keys) term.instances[0].onDataCb!(k);
      });
    const advance = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    const deferred = () => {
      const calls: { resolve(): void; reject(e: unknown): void }[] = [];
      api.terminalInput.mockImplementation(() => new Promise<void>((resolve, reject) => calls.push({ resolve, reject })));
      return calls;
    };
    const apiError = async (status: number) => {
      const { ApiError } = await import('../api');
      return new (ApiError as unknown as new (s: number, c?: string) => Error)(status);
    };

    it('keys typed while a request is in flight wait, then go together in the next one', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      const calls = deferred();
      setup();
      await flush();
      typeKeys('a');
      await advance(5);
      typeKeys('b', 'c');
      await advance(50);
      typeKeys('d');
      await advance(50);
      expect(api.terminalInput).toHaveBeenCalledTimes(1);
      await act(async () => calls[0].resolve());
      await advance(12);
      expect(api.terminalInput).toHaveBeenCalledTimes(2);
      expect(api.terminalInput.mock.calls.map((c) => (c as unknown[])[2])).toEqual(['a', 'bcd']);
      await act(async () => calls[1].resolve());
      await advance(50);
      expect(api.terminalInput).toHaveBeenCalledTimes(2);
    });

    it('one tab never sends more than the hub takes (100 a second): at least 12 ms between requests', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      setup();
      await flush();
      for (let i = 0; i < 20; i++) {
        typeKeys(String(i % 10));
        await advance(6);
      }
      await advance(100);
      // 120 ms of keys, one every 6 ms: no more than one request per 12 ms, and every key arrives in order
      expect(api.terminalInput.mock.calls.length).toBeLessThanOrEqual(11);
      expect(api.terminalInput.mock.calls.map((c) => (c as unknown[])[2]).join('')).toBe('01234567890123456789');
    });

    it('a failed request does not stop the queue', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      const calls = deferred();
      setup();
      await flush();
      typeKeys('a');
      await advance(5);
      typeKeys('b');
      await act(async () => calls[0].reject(await apiError(502)));
      await advance(12);
      expect(api.terminalInput).toHaveBeenLastCalledWith('s1', 'T', 'b');
    });

    it('too many sends (429): says so and sends the same keys again a second later, before the newer ones', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      const calls = deferred();
      setup();
      await flush();
      typeKeys('ab');
      await advance(5);
      const err = await apiError(429);
      await act(async () => calls[0].reject(err));
      expect(screen.getByRole('status')).toHaveTextContent('Keys are going too fast: they are sent again in a moment.');
      typeKeys('c');
      await advance(999);
      expect(api.terminalInput).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(api.terminalInput).toHaveBeenCalledTimes(2);
      expect(api.terminalInput).toHaveBeenLastCalledWith('s1', 'T', 'abc');
    });

    it('a paste over 64 KB is not sent and the notice says it was dropped; other keys still go', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      setup();
      await flush();
      typeKeys('a', 'é'.repeat(32 * 1024 + 1), 'b'); // 2 bytes each in UTF-8: one byte over the limit
      await advance(5);
      expect(screen.getByRole('status')).toHaveTextContent('The paste is over 64 KB, so it was not sent.');
      expect(api.terminalInput).toHaveBeenCalledTimes(1);
      expect(api.terminalInput).toHaveBeenCalledWith('s1', 'T', 'ab');
    });

    it('keys joined while waiting never make a request over 64 KB', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      setup();
      await flush();
      const half = 'x'.repeat(40 * 1024);
      typeKeys(half, half);
      await advance(5);
      await advance(12);
      expect(api.terminalInput.mock.calls.map((c) => ((c as unknown[])[2] as string).length)).toEqual([half.length, half.length]);
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('a 413 from the hub: says the input was not sent, and the next keys go', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      const calls = deferred();
      setup();
      await flush();
      typeKeys('a');
      await advance(5);
      typeKeys('b');
      await act(async () => calls[0].reject(await apiError(413)));
      expect(screen.getByRole('status')).toHaveTextContent('The paste is over 64 KB, so it was not sent.');
      await advance(12);
      expect(api.terminalInput).toHaveBeenLastCalledWith('s1', 'T', 'b');
    });
  });

  it('shows the agents-view notice for a while', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setup();
    await flush();
    act(() => api.handlers[0].notice('agent-view'));
    expect(screen.getByRole('status')).toHaveTextContent('The agents view is not available in the app');
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByText(/agents view is not available/)).toBeNull();
  });

  it('closed: a bar with Reconnect and Back to chat', async () => {
    const { onBackToChat } = setup();
    await flush();
    act(() => api.handlers[0].closed('exited'));
    expect(screen.getByRole('alert')).toHaveTextContent('The session stopped');
    await userEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await flush();
    expect(api.openTerminalSession).toHaveBeenCalledTimes(2);
    act(() => api.handlers[1].closed('detached'));
    await userEvent.click(screen.getByRole('button', { name: 'Back to chat' }));
    expect(onBackToChat).toHaveBeenCalled();
  });

  it('closed because /exit was typed: straight back to chat, no bar', async () => {
    const { onBackToChat } = setup();
    await flush();
    act(() => api.handlers[0].closed('left'));
    expect(onBackToChat).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closed because terminal mode was turned off: says so', async () => {
    setup();
    await flush();
    act(() => api.handlers[0].closed('disabled'));
    expect(screen.getByRole('alert')).toHaveTextContent('Terminal mode was turned off (/cc terminal off).');
  });

  it('closed because the agents view kept coming back: says so, with Reconnect', async () => {
    setup();
    await flush();
    act(() => api.handlers[0].closed('reopen-limit'));
    expect(screen.getByRole('alert')).toHaveTextContent('The agents view kept coming back, so the terminal was closed.');
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
  });

  it('an app command is being typed into the session: says so, with Reconnect', async () => {
    const { ApiError } = await import('../api');
    api.openTerminalSession.mockRejectedValue(new (ApiError as unknown as new (s: number, c?: string) => Error)(409, 'command-typing'));
    setup();
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent('A command from the app is being typed into this session. Reconnect in a moment.');
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
  });

  it('two terminals already open: says so', async () => {
    const { ApiError } = await import('../api');
    api.openTerminalSession.mockRejectedValue(new (ApiError as unknown as new (s: number, c?: string) => Error)(429, 'too-many-terminals'));
    setup();
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent('Two terminals are already open');
  });

  it('unmount closes the stream and the terminal', async () => {
    const { unmount } = setup();
    await flush();
    unmount();
    expect(api.closeStream).toHaveBeenCalled();
    expect(api.closeTerminalSession).toHaveBeenCalledWith('s1', 'T', 'L');
    expect(term.instances[0].disposed).toBe(true);
  });

  it('unmounted before the terminal opened (StrictMode, a quick switch): releases only its own open', async () => {
    let resolve: (v: { ticket: string; lease: string }) => void = () => {};
    api.openTerminalSession.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { unmount } = setup();
    unmount();
    expect(api.closeTerminalSession).not.toHaveBeenCalled();
    resolve({ ticket: 'T', lease: 'L1' });
    await flush();
    expect(api.closeTerminalSession).toHaveBeenCalledWith('s1', 'T', 'L1');
    expect(api.terminalStream).not.toHaveBeenCalled();
  });

  it('window focus re-sends the size', async () => {
    setup();
    await flush();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(api.terminalResize).toHaveBeenCalledWith('s1', 'T', { cols: 100, rows: 30 });
  });

  it('the element xterm opens in has no padding (the fit addon counts it as room for columns)', async () => {
    setup();
    await flush();
    const host = term.instances[0].host!;
    expect(host.className).not.toMatch(/(^|\s)p[xytrbl]?-/);
  });

  it('shows the keys hint and that secrets are masked', async () => {
    setup();
    await flush();
    expect(screen.getByText(/Esc interrupts/)).toBeInTheDocument();
    expect(screen.getByText(/masked/)).toBeInTheDocument();
  });
});
