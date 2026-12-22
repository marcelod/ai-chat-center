// Asking a side question (Claude Code's `/btw`) in a background session from chat mode, also while Claude works.
// The hub types it through `claude attach`, reading the screen before every key; the answer comes from the
// SubagentStop hook (src/hooks/sideAnswer.ts), or from the row the side chat writes in the transcript, and never
// from the screen, which only confirms it. Then the panel is closed with keys that leave the turn alone: `ctrl+x x`
// for the side chat, Space for the overlay. Esc is never sent.
import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import xtermHeadless from '@xterm/headless';
import unicode11 from '@xterm/addon-unicode11';
import { attachCommand, cleanEnv, CommandUnsupportedError, type Spawn } from './bgSessions.js';
import type { AttachScreenDeps } from './modeSwitch.js';
import type { SideFailure } from '../shared/sideQuestions.js';
import { isShownAnswer, panelAnswer, readSideScreen, showsQuestion, squash, type ScreenRows, type SidePanelRead, type SideScreen } from './sideScreen.js';

export interface SideTerm {
  read(): Promise<ScreenRows>;
  write(keys: string): void;
  close(): void;
}

const CLOSE_CHAT = '\x18x';
const CLOSE_OVERLAY = ' ';
const ENTER = '\r';
const CLEAR_LINE = '\x15';
/** Claude Code turns a longer paste into a "[Pasted text]" mark. */
const PASTE = 400;

/** Opens `claude attach <id>` in a pseudo-terminal wide enough for the side chat, and renders it. */
export async function openSideTerm(id: string, deps: AttachScreenDeps = {}): Promise<SideTerm> {
  const platform = deps.platform ?? process.platform;
  if (platform === 'win32') throw new CommandUnsupportedError();
  const cmd = attachCommand(id, platform, deps);
  const cols = 160;
  const rows = 50;
  const term = new xtermHeadless.Terminal({ cols, rows, scrollback: 0, allowProposedApi: true, logLevel: 'off' });
  term.loadAddon(new unicode11.Unicode11Addon());
  term.unicode.activeVersion = '11';
  const child = (deps.spawn ?? (nodeSpawn as Spawn))(cmd.file, cmd.args, {
    cwd: os.homedir(),
    env: { ...cleanEnv(deps.env ?? process.env), TERM: 'xterm-256color', COLUMNS: String(cols), LINES: String(rows) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let exited = false;
  let closed = false;
  let pending = Promise.resolve();
  const end = () => {
    exited = true;
  };
  child.on('error', end);
  child.on('close', end);
  child.stdin?.on('error', () => {});
  child.stderr?.resume();
  child.stdout?.on('data', (d: Buffer | string) => {
    if (!closed) pending = pending.then(() => new Promise<void>((r) => (closed ? r() : term.write(typeof d === 'string' ? d : new Uint8Array(d), r))));
  });
  return {
    async read() {
      await pending;
      if (exited || closed) throw new Error('claude attach ended');
      const b = term.buffer.active;
      const out: ScreenRows = { rows: [], solid: [] };
      for (let y = 0; y < rows; y++) {
        const line = b.getLine(b.baseY + y);
        let all = '';
        let solid = '';
        for (let x = 0; x < cols; x++) {
          const c = line?.getCell(x);
          if (!c || c.getWidth() === 0) continue;
          // A wide character takes its two columns, so the columns line up between rows.
          const ch = (c.getChars() || ' ').padEnd(c.getWidth());
          all += ch;
          solid += c.isDim() ? ' '.repeat(ch.length) : ch;
        }
        out.rows.push(all.trimEnd());
        out.solid.push(solid.trimEnd());
      }
      return out;
    },
    write(keys) {
      if (!exited && !closed) child.stdin?.write(keys);
    },
    close() {
      if (closed) return;
      closed = true;
      if (!exited) child.kill();
      term.dispose();
    },
  };
}

/** Why nothing was asked; the question stays in the app's field. */
export type SideRefusal = 'waiting' | 'not-at-prompt' | 'input-not-empty' | 'panel-open' | 'not-typed';

export interface SideTimings {
  pollMs?: number;
  /** For the prompt to show after attaching. */
  openMs?: number;
  /** For each key to show its effect. */
  keyMs?: number;
  /** For the hook's text once the panel is done. */
  graceMs?: number;
  /** For the answer, from Enter. */
  limitMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaults = { pollMs: 150, openMs: 10_000, keyMs: 3000, graceMs: 8000, limitMs: 120_000, sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) };

/** Reads until `ok`, or for `ms`; the last screen read either way. */
async function until(term: SideTerm, ok: (s: SideScreen) => boolean, ms: number, t: Required<SideTimings>): Promise<SideScreen> {
  for (let waited = 0; ; waited += t.pollMs) {
    const s = readSideScreen(await term.read());
    if (ok(s) || waited >= ms) return s;
    await t.sleep(t.pollMs);
  }
}

const closeKeys = (p: SidePanelRead) => (p.kind === 'chat' ? CLOSE_CHAT : CLOSE_OVERLAY);

/**
 * Hides a side chat that lost the keys (a permission that opened took them) with `/btw` alone, as the panel says. Only
 * at a free and empty prompt; behind an open permission it stays, out of the way, until the next side question.
 */
async function hideChat(term: SideTerm, t: Required<SideTimings>): Promise<void> {
  const idle = (x: SideScreen) => x.at === 'prompt' && x.panel?.kind === 'chat' && !x.panel.focused && !x.panel.typed && !x.panel.answering;
  const s = readSideScreen(await term.read());
  if (!idle(s) || s.text) return;
  const line = '/btw ';
  for (const p of pastes(line)) term.write(p);
  const typed = await until(term, (x) => x.at === 'dialog' || squash(x.text) === '/btw', t.keyMs, t);
  if (!idle(typed) || squash(typed.text) !== '/btw') return untype(term, line, t);
  term.write(ENTER);
  await until(term, (x) => !x.panel, t.keyMs, t);
}

/** Closes the panel that has the keys, unless someone is typing in it. Tries again once: a key may be lost while the screen redraws. */
export async function closePanel(term: SideTerm, o: SideTimings = {}): Promise<boolean> {
  const t = { ...defaults, ...o };
  for (let i = 0; i < 2; i++) {
    const s = readSideScreen(await term.read());
    if (!s.panel?.focused) return true;
    if (s.panel.typed) return false;
    term.write(closeKeys(s.panel));
    if (!(await until(term, (x) => !x.panel?.focused, t.keyMs, t)).panel?.focused) return true;
  }
  return false;
}

/** Takes what the hub typed out of the prompt, a line at a time, and stops at any text that is not its own. */
async function untype(term: SideTerm, line: string, t: Required<SideTimings>): Promise<void> {
  for (let i = 0; i < 30; i++) {
    const s = readSideScreen(await term.read());
    if (!s.text || !squash(line).startsWith(squash(s.text))) return;
    term.write(CLEAR_LINE);
    await t.sleep(t.pollMs);
  }
}

function pastes(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (cur.length + ch.length > PASTE) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  return [...out, cur].map((c) => `\x1b[200~${c}\x1b[201~`);
}

/**
 * Types `/btw <question>` and Enter, only at a free and empty prompt, and only once the box shows exactly that line.
 * `question` is already one plain line. `ours`: whether a panel left open shows one of the app's own questions.
 */
export async function askSide(term: SideTerm, question: string, ours: (panel: SidePanelRead) => Promise<boolean>, o: SideTimings = {}): Promise<SideRefusal | null> {
  const t = { ...defaults, ...o };
  let s = await until(term, (x) => x.at !== 'other' || !!x.panel?.focused, t.openMs, t);
  if (s.at !== 'dialog' && !s.panel?.focused) {
    // The screen is still being drawn right after attaching: the unsent text may come a moment later.
    await t.sleep(t.pollMs * 4);
    s = readSideScreen(await term.read());
  }
  if (s.at === 'dialog') return 'waiting';
  if (s.panel?.focused) {
    if (s.panel.answering || s.panel.typed || !(await ours(s.panel)) || !(await closePanel(term, t))) return 'panel-open';
    s = await until(term, (x) => x.at === 'prompt', t.keyMs, t);
  }
  if (s.at === 'dialog') return 'waiting';
  if (s.at !== 'prompt') return 'not-at-prompt';
  if (s.text) return 'input-not-empty';
  // The space at the end closes the menu that a last word like @name opens, and keeps a last \ from joining lines.
  const line = `/btw ${question} `;
  for (const p of pastes(line)) term.write(p);
  const want = squash(line);
  s = await until(term, (x) => x.at === 'dialog' || (x.at === 'prompt' && squash(x.text) === want), t.keyMs, t);
  if (s.at !== 'prompt' || s.panel?.focused || squash(s.text) !== want) {
    await untype(term, line, t);
    return s.at === 'dialog' ? 'waiting' : 'not-typed';
  }
  term.write(ENTER);
  return null;
}

export type SideResult = { answer: string } | { failed: SideFailure };

/** Waits for the answer after Enter, then closes the panel. `texts`: the hook's; `kept`: the transcript's answer. */
export async function awaitSide(
  term: SideTerm,
  question: string,
  src: { texts: () => Promise<string[]>; kept: () => Promise<string | null>; aborted?: () => boolean },
  o: SideTimings = {},
): Promise<SideResult> {
  const t = { ...defaults, ...o };
  let seen = false;
  let doneFor = 0;
  let result: SideResult = { failed: 'timeout' };
  for (let waited = 0; waited < t.limitMs; waited += t.pollMs) {
    if (src.aborted?.()) {
      result = { failed: 'interrupted' };
      break;
    }
    const { panel } = readSideScreen(await term.read());
    // A permission may have taken the keys from it already.
    if (panel && (panel.focused || showsQuestion(panel, question))) seen = true;
    if (!seen && waited >= t.keyMs * 2) {
      result = { failed: 'no-panel' };
      break;
    }
    if (seen && !panel?.answering) {
      const shown = panel ? panelAnswer(panel, question) : null;
      const hit = shown === null ? undefined : (await src.texts()).find((x) => isShownAnswer(shown, x, panel?.cut));
      const answer = hit ?? (await src.kept());
      if (answer) {
        result = { answer };
        break;
      }
      // Done with nothing handed over (a session that still runs the hooks of an older version, or an error in
      // the panel), or closed by someone at the terminal.
      if ((doneFor += t.pollMs) > t.graceMs) {
        result = { failed: panel ? 'not-received' : 'no-answer' };
        break;
      }
    } else doneFor = 0;
    await t.sleep(t.pollMs);
  }
  // Cut short right after Enter, the panel may still be about to open: it would keep the session's keys.
  if (!seen) await until(term, (x) => !!x.panel?.focused, t.keyMs, t);
  if (await closePanel(term, t)) await hideChat(term, t);
  return result;
}

/** How much of the transcript's end is looked at for the side chat's row. */
const TAIL = 1024 * 1024;

/** The answer to `question` in the row the side chat writes in the transcript, if written after `since` (epoch ms). */
export async function keptAnswer(transcript: string, question: string, since: number): Promise<string | null> {
  let h: fs.FileHandle | undefined;
  try {
    h = await fs.open(transcript, 'r');
    const { size } = await h.stat();
    const len = Math.min(size, TAIL);
    const buf = Buffer.alloc(len);
    await h.read(buf, 0, len, size - len);
    for (const line of buf.toString('utf8').split('\n').reverse()) {
      if (!line.includes('"state:kept"')) continue;
      let row: { timestamp?: string; pluginRow?: { plugin?: unknown; data?: { value?: unknown } } };
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      if (row.pluginRow?.plugin !== 'cc-plugin-btw' || !(Date.parse(row.timestamp ?? '') >= since)) continue;
      const value = row.pluginRow.data?.value;
      const last = Array.isArray(value) ? (value[value.length - 1] as { question?: unknown; answer?: unknown } | undefined) : undefined;
      if (typeof last?.question === 'string' && squash(last.question) === squash(question) && typeof last.answer === 'string' && last.answer.trim()) return last.answer;
    }
    return null;
  } catch {
    return null;
  } finally {
    await h?.close();
  }
}
