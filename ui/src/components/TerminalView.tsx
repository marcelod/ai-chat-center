// Terminal mode (spec 2026-12-03-terminal-mode): the real Claude Code of a background session in the middle of
// the app. The hub sends frames (ANSI already masked and re-serialized from its own copy of the screen); they
// are written into xterm.js as they come, and every key goes back to the session. Loaded lazily: the xterm.js
// chunk is fetched only when a conversation enters terminal mode.
import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import '@xterm/xterm/css/xterm.css';
import { closeTerminalSession, openTerminalSession, terminalInput, terminalResize, terminalStream, type TerminalSize } from '../api';
import { useT } from '../i18n';

type ViewState = { kind: 'opening' } | { kind: 'open' } | { kind: 'closed'; reason: string } | { kind: 'tooMany' };

type Notice = 'agentView' | 'tooFast' | 'tooBig';

const INPUT_COALESCE_MS = 5;
/** The hub takes at most this many bytes per input (MAX_TERMINAL_INPUT): a larger paste is dropped here. */
const MAX_INPUT_BYTES = 64 * 1024;
/** After a 429 (over 100 inputs a second) the same keys go again once the hub's one-second window is over. */
const RATE_RETRY_MS = 1000;
/** At least this long between two inputs: at most ~83 a second, under the hub's 100, however fast it answers. */
const MIN_SEND_GAP_MS = 12;
const utf8 = new TextEncoder();
const byteLength = (s: string) => utf8.encode(s).length;
const RESIZE_DEBOUNCE_MS = 100;
const NOTICE_MS = 4000;
const CLOSED_REASONS = ['exited', 'detached', 'error', 'hub-stopped', 'disabled', 'reopen-limit'];
/** The terminal pane is dark in both themes, as Claude Code's own screen (mock-up of 2026-12-04). */
const THEME = { background: '#14161c', foreground: '#e8eaf0', cursor: '#e8eaf0', cursorAccent: '#14161c', selectionBackground: 'rgba(123, 147, 255, 0.35)' };

export default function TerminalView({ sessionId, onBackToChat, onTicket }: { sessionId: string; onBackToChat(): void; onTicket?: (ticket: string | null) => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ViewState>({ kind: 'opening' });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onBackRef = useRef(onBackToChat);
  onBackRef.current = onBackToChat;
  /** Tells the conversation the ticket of the open terminal (the permission mode menu switches through it). */
  const onTicketRef = useRef(onTicket);
  onTicketRef.current = onTicket;

  useEffect(() => {
    const term = new Terminal({ scrollback: 0, allowProposedApi: true, cursorBlink: false, fontFamily: '"JetBrains Mono", ui-monospace, monospace', fontSize: 13, theme: THEME });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new Unicode11Addon());
    term.unicode.activeVersion = '11';
    if (host.current) term.open(host.current);
    try {
      fit.fit();
    } catch {
      /* not laid out yet */
    }
    const size = (): TerminalSize => {
      const p = fit.proposeDimensions();
      return p && p.cols > 0 && p.rows > 0 ? { cols: p.cols, rows: p.rows } : { cols: term.cols, rows: term.rows };
    };
    let disposed = false;
    let ticket: string | null = null;
    let lease = '';
    let closeStream = () => {};
    let inputTimer: ReturnType<typeof setTimeout> | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    let noticeTimer: ReturnType<typeof setTimeout> | null = null;
    const showNotice = (n: Notice) => {
      setNotice(n);
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setNotice(null), NOTICE_MS);
    };

    // Keys go one request at a time, so they reach the session in the order typed: what is typed while a
    // request is in flight waits in `queue` and goes, joined, in the next one (up to the hub's size limit).
    let queue: { data: string; bytes: number }[] = [];
    let inFlight = false;
    let lastSent = -Infinity;
    const schedule = () => {
      if (inputTimer || inFlight || queue.length === 0) return;
      inputTimer = setTimeout(sendInput, Math.max(INPUT_COALESCE_MS, lastSent + MIN_SEND_GAP_MS - Date.now()));
    };
    const sendInput = () => {
      inputTimer = null;
      if (disposed || inFlight || queue.length === 0) return;
      if (!ticket) {
        queue = []; // typed before the terminal opened: nowhere to send it
        return;
      }
      let data = '';
      let bytes = 0;
      while (queue.length > 0 && (data === '' || bytes + queue[0].bytes <= MAX_INPUT_BYTES)) {
        const k = queue.shift()!;
        data += k.data;
        bytes += k.bytes;
      }
      inFlight = true;
      lastSent = Date.now();
      terminalInput(sessionId, ticket, data).then(
        () => {
          inFlight = false;
          schedule();
        },
        (e: unknown) => {
          inFlight = false;
          if (disposed) return;
          const status = (e as { status?: unknown } | null)?.status;
          if (status === 429) {
            // Refused before it was read: nothing reached the session, so the same keys go first, a bit later.
            queue.unshift({ data, bytes });
            showNotice('tooFast');
            if (inputTimer) clearTimeout(inputTimer);
            inputTimer = setTimeout(sendInput, RATE_RETRY_MS);
            return;
          }
          if (status === 413) showNotice('tooBig');
          // Any other failure: these keys are lost; a closed terminal is reported by the stream.
          schedule();
        },
      );
    };
    const keys = term.onData((d) => {
      const bytes = byteLength(d);
      if (bytes > MAX_INPUT_BYTES) {
        showNotice('tooBig');
        return;
      }
      queue.push({ data: d, bytes });
      schedule();
    });
    const sendSize = () => {
      if (ticket) terminalResize(sessionId, ticket, size()).catch(() => {});
    };
    const onResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        try {
          fit.fit();
        } catch {
          /* hidden */
        }
        sendSize();
      }, RESIZE_DEBOUNCE_MS);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    if (host.current) observer?.observe(host.current);
    // A real terminal attached to the same session wins the size until the app says its own again.
    window.addEventListener('focus', sendSize);

    openTerminalSession(sessionId, size())
      .then(({ ticket: tk, lease: ls }) => {
        if (disposed) {
          closeTerminalSession(sessionId, tk, ls).catch(() => {});
          return;
        }
        ticket = tk;
        lease = ls;
        onTicketRef.current?.(tk);
        setState({ kind: 'open' });
        closeStream = terminalStream(sessionId, tk, ls, {
          frame: (ansi) => term.write(ansi),
          notice: () => showNotice('agentView'),
          closed: (reason) => {
            onTicketRef.current?.(null);
            // `/exit` or `/quit` typed in the terminal: the person wanted out, so back to chat (the session keeps running).
            if (reason === 'left') return onBackRef.current();
            setState({ kind: 'closed', reason: CLOSED_REASONS.includes(reason) ? reason : 'error' });
          },
          error: () => setState({ kind: 'closed', reason: 'error' }),
        });
        term.focus();
      })
      .catch((e: unknown) => {
        if (disposed) return;
        const err = e as { status?: number; code?: string };
        if (err?.status === 429 && err.code === 'too-many-terminals') return setState({ kind: 'tooMany' });
        // The app is typing a command into the session through its own attach: try again once it is done.
        setState({ kind: 'closed', reason: err?.status === 409 && err.code === 'command-typing' ? 'command-typing' : 'error' });
      });

    return () => {
      disposed = true;
      onTicketRef.current?.(null);
      closeStream();
      if (ticket) closeTerminalSession(sessionId, ticket, lease).catch(() => {});
      for (const timer of [inputTimer, resizeTimer, noticeTimer]) if (timer) clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener('focus', sendSize);
      keys.dispose();
      term.dispose();
    };
  }, [sessionId, attempt]);

  const reconnect = () => {
    setState({ kind: 'opening' });
    setAttempt((n) => n + 1);
  };

  return (
    <div data-testid="terminal-view" className="relative flex min-h-0 flex-1 flex-col bg-[#14161c]">
      {notice && (
        <p role="status" className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-xl border border-queued-border bg-queued-bg px-3 py-2 text-sm text-ink">
          {t(`ui.terminal.${notice}`)}
        </p>
      )}
      <div ref={host} className="terminal-view min-h-0 flex-1" />
      {state.kind === 'opening' && (
        <p role="status" className="absolute inset-x-0 top-1/3 text-center text-sm text-[#9aa1b2]">
          {t('ui.terminal.opening')}
        </p>
      )}
      {(state.kind === 'closed' || state.kind === 'tooMany') && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-t border-banner-border bg-banner-bg px-4 py-2.5 text-sm text-waiting-text">
          <span className="min-w-0 flex-1">{state.kind === 'tooMany' ? t('ui.terminal.tooMany') : t(`ui.terminal.closed.${state.reason}`)}</span>
          <button type="button" onClick={reconnect} className="h-10 rounded-[10px] bg-accent px-3.5 text-[13px] font-semibold text-accent-contrast">
            {t('ui.terminal.reconnect')}
          </button>
          <button type="button" onClick={onBackToChat} className="h-10 rounded-[10px] px-3 text-[13px] font-semibold text-accent hover:bg-field">
            {t('ui.terminal.backToChat')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface px-4 py-2 text-xs text-muted md:px-5">
        <span>{t('ui.terminal.hint')}</span>
        <span className="md:ml-auto">{t('ui.terminal.masked')}</span>
      </div>
    </div>
  );
}
