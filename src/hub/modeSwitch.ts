// Switching the permission mode of a background session (spec 2026-12-15-permission-mode). Claude Code has no
// command for it but Shift+Tab, which moves one step along its cycle, and no hook fires when the mode changes.
// So the hub presses Shift+Tab one at a time and reads the mode from the footer under the prompt after each
// press. It presses only at a free prompt: Claude Code's dialogs use the same `❯` cursor, and Shift+Tab at a plan
// approval approves the plan. Anything it cannot read ends the switch with nothing more pressed.
import { spawn as nodeSpawn } from 'node:child_process';
import os from 'node:os';
import xtermHeadless from '@xterm/headless';
import unicode11 from '@xterm/addon-unicode11';
import type { KnownMode, PermissionTarget } from '../shared/permissionModes.js';
import { attachCommand, cleanEnv, CommandUnsupportedError, type Spawn } from './bgSessions.js';
import type { ClaudeResolver } from '../core/claudePath.js';
import { setMode } from '../core/meta.js';

/** Shift+Tab as a terminal sends it (CSI Z, back tab). The only key the hub ever sends to switch. */
export const SHIFT_TAB = '\x1b[Z';

/** The footer labels of Claude Code 2.1.347 (`⏸ manual mode on`, `⏵⏵ accept edits on (shift+tab to cycle)`, ...). */
const FOOTER_RE = /(?:⏸|⏵⏵)\s*(manual mode|accept edits|plan mode|auto mode|bypass permissions|don['’]t ask) on\b/;
const LABELS: Record<string, KnownMode> = {
  'manual mode': 'default',
  'accept edits': 'acceptEdits',
  'plan mode': 'plan',
  'auto mode': 'auto',
  'bypass permissions': 'bypassPermissions',
  "don't ask": 'dontAsk',
  'don’t ask': 'dontAsk',
};
/** A horizontal rule of the prompt box (the top one may end with the session's name). */
const RULE_RE = /^─{8,}/;
/** The prompt row: `❯` at the first column, then a space (often a no-break space) or nothing. */
const PROMPT_RE = /^❯(?:[  ]|$)/;
/** A selection cursor (a suggestion list, a picker, a dialog's options): `❯` after some indent. */
const MENU_CURSOR_RE = /^\s+❯[  ]/;
/** How far above the prompt box a menu can reach (the slash suggestions are drawn there). */
const MENU_ROWS = 15;

export interface ScreenRead {
  /** The prompt box is on screen with no menu or dialog around it. */
  prompt: boolean;
  /** The mode in the footer under the prompt box; null when it shows none Claude Code's labels name. */
  mode: KnownMode | null;
}

/** Reads the prompt box and the mode footer from the rendered rows of Claude Code's screen. */
export function readModeScreen(rows: string[]): ScreenRead {
  let p = -1;
  for (let i = rows.length - 1; i >= 1; i--) {
    if (PROMPT_RE.test(rows[i]) && RULE_RE.test(rows[i - 1])) {
      p = i;
      break;
    }
  }
  if (p < 0) return { prompt: false, mode: null };
  let bottom = -1;
  for (let j = p + 1; j < Math.min(rows.length, p + 12); j++) {
    if (RULE_RE.test(rows[j])) {
      bottom = j;
      break;
    }
  }
  if (bottom < 0) return { prompt: false, mode: null };
  const near = [...rows.slice(Math.max(0, p - 1 - MENU_ROWS), p - 1), ...rows.slice(bottom + 1)];
  const menu = near.some((r) => MENU_CURSOR_RE.test(r));
  let mode: KnownMode | null = null;
  for (const r of rows.slice(bottom + 1)) {
    const m = FOOTER_RE.exec(r);
    if (m) {
      mode = LABELS[m[1]] ?? null;
      break;
    }
  }
  return { prompt: !menu, mode };
}

export interface ModeScreen {
  /** The rendered rows of the visible screen. */
  rows(): string[] | Promise<string[]>;
  /** Sends Shift+Tab. */
  shiftTab(): void | Promise<void>;
}

export type ModeOutcome = 'switched' | 'already' | 'unavailable' | 'not-at-prompt' | 'not-confirmed';
export interface ModeResult {
  outcome: ModeOutcome;
  /** The mode last read on screen (null when none could be read). */
  mode: KnownMode | null;
  presses: number;
}

export interface SwitchOptions {
  maxPresses?: number;
  /** How long to wait for the footer to change after a press. */
  timeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Presses Shift+Tab until the footer shows `target`. Stops, with nothing more pressed, when the prompt is not free,
 * the footer cannot be read or does not change, or a mode shows a second time (the target is not in this session's
 * cycle: Automatic or Bypass not available). Landing on Bypass on the way to another mode presses again at once,
 * as for any mode that is not the target, so the switch never ends there unless the screen stops answering.
 */
export async function switchMode(screen: ModeScreen, target: PermissionTarget, o: SwitchOptions = {}): Promise<ModeResult> {
  const sleep = o.sleep ?? realSleep;
  const pollMs = o.pollMs ?? 100;
  const timeoutMs = o.timeoutMs ?? 2000;
  const maxPresses = o.maxPresses ?? 6;
  const first = readModeScreen(await screen.rows());
  if (!first.prompt) return { outcome: 'not-at-prompt', mode: first.mode, presses: 0 };
  if (!first.mode) return { outcome: 'not-confirmed', mode: null, presses: 0 };
  if (first.mode === target) return { outcome: 'already', mode: first.mode, presses: 0 };
  // Leaving Don't ask is one way: it is not in the cycle, so the app could never bring it back.
  if (first.mode === 'dontAsk') return { outcome: 'unavailable', mode: first.mode, presses: 0 };
  let current: KnownMode = first.mode;
  const seen = new Set<KnownMode>([current]);
  let presses = 0;
  for (;;) {
    if (presses >= maxPresses) return { outcome: 'not-confirmed', mode: current, presses };
    await screen.shiftTab();
    presses++;
    let next: ScreenRead | null = null;
    let last: ScreenRead = { prompt: false, mode: null };
    for (let waited = 0; ; waited += pollMs) {
      last = readModeScreen(await screen.rows());
      if (last.mode && last.mode !== current) {
        next = last;
        break;
      }
      if (waited >= timeoutMs) break;
      await sleep(pollMs);
    }
    if (!next) return { outcome: 'not-confirmed', mode: last.mode ?? current, presses };
    current = next.mode!;
    if (current === target) return { outcome: 'switched', mode: current, presses };
    if (!next.prompt) return { outcome: 'not-at-prompt', mode: current, presses };
    if (seen.has(current)) return { outcome: 'unavailable', mode: current, presses };
    seen.add(current);
  }
}

export interface AttachScreenDeps {
  spawn?: Spawn;
  /** The full paths of `claude` and `script` (defaults: resolveClaude, resolveScript). */
  claude?: ClaudeResolver;
  script?: ClaudeResolver;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  /** How long to wait for the prompt (❯) to show. */
  promptTimeoutMs?: number;
  /** Pause after the prompt shows (the screen is still drawing). */
  settleMs?: number;
}

/**
 * Opens `claude attach <id>` in a pseudo-terminal (as typeCommand does) and renders its output, for one switch.
 * It writes nothing but Shift+Tab. `close` ends the attach; the session keeps running.
 */
export async function openAttachScreen(id: string, deps: AttachScreenDeps = {}): Promise<{ screen: ModeScreen; close: () => void }> {
  const platform = deps.platform ?? process.platform;
  if (platform === 'win32') throw new CommandUnsupportedError();
  const cmd = attachCommand(id, platform, deps);
  const spawn = deps.spawn ?? (nodeSpawn as Spawn);
  const cols = 120;
  const rows = 40;
  const term = new xtermHeadless.Terminal({ cols, rows, scrollback: 0, allowProposedApi: true, logLevel: 'off' });
  term.loadAddon(new unicode11.Unicode11Addon());
  term.unicode.activeVersion = '11';
  const child = spawn(cmd.file, cmd.args, {
    cwd: os.homedir(),
    env: { ...cleanEnv(deps.env ?? process.env), TERM: 'xterm-256color', COLUMNS: String(cols), LINES: String(rows) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let exited = false;
  let pending = Promise.resolve();
  let seen = '';
  const closed = new Promise<void>((resolve) => {
    child.on('error', () => {
      exited = true;
      resolve();
    });
    child.on('close', () => {
      exited = true;
      resolve();
    });
  });
  child.stdout?.on('data', (d: Buffer | string) => {
    seen = (seen + String(d)).slice(-4096);
    pending = pending.then(() => new Promise<void>((r) => term.write(typeof d === 'string' ? d : new Uint8Array(d), r)));
  });
  child.stderr?.resume();
  const close = () => {
    if (!exited) child.kill();
    term.dispose();
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the session prompt did not show')), deps.promptTimeoutMs ?? 10_000);
      const tick = setInterval(() => {
        if (seen.includes('❯')) {
          clearTimeout(timer);
          clearInterval(tick);
          resolve();
        }
      }, 50);
      void closed.then(() => {
        clearTimeout(timer);
        clearInterval(tick);
        reject(new Error('claude attach ended'));
      });
    });
    await realSleep(deps.settleMs ?? 1000);
  } catch (e) {
    close();
    throw e;
  }
  const screen: ModeScreen = {
    rows: async () => {
      if (exited) return [];
      await pending;
      const b = term.buffer.active;
      const out: string[] = [];
      for (let y = 0; y < term.rows; y++) out.push(b.getLine(b.baseY + y)?.translateToString(true) ?? '');
      return out;
    },
    shiftTab: () => {
      if (!exited) child.stdin?.write(SHIFT_TAB);
    },
  };
  return { screen, close };
}

/** The HTTP answer for a switch result: the mode read on screen on success, a code the app turns into its error. */
export function modeAnswer(r: ModeResult): { status: number; body: { ok: true; mode: KnownMode } | { error: string; code: string } } {
  if ((r.outcome === 'switched' || r.outcome === 'already') && r.mode) return { status: 200, body: { ok: true, mode: r.mode } };
  if (r.outcome === 'unavailable') return { status: 409, body: { error: 'that mode is not available in this session', code: 'mode-unavailable' } };
  if (r.outcome === 'not-at-prompt') return { status: 409, body: { error: 'the session is not at a free prompt', code: 'not-at-prompt' } };
  return { status: 502, body: { error: 'the new mode could not be confirmed', code: 'not-confirmed' } };
}

/** One line for the hub log: the session, the target and the result, never screen content. */
export const modeLogLine = (sid: string, target: PermissionTarget, r: ModeResult) =>
  `permission mode of ${sid} to ${target}: ${r.outcome} (${r.mode ?? 'unknown'}, ${r.presses} presses)`;

/**
 * After a switch that pressed something: stores the mode last read on screen in the session's meta (the field the
 * hooks write, display only), so the chip never shows a mode the session is not in, and tells the app. The next
 * hook overwrites it with what Claude Code reports.
 */
export async function storeModeResult(sid: string, r: ModeResult, fanOut: (e: { type: 'sessions' }) => void, log: (m: string) => void): Promise<void> {
  if (!r.mode || (r.presses === 0 && r.outcome !== 'already')) return;
  try {
    await setMode(sid, r.mode);
  } catch (e) {
    log(`permission mode of ${sid}: could not store it: ${(e as Error).message}`);
  }
  fanOut({ type: 'sessions' });
}
