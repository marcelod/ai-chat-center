import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { TerminalManager, TooManyTerminalsError, reapOrphans, type TerminalSubscriber } from '../../src/hub/terminal.js';
import { scriptArgs } from '../../src/hub/bgSessions.js';
import { ClaudeMissingError } from '../../src/core/claudePath.js';
import type { TerminalMirror } from '../../src/hub/terminalScreen.js';
import { tmpDir } from '../helpers/tmp.js';

type FakeChild = EventEmitter & { stdin: PassThrough; stdout: PassThrough; stderr: PassThrough; pid: number; kill: ReturnType<typeof vi.fn>; written: string[] };

let nextPid = 1000;
function fakeChild(): FakeChild {
  const c = new EventEmitter() as FakeChild;
  c.stdin = new PassThrough();
  c.stdout = new PassThrough();
  c.stderr = new PassThrough();
  c.pid = nextPid++;
  c.written = [];
  c.stdin.on('data', (d) => c.written.push(String(d)));
  c.kill = vi.fn(() => {
    setImmediate(() => c.emit('close', null));
    return true;
  });
  return c;
}

type StubMirror = TerminalMirror & { frames: string[]; agent: boolean; prompt: string; resized: [number, number][]; fullCalls: number };
function stubMirror(): StubMirror {
  const m = {
    frames: [] as string[],
    agent: false,
    prompt: '',
    resized: [] as [number, number][],
    fullCalls: 0,
    write: vi.fn(async () => {}),
    frame(full: boolean) {
      if (full) {
        m.fullCalls++;
        return 'FULL';
      }
      return m.frames.shift() ?? null;
    },
    resetFrame: () => 'RESET',
    resize(c: number, r: number) {
      m.resized.push([c, r]);
    },
    isAgentView: () => m.agent,
    promptLine: () => m.prompt,
    visibleRows: () => ['ROWS'],
    modes: () => ({ mouse: 'none', sgrMouse: false, focus: false, bracketedPaste: false, appCursor: false, cursorVisible: true }),
    cursor: () => ({ x: 0, y: 0 }),
    dispose: vi.fn(),
  };
  return m as unknown as StubMirror;
}

function sub(): TerminalSubscriber & { frames: string[]; notices: string[]; closes: string[] } {
  const s = { frames: [] as string[], notices: [] as string[], closes: [] as string[] };
  return Object.assign(s, {
    frame: (d: string) => s.frames.push(d),
    notice: (c: string) => s.notices.push(c),
    closed: (r: string) => s.closes.push(r),
  });
}

let home: string;
let children: FakeChild[];
let mirrors: StubMirror[];
let spawn: ReturnType<typeof vi.fn>;
/** claude and script by their full paths (resolveClaude, resolveScript), never by name. */
const CL = '/home/u/.local/bin/claude';
let resizePty: ReturnType<typeof vi.fn>;
let cmdline: ReturnType<typeof vi.fn>;

function manager(extra: Partial<ConstructorParameters<typeof TerminalManager>[0]> = {}) {
  return new TerminalManager({
    spawn: spawn as never,
    claude: () => CL,
    script: () => '/usr/bin/script',
    platform: 'linux',
    env: { PATH: '/bin', CLAUDECODE: '1' },
    mirror: () => {
      const m = stubMirror();
      mirrors.push(m);
      return m;
    },
    resizePty: resizePty as never,
    attachPid: async (pid: number) => pid + 5000,
    cmdline: cmdline as never,
    secrets: () => ['s3cr3t-token-value'],
    pidFile: path.join(home, 'terminals.json'),
    kill: () => {},
    ...extra,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  home = tmpDir('acc-term-');
  children = [];
  mirrors = [];
  spawn = vi.fn(() => {
    const c = fakeChild();
    children.push(c);
    return c;
  });
  resizePty = vi.fn(async () => {});
  cmdline = vi.fn(async (pid: number) => `claude attach 0123abcd ${pid}`);
});
afterEach(() => {
  vi.useRealTimers();
});

const settle = async () => {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);
};

describe('TerminalManager', () => {
  it('open spawns script with scriptArgs and the size, and reuses an open terminal', async () => {
    const t = manager();
    const { ticket } = t.open('sid-1', '0123abcd', 120, 40);
    expect(ticket).toMatch(/^[0-9a-f]{64}$/);
    expect(spawn).toHaveBeenCalledTimes(1);
    const [cmd, args, opts] = spawn.mock.calls[0];
    expect(cmd).toBe('/usr/bin/script');
    expect(args).toEqual(scriptArgs('0123abcd', 'linux', CL));
    expect(opts.env).toMatchObject({ TERM: 'xterm-256color', COLORTERM: 'truecolor', COLUMNS: '120', LINES: '40', PATH: '/bin' });
    expect(opts.env.CLAUDECODE).toBeUndefined();
    expect(t.open('sid-1', '0123abcd', 80, 24).ticket).toBe(ticket);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(t.isOpen('0123abcd')).toBe(true);
    expect(t.isOpen('99999999')).toBe(false);
  });

  it('claude nowhere: open throws ClaudeMissingError and keeps nothing', () => {
    const t = manager({ claude: () => null });
    expect(() => t.open('sid-1', '0123abcd', 120, 40)).toThrow(ClaudeMissingError);
    expect(spawn).not.toHaveBeenCalled();
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it("passes the session's own CLAUDE_CONFIG_DIR to the attach (after a reopen too), never the default one", async () => {
    const t = manager({ home: '/home/u', env: { PATH: '/bin', CLAUDE_CONFIG_DIR: '/elsewhere' } });
    t.open('sid-1', '0123abcd', 120, 40, '/home/u/.claude-work');
    expect(spawn.mock.calls[0][2].env.CLAUDE_CONFIG_DIR).toBe('/home/u/.claude-work');
    t.subscribe('sid-1', sub());
    mirrors[0].agent = true;
    children[0].stdout.write('x');
    await settle();
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn.mock.calls[1][2].env.CLAUDE_CONFIG_DIR).toBe('/home/u/.claude-work');
    t.open('sid-2', '89abcdef', 120, 40, '/home/u/.claude');
    expect(spawn.mock.calls[2][2].env.CLAUDE_CONFIG_DIR).toBeUndefined();
  });

  it('joining an open terminal (a second tab) applies the joiner size at once', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    await settle();
    resizePty.mockClear();
    t.open('sid-1', '0123abcd', 90, 30);
    await vi.advanceTimersByTimeAsync(100);
    expect(resizePty).toHaveBeenCalledWith(children[0].pid + 5000, 90, 30);
    expect(mirrors[0].resized).toEqual([[90, 30]]);
  });

  it('pty output reaches subscribers as frames, throttled', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    mirrors[0].frames.push('F1', 'F2');
    children[0].stdout.write('a');
    await settle();
    expect(s.frames).toEqual(['FULL', 'F1']);
    children[0].stdout.write('b');
    await settle();
    expect(s.frames).toEqual(['FULL', 'F1']);
    await vi.advanceTimersByTimeAsync(33);
    expect(s.frames).toEqual(['FULL', 'F1', 'F2']);
  });

  it('a late subscriber gets a full repaint', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const a = sub();
    t.subscribe('sid-1', a);
    const b = sub();
    t.subscribe('sid-1', b);
    expect(b.frames).toEqual(['FULL']);
  });

  it('input writes to stdin', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    t.input('sid-1', 'ls\r');
    await settle();
    expect(children[0].written.join('')).toBe('ls\r');
  });

  it('a permission mode switch writes only Shift+Tab, reads the mirror, and holds the keys of the person until released', async () => {
    const t = manager();
    expect(t.modeScreen('sid-1')).toBeNull(); // no terminal open
    t.open('sid-1', '0123abcd', 120, 40);
    const ms = t.modeScreen('sid-1')!;
    expect(ms).not.toBeNull();
    expect(t.modeScreen('sid-1')).toBeNull(); // one switch at a time
    expect(await ms.screen.rows()).toEqual(['ROWS']);
    await ms.screen.shiftTab();
    expect(t.input('sid-1', 'hi\r')).toBe(false); // held: the app sends it again
    await settle();
    expect(children[0].written.join('')).toBe('\x1b[Z');
    ms.release();
    expect(t.input('sid-1', 'hi\r')).toBe(true);
    await settle();
    expect(children[0].written.join('')).toBe('\x1b[Zhi\r');
  });

  it('respects the pipe: while the attach does not read, keys queue up to a cap, then are refused whole', async () => {
    const done: (() => void)[] = [];
    const written: string[] = [];
    spawn.mockImplementationOnce(() => {
      const c = fakeChild();
      // An attach that does not read: nothing written is taken until the test says so.
      (c as unknown as { stdin: Writable }).stdin = new Writable({
        highWaterMark: 1024,
        write(chunk, _enc, cb) {
          written.push(String(chunk));
          done.push(cb);
        },
      });
      children.push(c);
      return c;
    });
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const paste = 'p'.repeat(64 * 1024);
    for (let i = 0; i < 4; i++) expect(t.input('sid-1', paste)).toBe(true);
    expect(t.input('sid-1', paste)).toBe(false);
    expect(t.input('sid-1', 'x')).toBe(false);
    // The attach reads again: the queue drains and keys are taken.
    while (done.length > 0) {
      done.shift()!();
      await settle();
    }
    expect(t.input('sid-1', 'x')).toBe(true);
    while (done.length > 0) done.shift()!();
    await settle();
    expect(written.join('')).toBe(paste.repeat(4) + 'x');
  });

  it('a /exit refused by the full pipe does not count as leaving', async () => {
    const done: (() => void)[] = [];
    spawn.mockImplementationOnce(() => {
      const c = fakeChild();
      (c as unknown as { stdin: Writable }).stdin = new Writable({ write: (_c, _e, cb) => void done.push(cb) });
      children.push(c);
      return c;
    });
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    for (let i = 0; i < 4; i++) t.input('sid-1', 'p'.repeat(64 * 1024));
    mirrors[0].prompt = '❯ /exit';
    expect(t.input('sid-1', '\r')).toBe(false);
    mirrors[0].agent = true;
    children[0].stdout.write('x');
    await settle();
    expect(s.notices).toEqual(['agent-view']);
    expect(s.closes).toEqual([]);
  });

  it('a write error on the attach stdin (EPIPE once it is killed with keys pending) does not crash the hub', () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    t.input('sid-1', 'x');
    expect(() => children[0].stdin.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }))).not.toThrow();
  });

  it('input is taken (not refused) while reopening or after close: those keys are dropped on purpose', async () => {
    const t = manager();
    expect(t.input('nope', 'x')).toBe(true);
    t.open('sid-1', '0123abcd', 120, 40);
    t.subscribe('sid-1', sub());
    mirrors[0].agent = true;
    children[0].stdout.write('x');
    await settle();
    expect(t.input('sid-1', 'q')).toBe(true);
  });

  it('resize clamps and is debounced', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    await settle();
    resizePty.mockClear();
    t.resize('sid-1', 10, 1);
    t.resize('sid-1', 900, 900);
    await vi.advanceTimersByTimeAsync(99);
    expect(resizePty).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(resizePty).toHaveBeenCalledTimes(1);
    expect(resizePty).toHaveBeenCalledWith(children[0].pid + 5000, 400, 200);
    expect(mirrors[0].resized).toEqual([[400, 200]]);
  });

  it('agent view on screen: notice, no frame, kill and reopen, input dropped meanwhile', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    mirrors[0].agent = true;
    mirrors[0].frames.push('AGENTS');
    children[0].stdout.write('x');
    await settle();
    expect(s.notices).toEqual(['agent-view']);
    expect(s.frames).not.toContain('AGENTS');
    expect(children[0].kill).toHaveBeenCalled();
    expect(spawn).toHaveBeenCalledTimes(2);
    t.input('sid-1', 'q');
    await settle();
    expect(children[1].written).toEqual([]);
    expect(s.closes).toEqual([]);
    children[1].stdout.write('prompt');
    await settle();
    t.input('sid-1', 'q');
    await settle();
    expect(children[1].written.join('')).toBe('q');
  });

  it('after a reopen, every view first gets a reset frame (modes off, screen cleared), then normal frames', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    mirrors[0].agent = true;
    children[0].stdout.write('x');
    await settle();
    expect(spawn).toHaveBeenCalledTimes(2);
    mirrors[1].frames.push('F1');
    children[1].stdout.write('prompt');
    await settle();
    expect(s.frames).toEqual(['FULL', 'RESET']);
    await vi.advanceTimersByTimeAsync(33);
    children[1].stdout.write('more');
    await settle();
    expect(s.frames).toEqual(['FULL', 'RESET', 'F1']);
  });

  it('the agents view coming back again and again: after 3 reopens in a minute the terminal closes', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    for (let i = 0; i < 3; i++) {
      mirrors[i].agent = true;
      children[i].stdout.write('x');
      await settle();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(spawn).toHaveBeenCalledTimes(4);
    expect(s.closes).toEqual([]);
    mirrors[3].agent = true;
    children[3].stdout.write('x');
    await settle();
    expect(spawn).toHaveBeenCalledTimes(4);
    expect(s.closes).toEqual(['reopen-limit']);
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('reopens spread over more than a minute do not count together', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    for (let i = 0; i < 5; i++) {
      mirrors[i].agent = true;
      children[i].stdout.write('x');
      await settle();
      await vi.advanceTimersByTimeAsync(25_000);
    }
    expect(spawn).toHaveBeenCalledTimes(6);
    expect(s.closes).toEqual([]);
  });

  it('/exit then the agents view: closes as left (the app goes back to chat), no reopen', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    mirrors[0].prompt = '❯ /exi';
    t.input('sid-1', 't\r'); // the last key and the Enter in one batch
    mirrors[0].agent = true;
    children[0].stdout.write('x');
    await settle();
    expect(s.closes).toEqual(['left']);
    expect(s.notices).toEqual([]);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(children[0].kill).toHaveBeenCalled();
  });

  it('/quit in a bordered prompt counts; another command, or the agents view long after /exit, reopens', async () => {
    for (const [prompt, keys, wait, expected] of [
      ['│ > /quit   │', '\r', 0, 'left'],
      ['❯ /exit-plan', '\r', 0, 'reopen'],
      ['❯ /exit', '\r', 6000, 'reopen'],
      ['❯ ', '\x1b[D', 0, 'reopen'],
    ] as const) {
      spawn.mockClear();
      const t = manager();
      t.open('sid-1', '0123abcd', 120, 40);
      const s = sub();
      t.subscribe('sid-1', s);
      await settle();
      const m = mirrors[mirrors.length - 1];
      m.prompt = prompt;
      t.input('sid-1', keys);
      if (wait) await vi.advanceTimersByTimeAsync(wait);
      m.agent = true;
      children[children.length - 1].stdout.write('x');
      await settle();
      expect(expected === 'left' ? s.closes : s.notices, prompt).toEqual(expected === 'left' ? ['left'] : ['agent-view']);
      t.close('sid-1', 'detached');
    }
  });

  it('a new attach gets the current size as soon as it is found (after a reopen too)', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    await settle();
    expect(resizePty).toHaveBeenCalledWith(children[0].pid + 5000, 120, 40);
    t.resize('sid-1', 90, 30);
    await vi.advanceTimersByTimeAsync(100);
    t.subscribe('sid-1', sub());
    mirrors[0].agent = true;
    children[0].stdout.write('x');
    await settle();
    expect(spawn.mock.calls[1][2].env).toMatchObject({ COLUMNS: '90', LINES: '30' });
    expect(resizePty).toHaveBeenLastCalledWith(children[1].pid + 5000, 90, 30);
  });

  it('a key that arrives with the agents view already in the mirror, before its frame, is dropped', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    mirrors[0].agent = true; // drawn, but the throttle has not flushed it yet
    t.input('sid-1', ' ');
    await settle();
    expect(children[0].written).toEqual([]);
    expect(s.notices).toEqual(['agent-view']);
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it('the command-line guard checks often by default (well under a second)', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    cmdline.mockResolvedValue('claude agents');
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(s.notices).toEqual(['agent-view']);
  });

  it('agent view by command line: the attach became claude agents', async () => {
    const t = manager({ guardMs: 1000 });
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    cmdline.mockResolvedValue('claude agents');
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(s.notices).toEqual(['agent-view']);
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it('openSessions lists the sessions with an open terminal', async () => {
    const t = manager();
    expect(t.openSessions()).toEqual([]);
    t.open('sid-1', '0123abcd', 120, 40);
    expect(t.openSessions()).toEqual(['sid-1']);
    t.close('sid-1', 'disabled');
    expect(t.openSessions()).toEqual([]);
  });

  it('child exit emits closed', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    children[0].emit('close', 0);
    await settle();
    expect(s.closes).toEqual(['exited']);
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('last unsubscribe closes after the grace period; a re-subscribe keeps it', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const off = t.subscribe('sid-1', sub());
    off();
    await vi.advanceTimersByTimeAsync(4000);
    const off2 = t.subscribe('sid-1', sub());
    await vi.advanceTimersByTimeAsync(2000);
    expect(t.isOpen('0123abcd')).toBe(true);
    off2();
    await vi.advanceTimersByTimeAsync(5000);
    expect(children[0].kill).toHaveBeenCalled();
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('each open gets its own lease; the same ticket for everyone', () => {
    const t = manager();
    const a = t.open('sid-1', '0123abcd', 120, 40);
    const b = t.open('sid-1', '0123abcd', 120, 40);
    expect(a.lease).toMatch(/^[0-9a-f]{32}$/);
    expect(b.lease).not.toBe(a.lease);
    expect(b.ticket).toBe(a.ticket);
  });

  it('Terminal -> Chat -> Terminal: the old view leaving after the new one opened keeps the terminal', async () => {
    const t = manager();
    const old = t.open('sid-1', '0123abcd', 120, 40);
    const offOld = t.subscribe('sid-1', sub());
    const fresh = t.open('sid-1', '0123abcd', 120, 40); // the new view, before its stream is up
    offOld();
    t.leave('sid-1', old.lease);
    const s = sub();
    t.subscribe('sid-1', s);
    await vi.advanceTimersByTimeAsync(6000);
    expect(t.isOpen('0123abcd')).toBe(true);
    expect(s.closes).toEqual([]);
    expect(children[0].kill).not.toHaveBeenCalled();
    t.leave('sid-1', fresh.lease);
    expect(s.closes).toEqual(['detached']);
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('leaving in one tab does not close the terminal of another tab', () => {
    const t = manager();
    const a = t.open('sid-1', '0123abcd', 120, 40);
    const sa = sub();
    t.subscribe('sid-1', sa, a.lease);
    const b = t.open('sid-1', '0123abcd', 120, 40);
    const sb = sub();
    t.subscribe('sid-1', sb, b.lease);
    t.leave('sid-1', a.lease);
    expect(sb.closes).toEqual([]);
    expect(t.isOpen('0123abcd')).toBe(true);
  });

  it('a tab closed without leaving does not hold the terminal: the last view leaving still closes it at once', async () => {
    const t = manager();
    const a = t.open('sid-1', '0123abcd', 120, 40);
    const offA = t.subscribe('sid-1', sub(), a.lease);
    const b = t.open('sid-1', '0123abcd', 120, 40);
    const sb = sub();
    t.subscribe('sid-1', sb, b.lease);
    offA(); // tab A closed or reloaded: its stream ends, its DELETE never comes
    await vi.advanceTimersByTimeAsync(6000);
    expect(t.isOpen('0123abcd')).toBe(true);
    t.leave('sid-1', b.lease);
    expect(sb.closes).toEqual(['detached']);
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('the last holder leaving closes at once; an unknown lease changes nothing', () => {
    const t = manager();
    const a = t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    t.leave('sid-1', 'f'.repeat(32));
    t.leave('sid-2', a.lease);
    expect(t.isOpen('0123abcd')).toBe(true);
    t.leave('sid-1', a.lease);
    expect(s.closes).toEqual(['detached']);
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('an open nobody subscribes to closes after the grace period', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.isOpen('0123abcd')).toBe(false);
  });

  it('logs open and close without screen content', async () => {
    const logs: string[] = [];
    const t = manager({ log: (m) => logs.push(m) });
    t.open('sid-1', '0123abcd', 120, 40);
    mirrors[0].frames.push('SCREEN-DATA');
    t.subscribe('sid-1', sub());
    children[0].stdout.write('SCREEN-BYTES');
    await settle();
    t.close('sid-1', 'detached');
    expect(logs).toContain('terminal opened for sid-1');
    expect(logs).toContain('terminal closed for sid-1: detached');
    expect(logs.join('\n')).not.toMatch(/SCREEN/);
  });

  it('at most two', () => {
    const t = manager();
    t.open('a', '0000000a', 80, 24);
    t.open('b', '0000000b', 80, 24);
    expect(() => t.open('c', '0000000c', 80, 24)).toThrow(TooManyTerminalsError);
  });

  it('closeAll kills the child and empties the pid file', async () => {
    const t = manager();
    t.open('sid-1', '0123abcd', 120, 40);
    const s = sub();
    t.subscribe('sid-1', s);
    await settle();
    const file = path.join(home, 'terminals.json');
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).pids).toEqual([children[0].pid, children[0].pid + 5000]);
    await t.closeAll();
    expect(children[0].kill).toHaveBeenCalled();
    expect(s.closes).toEqual(['hub-stopped']);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).pids).toEqual([]);
  });

  it('ticketOk is bound to the session', () => {
    const t = manager();
    const { ticket } = t.open('sid-1', '0123abcd', 120, 40);
    expect(t.ticketOk('sid-1', ticket)).toBe(true);
    expect(t.ticketOk('sid-2', ticket)).toBe(false);
    expect(t.ticketOk('sid-1', 'x'.repeat(64))).toBe(false);
    expect(t.ticketOk('sid-1', '')).toBe(false);
  });
});

describe('reapOrphans', () => {
  it('kills listed pids that still run claude attach, then removes the file', async () => {
    const file = path.join(home, 'terminals.json');
    fs.writeFileSync(file, JSON.stringify({ pids: [111, 222, 333] }));
    const kill = vi.fn();
    const cmd = async (pid: number) => (pid === 333 ? '/usr/bin/vim' : 'script -qfec claude attach 0123abcd /dev/null');
    await reapOrphans(file, kill, cmd);
    expect(kill.mock.calls).toEqual([[111, 'SIGTERM'], [222, 'SIGTERM']]);
    expect(fs.existsSync(file)).toBe(false);
  });
  it('a missing or malformed file does not throw', async () => {
    const file = path.join(home, 'terminals.json');
    await expect(reapOrphans(file, vi.fn(), async () => null)).resolves.toBeUndefined();
    fs.writeFileSync(file, '{oops');
    await expect(reapOrphans(file, vi.fn(), async () => null)).resolves.toBeUndefined();
  });
});
