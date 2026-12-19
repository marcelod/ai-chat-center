// Terminal mode (spec 2026-12-03-terminal-mode): the hub's copy of a `claude attach` screen. Every byte of the
// pty is played into a headless terminal; the app never gets those bytes, only frames serialized from this
// mirror after the secrets on screen were masked cell by cell. A frame is plain ANSI the app writes into its
// own xterm.js: changed rows (absolute moves, SGR, erase to end of line), the private modes the TUI asked for
// (mouse, focus, bracketed paste), then the cursor. OSC (window title) and anything else never pass.
import xtermHeadless from '@xterm/headless';
import unicode11 from '@xterm/addon-unicode11';
import { cutLinkHead, cutLinkRest, cutLinkRuns, secretShapeRanges } from '../shared/redact.js';

type HeadlessTerminal = InstanceType<typeof xtermHeadless.Terminal>;
type Cell = NonNullable<ReturnType<NonNullable<ReturnType<HeadlessTerminal['buffer']['active']['getLine']>>['getCell']>>;

export type TerminalModes = {
  mouse: 'none' | 'x10' | 'vt200' | 'drag' | 'any';
  sgrMouse: boolean;
  focus: boolean;
  bracketedPaste: boolean;
  appCursor: boolean;
  cursorVisible: boolean;
};

/**
 * The footer of Claude Code's agents view ("enter to return · space to reply · ctrl+x to remove"), seen with
 * Claude Code 2.1.336. It depends on the Claude Code version: recheck it on each update (backlog, "Conferir o
 * que depende do Claude Code").
 */
export const AGENT_VIEW_RE = /enter to return.{0,12}space to reply/i;
/** How many rows, up to the last one with text, may hold that footer (it wraps at a narrow width). */
const FOOTER_ROWS = 4;

/** Private modes (`CSI ? n h|l`) passed on to the app. 25 (cursor) is sent with the cursor of every frame. */
const TRACKED = [1, 1000, 1002, 1003, 1004, 1006, 2004] as const;
const MASK = '•';
/** A piece of a secret this long is masked wherever it shows (spec: 8+ characters). */
const MIN_PIECE = 8;
const RESET = '\x1b[0m';

const piecesCache = new WeakMap<string[], Set<string>>();
/** Every 8-character piece of the secrets, built once per list (a frame masks all its rows with the same list). */
function piecesOf(secrets: string[]): Set<string> {
  let set = piecesCache.get(secrets);
  if (!set) {
    set = new Set();
    for (const s of secrets) for (let i = 0; s && i + MIN_PIECE <= s.length; i++) set.add(s.slice(i, i + MIN_PIECE));
    piecesCache.set(secrets, set);
  }
  return set;
}

/**
 * Which characters (UTF-16 code units) of `row` to mask: only secrets (decision of 2026-12-05). Every run of 8+
 * characters that also occurs in a known secret (the whole secret or any piece of it, anywhere in the row); the
 * secrets in their known shapes (the app's 64-hex value of `#token=`/`#pair=`, the "AI Chat Center key:" line, the `key=` of
 * an app message tag); and the pieces of a secret, or of such a link value, cut between this row and the next or
 * previous one. Addresses, commands, git hashes and ids are never masked.
 */
export function maskRow(row: string, next: string | undefined, prev: string | undefined, secrets: string[]): boolean[] {
  const m = new Array<boolean>(row.length).fill(false);
  const mark = (a: number, b: number) => {
    for (let i = Math.max(0, a); i < Math.min(b, row.length); i++) m[i] = true;
  };
  const indent = row.length - row.trimStart().length;
  const pieces = piecesOf(secrets);
  // Every 8-character window that also occurs in a secret, anywhere in the row: this covers a whole secret, a
  // piece left at either edge of a wrapped row, and a piece inside a table border, before an ellipsis or a quote.
  for (let i = 0; i + MIN_PIECE <= row.length; i++) {
    const w = row.slice(i, i + MIN_PIECE);
    if (pieces.has(w)) mark(i, i + MIN_PIECE);
  }
  for (const [a, b] of secretShapeRanges(row)) mark(a, b);
  if (next !== undefined) {
    // The start of an app link value whose rest begins the next row (a whole one is a shape above).
    const head = cutLinkHead(row, next, next.length - next.trimStart().length);
    const end = row.trimEnd().length;
    if (head > 0) mark(end - head, end);
  }
  if (prev !== undefined) {
    const pt = prev.trimEnd();
    // The previous row ends with the start of a secret (8+ characters) and this one starts with its rest, even a
    // rest shorter than a window. Only looked for when the last 8 characters of that row are a piece of a secret.
    for (const s of pt.length >= MIN_PIECE && pieces.has(pt.slice(-MIN_PIECE)) ? secrets : []) {
      for (let k = (s?.length ?? 0) - 1; k >= MIN_PIECE; k--) {
        if (pt.endsWith(s.slice(0, k))) {
          if (row.startsWith(s.slice(k), indent)) mark(indent, indent + s.length - k);
          break;
        }
      }
    }
    // A link value (a token or pairing code the hub may not know) cut at the end of the previous row.
    const rest = cutLinkRest(pt, row, indent);
    if (rest > 0) mark(indent, indent + rest);
  }
  return m;
}

type RowCell = { ch: string; w: number; sgr: string };

function colour(mode: 'fg' | 'bg', c: Cell): string | null {
  const rgb = mode === 'fg' ? c.isFgRGB() : c.isBgRGB();
  const pal = mode === 'fg' ? c.isFgPalette() : c.isBgPalette();
  if (!rgb && !pal) return null;
  const v = mode === 'fg' ? c.getFgColor() : c.getBgColor();
  const base = mode === 'fg' ? 38 : 48;
  return rgb ? `${base};2;${(v >> 16) & 255};${(v >> 8) & 255};${v & 255}` : `${base};5;${v}`;
}

/** The SGR that draws a cell: always from a reset, so each run stands alone. */
function sgrOf(c: Cell): string {
  const p = ['0'];
  if (c.isBold()) p.push('1');
  if (c.isDim()) p.push('2');
  if (c.isItalic()) p.push('3');
  if (c.isUnderline()) p.push('4');
  if (c.isInverse()) p.push('7');
  if (c.isStrikethrough()) p.push('9');
  const fg = colour('fg', c);
  const bg = colour('bg', c);
  if (fg) p.push(fg);
  if (bg) p.push(bg);
  return `\x1b[${p.join(';')}m`;
}

export class TerminalMirror {
  private term: HeadlessTerminal;
  private sentRows: string[] = [];
  /**
   * The size changed since the last frame: the next one clears the screen first. Sending every row is not
   * enough: a taller view (another tab) would keep the rows below the new height.
   */
  private clearNext = false;
  private sentModes = new Map<number, boolean>();
  private sentCursor = '';
  private priv = new Map<number, boolean>();

  constructor(
    cols: number,
    rows: number,
    private secrets: () => string[],
  ) {
    this.term = new xtermHeadless.Terminal({ cols, rows, scrollback: 0, allowProposedApi: true, logLevel: 'off' });
    this.term.loadAddon(new unicode11.Unicode11Addon());
    this.term.unicode.activeVersion = '11';
    for (const final of ['h', 'l'] as const) {
      this.term.parser.registerCsiHandler({ prefix: '?', final }, (params) => {
        for (const p of params) {
          const n = Array.isArray(p) ? p[0] : p;
          if (typeof n === 'number') this.priv.set(n, final === 'h');
        }
        return false; // the terminal still applies the mode itself
      });
    }
  }

  write(data: string | Uint8Array): Promise<void> {
    return new Promise((resolve) => this.term.write(data, resolve));
  }

  resize(cols: number, rows: number): void {
    this.term.resize(cols, rows);
    this.sentRows = [];
    this.clearNext = true;
  }

  cursor(): { x: number; y: number } {
    const b = this.term.buffer.active;
    return { x: b.cursorX, y: b.cursorY };
  }

  modes(): TerminalModes {
    const m = this.term.modes;
    return {
      mouse: m.mouseTrackingMode,
      sgrMouse: this.priv.get(1006) === true,
      focus: m.sendFocusMode,
      bracketedPaste: m.bracketedPasteMode,
      appCursor: m.applicationCursorKeysMode,
      cursorVisible: this.priv.get(25) !== false,
    };
  }

  /** The visible text, unmasked: only for the hub's own checks, never sent. */
  private text(): string[] {
    const b = this.term.buffer.active;
    const out: string[] = [];
    for (let y = 0; y < this.term.rows; y++) out.push(b.getLine(b.baseY + y)?.translateToString(true) ?? '');
    return out;
  }

  /** The visible rows as text, unmasked: only for the hub's own checks (the mode switch), never sent. */
  visibleRows(): string[] {
    return this.text();
  }

  /** The text of the cursor's row, unmasked: only for the hub's own checks, never sent. */
  promptLine(): string {
    const b = this.term.buffer.active;
    return b.getLine(b.baseY + b.cursorY)?.translateToString(true) ?? '';
  }

  isAgentView(): boolean {
    // The footer is the bottom of the drawing; at a narrow width it wraps over a few rows. Only those rows count,
    // so the same words quoted in the conversation above never trigger it.
    const rows = this.text();
    let last = rows.length - 1;
    while (last >= 0 && rows[last].trim() === '') last--;
    if (last < 0) return false;
    const bottom = rows.slice(Math.max(0, last - FOOTER_ROWS + 1), last + 1).join(' ').replace(/\s+/g, ' ');
    return AGENT_VIEW_RE.test(bottom);
  }

  /** The rows as cells, with the mask applied on the lines the terminal wrapped joined back. */
  private rows(): RowCell[][] {
    const b = this.term.buffer.active;
    const rows: { cells: RowCell[]; map: number[]; text: string; wrapped: boolean }[] = [];
    let cell: Cell | undefined;
    for (let y = 0; y < this.term.rows; y++) {
      const line = b.getLine(b.baseY + y);
      const cells: RowCell[] = [];
      const map: number[] = [];
      let text = '';
      for (let x = 0; line && x < this.term.cols; x++) {
        cell = line.getCell(x, cell);
        if (!cell) break;
        const w = cell.getWidth();
        if (w === 0) continue;
        const ch = cell.getChars() || ' ';
        cells.push({ ch, w, sgr: sgrOf(cell) });
        for (let k = 0; k < ch.length; k++) map.push(cells.length - 1);
        text += ch;
      }
      rows.push({ cells, map, text, wrapped: Boolean(line?.isWrapped) && y > 0 });
    }
    // Logical lines: a row the terminal wrapped belongs to the one above.
    const groups: number[][] = [];
    rows.forEach((r, y) => (r.wrapped && groups.length > 0 ? groups[groups.length - 1].push(y) : groups.push([y])));
    const texts = groups.map((g) => g.map((y) => rows[y].text).join(''));
    const secrets = this.secrets();
    const runs = cutLinkRuns(texts);
    groups.forEach((g, i) => {
      const mask = maskRow(texts[i], texts[i + 1], texts[i - 1], secrets);
      for (const [a, b] of runs.get(i) ?? []) for (let k = a; k < b && k < mask.length; k++) mask[k] = true;
      let at = 0;
      for (const y of g) {
        const r = rows[y];
        for (let k = 0; k < r.text.length; k++) {
          if (mask[at + k]) {
            const c = r.cells[r.map[k]];
            c.ch = MASK.repeat(c.w);
          }
        }
        at += r.text.length;
      }
    });
    return rows.map((r) => r.cells);
  }

  private serialize(cells: RowCell[]): string {
    let end = cells.length;
    while (end > 0 && cells[end - 1].ch === ' ' && cells[end - 1].sgr === RESET) end--;
    let out = '';
    let cur = '';
    for (let i = 0; i < end; i++) {
      const c = cells[i];
      if (c.sgr !== cur) {
        out += c.sgr;
        cur = c.sgr;
      }
      out += c.ch;
    }
    return out;
  }

  /** The next frame: every row when `full` (a new client), else what changed since the last one; null if nothing. */
  frame(full: boolean): string | null {
    const rows = this.rows().map((r) => this.serialize(r));
    const clear = full || this.clearNext;
    this.clearNext = false;
    let out = clear ? `${RESET}\x1b[2J` : '';
    let changed = clear;
    for (const n of TRACKED) {
      const on = this.priv.get(n) === true;
      if (full ? on : on !== (this.sentModes.get(n) ?? false)) {
        out += `\x1b[?${n}${on ? 'h' : 'l'}`;
        changed = true;
      }
      this.sentModes.set(n, on);
    }
    rows.forEach((r, y) => {
      if (!full && this.sentRows[y] === r) return;
      out += `\x1b[${y + 1};1H${r}${RESET}\x1b[K`;
      changed = true;
    });
    this.sentRows = rows;
    const { x, y } = this.cursor();
    const cursor = `\x1b[${y + 1};${x + 1}H\x1b[?25${this.priv.get(25) === false ? 'l' : 'h'}`;
    if (!changed && cursor === this.sentCursor) return null;
    this.sentCursor = cursor;
    return out + cursor;
  }

  /**
   * The first frame after a reopen, for views that drew the older attach: every tracked mode off (this new mirror
   * never saw the old attach turn mouse or focus on, so frame() would not turn them off), then a full repaint.
   */
  resetFrame(): string {
    return TRACKED.map((n) => `\x1b[?${n}l`).join('') + (this.frame(true) ?? '');
  }

  dispose(): void {
    this.term.dispose();
  }
}
