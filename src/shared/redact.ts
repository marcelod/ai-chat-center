// Text that leaves the app (the session screen, terminal mode, an exported conversation) must not carry a
// secret that opens the app or forges a message: the token (and a pairing code), the per-connection key, the
// install secret. Only those are hidden; addresses, hashes, ids and commands show as they are (decision of
// 2026-12-05). These are the pure filters shared by the hub (sessionScreen.ts, terminalScreen.ts) and the UI
// (conversation export).

/* eslint-disable no-control-regex */
const ANSI = [
  // OSC, DCS, PM, APC end at the next ESC: a lazy match across ESCs rescanned the rest of the text from every
  // opener without a terminator (quadratic). An opener left alone is removed by the two-byte rule below.
  /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, // OSC (window title, hyperlinks)
  /\x1b[P^_][^\x1b]*\x1b\\/g, // DCS, PM, APC
  /\x1b\[[0-?]*[ -/]*[@-~]/g, // CSI (colours, cursor)
  /\x1b[()*+][0-9A-Za-z]/g, // character sets
  /\x1b[@-Z\\-_=>78]/g, // other two-byte escapes
];
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g;
/* eslint-enable no-control-regex */
/**
 * The places where a secret shows in a known shape, for when its value is not known (decision of 2026-12-05:
 * only the secrets are hidden, never an address, a hash or a command). Group 1 is kept, group 2 is the secret:
 * the app's token or pairing code in a link (`#token=…`, `#pair=…`, `?token=…`, only in the app's format, 64 hex
 * characters: another app's token shows as is), the "AI Chat Center key: …" line the hook adds to Claude's
 * context, and the `key=` of an app message tag. Masking twice gives the same text (the log writer masks lines the
 * hub has already masked).
 */
export const SECRET_SHAPES: readonly RegExp[] = [
  /([#?&](?:token|pair|phone-pair)=)([0-9a-fA-F]{64})(?![0-9A-Za-z_-])/g,
  /(AI Chat Center key: *)(\S+)/g,
  // A paired phone's credential (spec 2026-12-13-phone-access), as its cookie carries it.
  /(__Host-acc_device=)([0-9a-f]{32}\.[\w-]{43})/g,
  /(\[AI Chat Center message id=[^\]\s]+ key=)(?!\[redacted\])([^\]\s]+)/g,
];
/** The token and the pairing codes are 64 hex characters. */
const LINK_VALUE_LEN = 64;
/** A link value cut at the end of a line (shorter than a whole one): its rest, to 64 in all, starts the next line. */
const CUT_LINK_VALUE = /[#?&](?:token|pair)=([0-9a-fA-F]{1,63})$/i;
const HEX_HEAD = /^[0-9a-fA-F]+/;

/**
 * How many characters at the start of `line` (after `indent`) finish a link value that `prev` leaves cut at its
 * end: 0 when `prev` does not end inside one, when the value there is already whole, or when the two pieces do
 * not make exactly 64 hex characters (another app's shorter `?token=`, a next line that starts with "echo").
 */
export function cutLinkRest(prev: string, line: string, indent = 0): number {
  const cut = CUT_LINK_VALUE.exec(prev.trimEnd());
  if (!cut) return 0;
  const head = HEX_HEAD.exec(line.slice(indent));
  return head && cut[1].length + head[0].length === LINK_VALUE_LEN ? head[0].length : 0;
}

/** How many characters at the end of `line` (spaces aside) start a link value that `next` finishes (see cutLinkRest). */
export function cutLinkHead(line: string, next: string, nextIndent = 0): number {
  return cutLinkRest(line, next, nextIndent) > 0 ? (CUT_LINK_VALUE.exec(line.trimEnd())?.[1].length ?? 0) : 0;
}

/**
 * Link values (token or pairing code) cut over three or more lines, as a narrow terminal shows them when the
 * program wraps the line itself, with an indent (seen at phone width: a 7-character head stayed in clear).
 * Each middle line must be nothing but hex; the pieces must make exactly 64 hex characters. Gives, per line
 * index, the [start, end) ranges to hide. Values cut over two lines are cutLinkRest/cutLinkHead's job.
 */
export function cutLinkRuns(lines: string[]): Map<number, [number, number][]> {
  const out = new Map<number, [number, number][]>();
  for (let i = 0; i < lines.length; i++) {
    const end = lines[i].trimEnd();
    const cut = CUT_LINK_VALUE.exec(end);
    if (!cut) continue;
    const found: [number, [number, number]][] = [[i, [end.length - cut[1].length, end.length]]];
    let total = cut[1].length;
    for (let j = i + 1; j < lines.length && total < LINK_VALUE_LEN; j++) {
      const indent = lines[j].length - lines[j].trimStart().length;
      const head = HEX_HEAD.exec(lines[j].slice(indent));
      if (!head) break;
      total += head[0].length;
      found.push([j, [indent, indent + head[0].length]]);
      if (indent + head[0].length < lines[j].trimEnd().length) break; // the line goes on: the value ends here
    }
    if (total !== LINK_VALUE_LEN || found.length < 3) continue;
    for (const [k, r] of found) out.set(k, [...(out.get(k) ?? []), r]);
  }
  return out;
}

/** The secret parts of `text` found by their shape (SECRET_SHAPES), as [start, end) ranges. */
export function secretShapeRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const re of SECRET_SHAPES) {
    for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
      const start = m.index + m[1].length;
      out.push([start, start + m[2].length]);
    }
  }
  return out;
}

/** Terminal escape codes and control characters out; `\r\n` and lone `\r` become `\n`. Tabs stay. */
export function stripTerminalCodes(raw: string): string {
  let s = raw;
  for (const re of ANSI) s = s.replace(re, '');
  return s.replace(/\r\n?/g, '\n').replace(CONTROL, '');
}

/**
 * What stands for a link value (token or pairing code): no brackets, so a Markdown view still shows the link
 * whole (`#token=[redacted]` would be cut at the `[` by the autolink of the print view).
 */
export const LINK_VALUE_MASK = '••••';

/**
 * The secrets in their known shapes masked (SECRET_SHAPES, and the rest of a link value cut at the end of a
 * line): a link value becomes LINK_VALUE_MASK, a key `[redacted]`. Everything else stays as is.
 */
export function redactSecretShapes(text: string): string {
  let s = text;
  if (/[#?&](?:token|pair)=/i.test(s)) {
    // Both pieces of a value cut at the end of a line, found on the lines as they are, then masked.
    const lines = s.split('\n');
    const cuts: { i: number; head: number; rest: number; indent: number }[] = [];
    for (let i = 1; i < lines.length; i++) {
      const indent = lines[i].length - lines[i].trimStart().length;
      const rest = cutLinkRest(lines[i - 1], lines[i], indent);
      if (rest > 0) cuts.push({ i, head: cutLinkHead(lines[i - 1], lines[i], indent), rest, indent });
    }
    for (const { i, head, rest, indent } of cuts) {
      lines[i] = lines[i].slice(0, indent) + LINK_VALUE_MASK + lines[i].slice(indent + rest);
      const prev = lines[i - 1].trimEnd();
      lines[i - 1] = prev.slice(0, prev.length - head) + LINK_VALUE_MASK;
    }
    // Values cut over three or more lines (a narrow terminal): each piece masked, right to left on a line.
    for (const [i, ranges] of cutLinkRuns(lines)) {
      for (const [a, b] of [...ranges].sort((x, y) => y[0] - x[0])) lines[i] = lines[i].slice(0, a) + LINK_VALUE_MASK + lines[i].slice(b);
    }
    s = lines.join('\n');
  }
  const [link, ...keys] = SECRET_SHAPES;
  s = s.replace(link, `$1${LINK_VALUE_MASK}`);
  for (const re of keys) s = s.replace(re, '$1[redacted]');
  return s;
}

/**
 * The secrets in their known shapes masked (redactSecretShapes), then the given secrets (8 characters or more)
 * replaced by value with `[redacted]`. Everything else stays as is.
 */
export function redactAppSecrets(text: string, secrets: string[] = []): string {
  let s = redactSecretShapes(text);
  for (const secret of secrets) if (secret && secret.length >= 8) s = s.split(secret).join('[redacted]');
  return s;
}

/** A whole app message block (see core/protocol.ts), or a stray opening or closing tag. */
const APP_BLOCK =
  /\[AI Chat Center message id=[^\]\s]+(?: key=[^\]\s]+)?\]\n([\s\S]*?)\n\[\/AI Chat Center message\]|\[AI Chat Center message(?: [^\]\n]*)?\]|\[\/AI Chat Center message\]/g;
const unescapeBody = (t: string) => t.replace(/\[(\\*)\\\/AI Chat Center message\]/g, '[$1/AI Chat Center message]');

/** App message blocks reduced to what the user wrote: no id, no key, no tags. */
export function stripAppBlocks(text: string): string {
  if (!text.includes('AI Chat Center message')) return text;
  return text.replace(APP_BLOCK, (_m, body: string | undefined) => (body === undefined ? '' : unescapeBody(body))).trim();
}
