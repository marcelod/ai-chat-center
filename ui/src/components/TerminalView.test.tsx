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
  api.openTerminalSession.mockResolvedValue({ ticket: 'T' });
  api.terminalStream.mockImplementation((_sid: string, _t: string, h: Handlers) => {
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
    expect(api.terminalStream).toHaveBeenCalledWith('s1', 'T', expect.any(Object));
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

  it('closed because terminal mode was turned off: says so', async () => {
    setup();
    await flush();
    act(() => api.handlers[0].closed('disabled'));
    expect(screen.getByRole('alert')).toHaveTextContent('Terminal mode was turned off (/cc terminal off).');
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
    expect(api.closeTerminalSession).toHaveBeenCalledWith('s1', 'T');
    expect(term.instances[0].disposed).toBe(true);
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
