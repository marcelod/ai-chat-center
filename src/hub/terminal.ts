// Terminal mode (spec 2026-12-03-terminal-mode): the hub keeps one `claude attach <bgId>` open under `script`
// per open terminal and streams its screen to the app. The bytes go into a TerminalMirror; subscribers get
// only the mirror's masked frames. The agents view of `claude attach` (every background session of the user,
// with remove and dispatch) must never reach the app: when the screen or the process shows it, the attach is
// killed and a fresh one opened. Nothing read from the pty is ever logged.
import { spawn as nodeSpawn, execFile, type ChildProcess } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attachCommand, cleanEnv, configDirFor, isBgId, type Spawn } from './bgSessions.js';
import type { ClaudeResolver } from '../core/claudePath.js';
import { TerminalMirror } from './terminalScreen.js';
import { SHIFT_TAB, type ModeScreen } from './modeSwitch.js';
import { paths } from '../core/paths.js';

/** 'left': `/exit` or `/quit` was typed; in an attach it leaves for the agents view, so the app goes back to chat. */
/** 'reopen-limit': the agents view kept coming back (MAX_REOPENS within REOPEN_WINDOW_MS), so the terminal gave up. */
export type CloseReason = 'detached' | 'exited' | 'left' | 'error' | 'hub-stopped' | 'disabled' | 'reopen-limit';

/** How long after an Enter on `/exit` the agents view counts as leaving, not as the ← or Ctrl+C escape. */
export const LEAVE_MS = 5000;
/** The prompt row (box borders and the ❯ or > marker allowed) holding only `/exit` or `/quit`. */
const LEAVE_RE = /^[│|\s]*(?:[❯>]\s*)?\/(?:exit|quit)[│|\s]*$/;

export interface TerminalSubscriber {
  frame(data: string): void;
  notice(code: 'agent-view'): void;
  closed(reason: CloseReason): void;
}

export interface TerminalDeps {
  spawn?: Spawn;
  /** The full paths of `claude` and `script` (defaults: resolveClaude, resolveScript). */
  claude?: ClaudeResolver;
  script?: ClaudeResolver;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  /** The home folder (default os.homedir()), for configDirFor. */
  home?: string;
  mirror?: (cols: number, rows: number) => TerminalMirror;
  /** Tells the attach's pty its new size (Linux `stty -F`, macOS `stty -f`) and sends it SIGWINCH. */
  resizePty?: (attachPid: number, cols: number, rows: number) => Promise<void>;
  /** The `claude attach` process under `script`, or null while it has not started. */
  attachPid?: (scriptPid: number) => Promise<number | null>;
  /** A process's command line, or null when it is gone or cannot be read. */
  cmdline?: (pid: number) => Promise<string | null>;
  /** The secrets masked on screen (token, keys, install secret). */
  secrets: () => string[];
  log?: (m: string) => void;
  /** Where the pids of open terminals are kept, for the next hub to reap (default ~/.ai-chat-center/terminals.json). */
  pidFile?: string;
  kill?: (pid: number, signal: NodeJS.Signals) => void;
  graceMs?: number;
  frameMs?: number;
  guardMs?: number;
  maxOpen?: number;
}

export class TooManyTerminalsError extends Error {
  constructor() {
    super('too many open terminals');
    this.name = 'TooManyTerminalsError';
  }
}

export const MIN_COLS = 20;
export const MAX_COLS = 400;
export const MIN_ROWS = 5;
export const MAX_ROWS = 200;
const RESIZE_DEBOUNCE_MS = 100;
/**
 * The most key bytes waiting for the attach to read (its stdin buffer in the hub). An input that would go over is
 * refused whole (the app sends the same keys again a moment later); an input on an empty pipe always goes, so a
 * 64 KB paste is never refused on its own.
 */
export const MAX_PENDING_INPUT = 256 * 1024;
const ATTACH_PID_TRIES = 20;
const ATTACH_PID_EVERY_MS = 100;
/** At most this many reopens (agents view blocked) within REOPEN_WINDOW_MS; one more closes the terminal. */
export const MAX_REOPENS = 3;
export const REOPEN_WINDOW_MS = 60_000;
/** How often the attach's command line is checked (it becomes `claude agents` when the agents view opens). */
const GUARD_MS = 200;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

interface Term {
  sid: string;
  bgId: string;
  /** The session's CLAUDE_CONFIG_DIR, or undefined for the default (never passed explicitly: configDirFor). */
  configDir: string | undefined;
  ticket: string;
  child: ChildProcess;
  mirror: TerminalMirror;
  subs: Set<TerminalSubscriber>;
  /**
   * One lease per open (a view in a tab): leaving releases only that one, and the terminal closes when the last
   * is released, so a view that leaves after a new one joined (quick switch, StrictMode, another tab) keeps it.
   * A lease holds only while its stream is up or for graceMs after the open: a tab closed without leaving
   * (no DELETE) must not keep the terminal from closing when the last real view leaves.
   */
  leases: Map<string, { at: number; subs: number }>;
  attachPid: number | null;
  cols: number;
  rows: number;
  lastFrame: number;
  frameTimer: NodeJS.Timeout | null;
  graceTimer: NodeJS.Timeout | null;
  resizeTimer: NodeJS.Timeout | null;
  guardTimer: NodeJS.Timeout | null;
  /** Between an agents-view kill and the first output of the new attach: input is dropped. */
  reopening: boolean;
  /** The next frame is the new attach's reset frame (the views still show the old one). */
  resetNext: boolean;
  /** When the recent reopens happened (within REOPEN_WINDOW_MS). */
  reopens: number[];
  /** When an Enter was sent on a `/exit` or `/quit` prompt (0: never). */
  leaveAt: number;
  closed: boolean;
}

export class TerminalManager {
  private terms = new Map<string, Term>();
  /** Sessions whose terminal is in a permission mode switch (spec 2026-12-15-permission-mode). */
  private switching = new Set<string>();
  private spawnFn: Spawn;
  private platform: NodeJS.Platform;
  private log: (m: string) => void;
  private kill: (pid: number, signal: NodeJS.Signals) => void;

  constructor(private deps: TerminalDeps) {
    this.spawnFn = deps.spawn ?? (nodeSpawn as Spawn);
    this.platform = deps.platform ?? process.platform;
    this.log = deps.log ?? (() => {});
    this.kill = deps.kill ?? ((pid, sig) => process.kill(pid, sig));
  }

  private get graceMs() {
    return this.deps.graceMs ?? 5000;
  }
  private get frameMs() {
    return this.deps.frameMs ?? 33;
  }

  open(sid: string, bgId: string, cols: number, rows: number, configDir?: string): { ticket: string; lease: string } {
    if (!isBgId(bgId)) throw new Error('invalid background session id');
    const have = this.terms.get(sid);
    if (have) {
      // Another tab joins: its size wins now, not only once it resizes or gains focus.
      this.resize(sid, cols, rows);
      return { ticket: have.ticket, lease: this.newLease(have) };
    }
    if (this.terms.size >= (this.deps.maxOpen ?? 2)) throw new TooManyTerminalsError();
    // `claude` or `script` nowhere: ClaudeMissingError before anything is kept (the route answers claude-missing).
    attachCommand(bgId, this.platform, this.deps);
    const c = clamp(cols, MIN_COLS, MAX_COLS);
    const r = clamp(rows, MIN_ROWS, MAX_ROWS);
    const t: Term = {
      sid,
      bgId,
      configDir: configDirFor(configDir, this.deps.home, this.platform),
      ticket: randomBytes(32).toString('hex'),
      child: undefined as unknown as ChildProcess,
      mirror: this.newMirror(c, r),
      subs: new Set(),
      leases: new Map(),
      attachPid: null,
      cols: c,
      rows: r,
      lastFrame: 0,
      frameTimer: null,
      graceTimer: null,
      resizeTimer: null,
      guardTimer: null,
      reopening: false,
      resetNext: false,
      reopens: [],
      leaveAt: 0,
      closed: false,
    };
    this.terms.set(sid, t);
    this.start(t);
    t.guardTimer = setInterval(() => void this.guardProcess(t), this.deps.guardMs ?? GUARD_MS);
    this.startGrace(t);
    this.log(`terminal opened for ${sid}`);
    return { ticket: t.ticket, lease: this.newLease(t) };
  }

  private newLease(t: Term): string {
    const lease = randomBytes(16).toString('hex');
    t.leases.set(lease, { at: Date.now(), subs: 0 });
    return lease;
  }

  /** A view leaves: releases its lease, and closes the terminal when no other view holds it. */
  leave(sid: string, lease: string): void {
    const t = this.terms.get(sid);
    if (!t || typeof lease !== 'string' || !t.leases.delete(lease)) return;
    const now = Date.now();
    for (const [k, l] of t.leases) if (l.subs === 0 && now - l.at >= this.graceMs) t.leases.delete(k);
    if (t.leases.size === 0) this.close(sid, 'detached');
  }

  /** The sessions with an open terminal. */
  openSessions(): string[] {
    return [...this.terms.values()].filter((t) => !t.closed).map((t) => t.sid);
  }

  isOpen(bgId: string): boolean {
    for (const t of this.terms.values()) if (t.bgId === bgId) return true;
    return false;
  }

  ticketOk(sid: string, ticket: string): boolean {
    const t = this.terms.get(sid);
    if (!t || typeof ticket !== 'string') return false;
    const a = Buffer.from(ticket);
    const b = Buffer.from(t.ticket);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** `lease`: the open this stream belongs to (it holds the terminal while the stream is up). */
  subscribe(sid: string, s: TerminalSubscriber, lease?: string): () => void {
    const t = this.terms.get(sid);
    if (!t) {
      s.closed('detached');
      return () => {};
    }
    const held = lease === undefined ? undefined : t.leases.get(lease);
    if (held) held.subs++;
    // Bring the others up to date first: the full frame below marks every row as sent.
    this.flush(t);
    t.subs.add(s);
    if (t.graceTimer) clearTimeout(t.graceTimer);
    t.graceTimer = null;
    const full = t.mirror.frame(true);
    if (full) s.frame(full);
    return () => {
      if (held && held.subs > 0) {
        held.subs--;
        held.at = Date.now();
      }
      t.subs.delete(s);
      if (t.subs.size === 0 && !t.closed) this.startGrace(t);
    };
  }

  /**
   * Sends keys to the attach. False when its stdin is backed up (MAX_PENDING_INPUT): nothing was written, the
   * caller should send them again later. Keys dropped on purpose (no terminal, reopening, agents view) count as taken.
   */
  input(sid: string, data: string): boolean {
    const t = this.terms.get(sid);
    if (!t || t.reopening || t.closed) return true;
    // A permission mode switch is pressing Shift+Tab: the person's keys wait (the app sends them again), so typed
    // text cannot start a turn in a mode the switch only passes through.
    if (this.switching.has(sid)) return false;
    // The agents view may be drawn already while its frame waits for the throttle: no key may act on it.
    if (t.mirror.isAgentView()) {
      this.reopen(t);
      return true;
    }
    const stdin = t.child.stdin;
    if (!stdin) return true;
    const pending = stdin.writableLength;
    if (pending > 0 && pending + Buffer.byteLength(data) > MAX_PENDING_INPUT) return false;
    const enter = data.indexOf('\r');
    if (enter >= 0) {
      // The prompt as the mirror shows it, plus printable keys sent in the same batch before the Enter.
      const typed = data.slice(0, enter);
      if (/^[\x20-\x7e]*$/.test(typed) && LEAVE_RE.test(t.mirror.promptLine() + typed)) t.leaveAt = Date.now();
    }
    stdin.write(data);
    return true;
  }

  /**
   * The open terminal's screen for a permission mode switch: its rows from the mirror, and Shift+Tab written
   * straight to the attach. Null when no terminal is open (or one switch already runs). `release` must be called
   * at the end: until then the person's keys are held back (input() answers false).
   */
  modeScreen(sid: string): { screen: ModeScreen; release: () => void } | null {
    const t = this.terms.get(sid);
    if (!t || t.closed || t.reopening || this.switching.has(sid)) return null;
    this.switching.add(sid);
    const screen: ModeScreen = {
      rows: () => (t.closed || t.reopening ? [] : t.mirror.visibleRows()),
      shiftTab: () => {
        if (!t.closed && !t.reopening) t.child.stdin?.write(SHIFT_TAB);
      },
    };
    return { screen, release: () => this.switching.delete(sid) };
  }

  resize(sid: string, cols: number, rows: number): void {
    const t = this.terms.get(sid);
    if (!t) return;
    t.cols = clamp(cols, MIN_COLS, MAX_COLS);
    t.rows = clamp(rows, MIN_ROWS, MAX_ROWS);
    if (t.resizeTimer) clearTimeout(t.resizeTimer);
    t.resizeTimer = setTimeout(() => {
      t.resizeTimer = null;
      if (t.closed) return;
      t.mirror.resize(t.cols, t.rows);
      if (t.attachPid !== null) this.resizePty(t.attachPid, t.cols, t.rows).catch((e) => this.log(`terminal resize failed for ${sid}: ${(e as Error).message}`));
    }, RESIZE_DEBOUNCE_MS);
  }

  close(sid: string, reason: CloseReason): void {
    const t = this.terms.get(sid);
    if (!t) return;
    t.closed = true;
    this.terms.delete(sid);
    for (const timer of [t.frameTimer, t.graceTimer, t.resizeTimer]) if (timer) clearTimeout(timer);
    if (t.guardTimer) clearInterval(t.guardTimer);
    this.stopChild(t);
    t.mirror.dispose();
    for (const s of t.subs) s.closed(reason);
    t.subs.clear();
    this.writePids();
    this.log(`terminal closed for ${sid}: ${reason}`);
  }

  async closeAll(): Promise<void> {
    for (const sid of [...this.terms.keys()]) this.close(sid, 'hub-stopped');
    this.writePids();
  }

  private resizePty(pid: number, cols: number, rows: number): Promise<void> {
    return (this.deps.resizePty ?? ((p, c, r) => resizeAttachPty(p, c, r, this.platform)))(pid, cols, rows);
  }

  private newMirror(cols: number, rows: number): TerminalMirror {
    return this.deps.mirror ? this.deps.mirror(cols, rows) : new TerminalMirror(cols, rows, this.deps.secrets);
  }

  private start(t: Term): void {
    const env = { ...cleanEnv(this.deps.env ?? process.env, t.configDir), TERM: 'xterm-256color', COLORTERM: 'truecolor', COLUMNS: String(t.cols), LINES: String(t.rows) };
    let cmd: { file: string; args: string[] };
    try {
      cmd = attachCommand(t.bgId, this.platform, this.deps);
    } catch (e) {
      this.log(`terminal for ${t.sid}: ${(e as Error).message}`);
      return this.close(t.sid, 'error');
    }
    const child = this.spawnFn(cmd.file, cmd.args, { cwd: os.homedir(), env, stdio: ['pipe', 'pipe', 'pipe'] });
    t.child = child;
    t.attachPid = null;
    child.stdout?.on('data', (d: Buffer | string) => {
      if (t.child !== child || t.closed) return;
      if (t.reopening) t.reopening = false;
      void t.mirror.write(typeof d === 'string' ? d : new Uint8Array(d)).then(() => this.schedule(t));
    });
    child.stderr?.resume();
    // Keys still pending when the attach is killed (leave, reopen) fail with EPIPE: an unheard error would crash the hub.
    child.stdin?.on('error', () => {});
    child.on('error', () => {
      if (t.child === child) this.close(t.sid, 'error');
    });
    child.on('close', () => {
      if (t.child === child) this.close(t.sid, 'exited');
    });
    void this.findAttachPid(t, child);
    this.writePids();
  }

  private async findAttachPid(t: Term, child: ChildProcess): Promise<void> {
    if (!child.pid) return;
    const find = this.deps.attachPid ?? ((pid) => findAttachPid(pid, this.platform));
    for (let i = 0; i < ATTACH_PID_TRIES; i++) {
      if (t.child !== child || t.closed) return;
      const pid = await find(child.pid).catch(() => null);
      if (pid !== null) {
        if (t.child === child && !t.closed) {
          t.attachPid = pid;
          this.writePids();
          // The session draws at the size the last attach reported: say this one's now (a reopened attach
          // would otherwise keep the old width).
          this.resizePty(pid, t.cols, t.rows).catch((e) => this.log(`terminal resize failed for ${t.sid}: ${(e as Error).message}`));
        }
        return;
      }
      await new Promise((r) => setTimeout(r, ATTACH_PID_EVERY_MS));
    }
  }

  private stopChild(t: Term): void {
    const pids = [t.child?.pid, t.attachPid];
    try {
      t.child?.kill('SIGTERM');
    } catch {
      /* already gone */
    }
    if (pids[1]) {
      try {
        this.kill(pids[1], 'SIGTERM');
      } catch {
        /* already gone */
      }
    }
  }

  private startGrace(t: Term): void {
    if (t.graceTimer) clearTimeout(t.graceTimer);
    t.graceTimer = setTimeout(() => this.close(t.sid, 'detached'), this.graceMs);
  }

  /** Leading-edge throttle: the first change goes at once, then at most one frame every frameMs. */
  private schedule(t: Term): void {
    if (t.closed || t.frameTimer) return;
    const wait = t.lastFrame + this.frameMs - Date.now();
    if (wait <= 0) this.flush(t);
    else
      t.frameTimer = setTimeout(() => {
        t.frameTimer = null;
        this.flush(t);
      }, wait);
  }

  private flush(t: Term): void {
    if (t.closed || t.reopening) return;
    if (t.mirror.isAgentView()) return this.reopen(t);
    const f = t.resetNext ? t.mirror.resetFrame() : t.mirror.frame(false);
    t.resetNext = false;
    if (!f) return;
    t.lastFrame = Date.now();
    for (const s of t.subs) s.frame(f);
  }

  private async guardProcess(t: Term): Promise<void> {
    if (t.closed || t.reopening || t.attachPid === null) return;
    const read = this.deps.cmdline ?? ((pid) => readCmdline(pid, this.platform));
    const cmd = await read(t.attachPid).catch(() => null);
    if (cmd !== null && !t.closed && !t.reopening && !cmd.includes(`attach ${t.bgId}`)) this.reopen(t);
  }

  /** The agents view showed: never let it reach the app; start a fresh attach on the same session. */
  private reopen(t: Term): void {
    if (t.leaveAt && Date.now() - t.leaveAt < LEAVE_MS) {
      // `/exit` in an attach leaves the session for the agents view: the person wanted out, not a reopen.
      this.log(`terminal for ${t.sid}: left with /exit`);
      return this.close(t.sid, 'left');
    }
    const now = Date.now();
    t.reopens = t.reopens.filter((at) => now - at < REOPEN_WINDOW_MS);
    if (t.reopens.length >= MAX_REOPENS) {
      this.log(`terminal for ${t.sid}: agents view keeps coming back, closing`);
      return this.close(t.sid, 'reopen-limit');
    }
    t.reopens.push(now);
    for (const s of t.subs) s.notice('agent-view');
    this.log(`terminal for ${t.sid}: agents view blocked, reopening`);
    t.reopening = true;
    t.resetNext = true;
    if (t.frameTimer) clearTimeout(t.frameTimer);
    t.frameTimer = null;
    this.stopChild(t);
    t.mirror.dispose();
    t.mirror = this.newMirror(t.cols, t.rows);
    this.start(t);
  }

  private writePids(): void {
    const pids: number[] = [];
    for (const t of this.terms.values()) {
      if (t.child?.pid) pids.push(t.child.pid);
      if (t.attachPid) pids.push(t.attachPid);
    }
    const file = this.deps.pidFile ?? paths().terminalsFile;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, JSON.stringify({ pids }), { mode: 0o600 });
    } catch (e) {
      this.log(`terminals file write failed: ${(e as Error).message}`);
    }
  }
}

/** Kills the `script`/`claude attach` processes a previous hub left (it died with a terminal open). */
export async function reapOrphans(
  file: string = paths().terminalsFile,
  kill: (pid: number, signal: NodeJS.Signals) => void = (pid, sig) => process.kill(pid, sig),
  cmdline: (pid: number) => Promise<string | null> = (pid) => readCmdline(pid, process.platform),
): Promise<void> {
  let pids: unknown;
  try {
    pids = (JSON.parse(await fsp.readFile(file, 'utf8')) as { pids?: unknown }).pids;
  } catch {
    pids = undefined;
  }
  if (Array.isArray(pids)) {
    for (const pid of pids) {
      if (!Number.isInteger(pid) || pid <= 1) continue;
      // A pid may have been reused since: only a process that is still an attach is killed.
      const cmd = await cmdline(pid).catch(() => null);
      if (cmd === null || !/\battach\b/.test(cmd)) continue;
      try {
        kill(pid, 'SIGTERM');
      } catch {
        /* gone */
      }
    }
  }
  await fsp.rm(file, { force: true }).catch(() => {});
}

const run = (cmd: string, args: string[]) =>
  new Promise<string>((resolve, reject) => execFile(cmd, args, { timeout: 3000 }, (e, out) => (e ? reject(e) : resolve(String(out)))));

export async function readCmdline(pid: number, platform: NodeJS.Platform): Promise<string | null> {
  try {
    if (platform === 'linux') return (await fsp.readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').join(' ').trim() || null;
    return (await run('ps', ['-o', 'command=', '-p', String(pid)])).trim() || null;
  } catch {
    return null;
  }
}

async function childPids(pid: number, platform: NodeJS.Platform): Promise<number[]> {
  try {
    const out = platform === 'linux' ? await fsp.readFile(`/proc/${pid}/task/${pid}/children`, 'utf8') : await run('pgrep', ['-P', String(pid)]);
    return out.split(/\s+/).filter(Boolean).map(Number).filter(Number.isInteger);
  } catch {
    return [];
  }
}

/** The `claude attach` under `script` (directly, or under the shell `script -c` runs), up to three levels down. */
export async function findAttachPid(scriptPid: number, platform: NodeJS.Platform): Promise<number | null> {
  let level = [scriptPid];
  for (let depth = 0; depth < 3 && level.length > 0; depth++) {
    const next: number[] = [];
    for (const p of level) next.push(...(await childPids(p, platform)));
    for (const p of next) if (/\battach\b/.test((await readCmdline(p, platform)) ?? '')) return p;
    level = next;
  }
  return null;
}

/** Sets the size of the attach's pty from outside (`script` only forwards SIGWINCH from its own terminal). */
export async function resizeAttachPty(pid: number, cols: number, rows: number, platform: NodeJS.Platform): Promise<void> {
  const c = String(clamp(cols, MIN_COLS, MAX_COLS));
  const r = String(clamp(rows, MIN_ROWS, MAX_ROWS));
  if (platform === 'linux') {
    const tty = await fsp.readlink(`/proc/${pid}/fd/0`);
    if (!/^\/dev\/pts\/\d+$/.test(tty)) throw new Error('the attach has no pty');
    await run('stty', ['-F', tty, 'cols', c, 'rows', r]);
  } else {
    const name = (await run('ps', ['-o', 'tty=', '-p', String(pid)])).trim();
    if (!/^ttys\d+$/.test(name)) throw new Error('the attach has no pty');
    await run('stty', ['-f', `/dev/${name}`, 'cols', c, 'rows', r]);
  }
  process.kill(pid, 'SIGWINCH');
}
