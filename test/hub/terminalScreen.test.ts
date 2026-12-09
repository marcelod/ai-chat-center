import { describe, it, expect } from 'vitest';
import { TerminalMirror, maskRow } from '../../src/hub/terminalScreen.js';

// The text a client would see after writing the frame: escapes out, rows by their position.
const plain = (f: string) => f.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const mirror = (cols: number, rows: number, secrets: string[] = []) => new TerminalMirror(cols, rows, () => secrets);
const S = 'aaaa' + '0123456789abcdef'.repeat(4);
const slices = (s: string, n = 8) => Array.from({ length: s.length - n + 1 }, (_, i) => s.slice(i, i + n));

describe('TerminalMirror frames', () => {
  it('promptLine is the text of the cursor row, not an older line with the same command', async () => {
    const m = mirror(40, 6);
    await m.write('\u276f /exit\r\n\r\n\u276f /ex');
    expect(m.promptLine()).toBe('\u276f /ex');
    m.dispose();
  });

  it('frame(true) repaints every row', async () => {
    const m = mirror(20, 3);
    await m.write('hello\r\nworld');
    const f = m.frame(true)!;
    expect(f.startsWith('\x1b[0m\x1b[2J')).toBe(true);
    expect(f).toMatch(/\x1b\[1;1H[^\n]*hello/);
    expect(f).toMatch(/\x1b\[2;1H[^\n]*world/);
    expect(f.endsWith('\x1b[2;6H\x1b[?25h')).toBe(true);
  });

  it('frame(false) sends only changed rows and null when nothing changed', async () => {
    const m = mirror(20, 3);
    await m.write('hello\r\nworld');
    m.frame(false);
    expect(m.frame(false)).toBeNull();
    await m.write('\x1b[1;1HHELLO');
    const f = m.frame(false)!;
    expect(f).toContain('HELLO');
    expect(f).not.toContain('world');
  });

  it('after a resize, the next frame clears the screen first (a taller tab keeps no old rows), then only changes', async () => {
    const m = mirror(20, 6);
    await m.write('a\r\nb\r\nc\r\nd\r\ne');
    m.frame(false);
    m.resize(20, 3);
    const f = m.frame(false)!;
    expect(f.startsWith('\x1b[0m\x1b[2J')).toBe(true);
    expect(m.frame(false)).toBeNull();
    await m.write('\x1b[1;1HX');
    expect(m.frame(false)!.includes('\x1b[2J')).toBe(false);
    m.dispose();
  });

  it('keeps colours', async () => {
    const m = mirror(20, 2);
    await m.write('\x1b[1;38;2;255;0;0mR\x1b[0m\x1b[38;5;200mP\x1b[0m');
    const f = m.frame(true)!;
    expect(f).toContain('\x1b[0;1;38;2;255;0;0mR');
    expect(f).toContain('\x1b[0;38;5;200mP');
  });

  it('never forwards OSC', async () => {
    const m = mirror(20, 2);
    await m.write('\x1b]0;title\x07x');
    const f = m.frame(true)!;
    expect(f).toContain('x');
    expect(f).not.toContain(']0;');
    expect(f).not.toContain('title');
  });

  it('emoji width: Unicode 11 is active', async () => {
    const m = mirror(20, 2);
    await m.write('😀x\x1b[6n');
    await m.write('');
    expect(m.cursor()).toEqual({ x: 3, y: 0 });
  });
});

describe('TerminalMirror masking', () => {
  it('masks an exact secret', async () => {
    const m = mirror(120, 3, [S]);
    await m.write(`key: ${S} end`);
    const f = plain(m.frame(true)!);
    expect(f).toContain('•'.repeat(S.length));
    for (const s of slices(S)) expect(f).not.toContain(s);
    expect(f).toContain('end');
  });

  it('masks a secret wrapped across rows', async () => {
    const m = mirror(40, 4, [S]);
    await m.write(`key: ${S}`);
    const f = plain(m.frame(true)!);
    for (const s of slices(S)) expect(f).not.toContain(s);
  });

  it('masks a secret the TUI split over two rows with an indent', async () => {
    const m = mirror(40, 4, [S]);
    await m.write(`key: ${S.slice(0, 30)}\r\n  ${S.slice(30)} ok`);
    const f = plain(m.frame(true)!);
    for (const s of slices(S)) expect(f).not.toContain(s);
    expect(f).toContain('ok');
  });

  it('masks only the token and pair values of a link, and keeps the address, a git hash and a uuid', async () => {
    const m = mirror(120, 5, [S]);
    const hash = 'b60599d1f2e3a4b5c6d7e8f9a0b1c2d3e4f5a6b7'; // shares no 8-char piece with S
    const uuid = 'eded50bc-d802-4024-ac92-bb8fe087d400';
    const old = '7'.repeat(64); // a token of an older hub run, not known any more
    await m.write(`open http://127.0.0.1:47123/#token=${old} now\r\nsee #pair=${'9'.repeat(64)}\r\ncommit ${hash}\r\nid ${uuid}`);
    const f = plain(m.frame(true)!);
    expect(f).toContain(`open http://127.0.0.1:47123/#token=${'•'.repeat(64)} now`);
    expect(f).toContain(`see #pair=${'•'.repeat(64)}`);
    expect(f).toContain(hash);
    expect(f).toContain(uuid);
  });

  it("shows another app's token in a link whole", async () => {
    const m = mirror(120, 3, [S]);
    const cmd = "curl 'http://localhost:3000/api?token=abc123' && open http://x.test/#pair=zz";
    await m.write(`${cmd}\r\nnext`);
    const f = plain(m.frame(true)!);
    expect(f).toContain(cmd);
    expect(f).not.toContain('•');
  });

  it('masks both pieces of an unknown app token the TUI cut over two rows', async () => {
    const m = mirror(120, 4, [S]);
    const old = '7'.repeat(64);
    await m.write(`open http://127.0.0.1:7777/#token=${old.slice(0, 40)}\r\n${old.slice(40)} rest`);
    const f = plain(m.frame(true)!);
    expect(f).not.toContain('7777777');
    expect(f).toContain(`open http://127.0.0.1:7777/#token=${'•'.repeat(40)}`);
    expect(f).toContain(`${'•'.repeat(24)} rest`);
  });

  it('masks a link token cut over three rows, with a head or a tail shorter than 8 characters (phone width)', async () => {
    // Claude Code wraps the hook line itself, with an indent: seen live at 390 px, "#token=b22944a" stayed.
    const T = 'b2' + '0123456789abcdef'.repeat(4).slice(2);
    const cuts: [number, number][] = [[7, 50], [3, 60], [20, 59], [1, 63], [8, 57]];
    for (const known of [true, false]) {
      for (const [a, b] of cuts) {
        const m = mirror(80, 6, known ? [T] : []);
        await m.write(`   ready: http://127.0.0.1:7791/#token=${T.slice(0, a)}\r\n   ${T.slice(a, b)}\r\n   ${T.slice(b)}\r\n> next`);
        const f = plain(m.frame(true)!).replace(/\s+/g, '');
        expect(f, `known ${known}, cut ${a}/${b}`).toContain(`#token=${'•'.repeat(64)}>next`);
        m.dispose();
      }
    }
  });

  it('a short hex word at the end of a row before an unrelated hex row is not masked', async () => {
    const m = mirror(80, 4, [S]);
    await m.write(`commit abc\r\n   deadbeef0123\r\n`);
    expect(plain(m.frame(true)!)).not.toContain('•');
    m.dispose();
  });

  it('shows a command with a local address whole', async () => {
    const m = mirror(120, 3, [S]);
    const cmd = "! curl -s http://localhost:4000/graphql -H 'Content-Type: application/json'";
    await m.write(`${cmd}\r\nnext`);
    const f = plain(m.frame(true)!);
    expect(f).toContain(cmd);
    expect(f).not.toContain('•');
  });

  it('masks the hub link token, keeping the address, also when the terminal wraps it', async () => {
    for (const cols of [120, 40]) {
      const m = mirror(cols, 6, [S]);
      await m.write(`Open the app: http://127.0.0.1:7777/#token=${S} ok`);
      const f = plain(m.frame(true)!);
      for (const s of slices(S)) expect(f, `cols ${cols}`).not.toContain(s);
      expect(f.replace(/\s+/g, ''), `cols ${cols}`).toContain(`Opentheapp:http://127.0.0.1:7777/#token=${'•'.repeat(S.length)}ok`);
      m.dispose();
    }
  });

  it('masks again after a redraw of the same row', async () => {
    const m = mirror(120, 3, [S]);
    await m.write(`x ${S}`);
    m.frame(true);
    await m.write(`\x1b[1;1Hy ${S}`);
    const f = plain(m.frame(false)!);
    expect(f).toContain('y ');
    for (const s of slices(S)) expect(f).not.toContain(s);
  });
});

describe('maskRow', () => {
  it('masks the end of a row that starts a secret, and the start of the next that ends it', () => {
    const row1 = `abc ${S.slice(0, 12)}`;
    const row2 = `${S.slice(12)} tail`;
    const m1 = maskRow(row1, row2, undefined, [S]);
    expect(m1.slice(0, 4)).toEqual([false, false, false, false]);
    expect(m1.slice(4).every(Boolean)).toBe(true);
    const m2 = maskRow(row2, undefined, row1, [S]);
    expect(m2.slice(0, S.length - 12).every(Boolean)).toBe(true);
    expect(m2.slice(-4).some(Boolean)).toBe(false);
  });
  it('masks a piece of a secret in the middle of a row (table border, ellipsis, quote)', () => {
    for (const row of [`│ Bearer ${S.slice(0, 40)} │`, `● Bash(curl -H "X: ${S.slice(0, 20)}…)`, `say "${S.slice(30, 50)}" now`]) {
      const m = maskRow(row, undefined, undefined, [S]);
      const shown = [...row].map((c, i) => (m[i] ? '•' : c)).join('');
      for (const piece of slices(S)) expect(shown).not.toContain(piece);
      expect(shown.slice(0, 2)).toBe(row.slice(0, 2));
    }
  });
  it('masks a tail shorter than 8 characters when the previous row ends with the rest of a secret', () => {
    const row1 = `key ${S.slice(0, S.length - 5)}`;
    const row2 = `  ${S.slice(-5)} after`;
    const m2 = maskRow(row2, undefined, row1, [S]);
    expect(m2.slice(0, 2).some(Boolean)).toBe(false);
    expect(m2.slice(2, 7).every(Boolean)).toBe(true);
    expect(m2.slice(7).some(Boolean)).toBe(false);
  });
  it('masks the rest of an unknown pair code cut at the end of the previous row, and nothing after a whole one', () => {
    const code = '9'.repeat(64);
    const cut = maskRow(`${code.slice(50)} rest`, undefined, `open http://127.0.0.1:7777/#pair=${code.slice(0, 50)}`, []);
    expect(cut.slice(0, 14).every(Boolean)).toBe(true);
    expect(cut.slice(14).some(Boolean)).toBe(false);
    const whole = maskRow('deadbeef rest', undefined, `open http://127.0.0.1:7777/#pair=${code}`, []);
    expect(whole.some(Boolean)).toBe(false);
    const address = maskRow('graphql rest', undefined, 'curl -s http://localhost:4000/', []);
    expect(address.some(Boolean)).toBe(false);
    const shorter = maskRow('echo done', undefined, `GET http://localhost:4000/?token=${'ab12'.repeat(8)}`, []);
    expect(shorter.some(Boolean)).toBe(false);
  });
  it('masks the key in its known shapes when its value is not known', () => {
    const key = 'fedcba9876543210'.repeat(2);
    for (const row of [`AI Chat Center key: ${key}`, `[AI Chat Center message id=m1 key=${key}]`]) {
      const m = maskRow(row, undefined, undefined, []);
      const shown = [...row].map((c, i) => (m[i] ? '•' : c)).join('');
      expect(shown).not.toContain(key.slice(0, 8));
      expect(shown).toContain('•'.repeat(key.length));
    }
  });
  it('a short secret is not masked by pieces', () => {
    expect(maskRow('abcdefg', undefined, undefined, ['abcdefgh']).some(Boolean)).toBe(false);
  });
});

describe('TerminalMirror modes and agent view', () => {
  it('tracks modes and sends each change once', async () => {
    const m = mirror(20, 2);
    m.frame(true);
    await m.write('\x1b[?1002h\x1b[?1006h\x1b[?2004h\x1b[?1004h\x1b[?25lz');
    expect(m.modes()).toMatchObject({ mouse: 'drag', sgrMouse: true, bracketedPaste: true, focus: true, cursorVisible: false });
    const f = m.frame(false)!;
    expect(f).toContain('\x1b[?1002h');
    expect(f).toContain('\x1b[?1006h');
    expect(f).toContain('\x1b[?2004h');
    expect(f).toContain('\x1b[?1004h');
    expect(f).toContain('\x1b[?25l');
    await m.write('\x1b[1;1Hq');
    const g = m.frame(false)!;
    expect(g).not.toContain('\x1b[?1002h');
    expect(g).not.toContain('\x1b[?2004h');
  });

  it('a full frame restores the modes for a new client', async () => {
    const m = mirror(20, 2);
    await m.write('\x1b[?1000h\x1b[?1006h');
    m.frame(false);
    expect(m.frame(true)).toContain('\x1b[?1000h');
  });

  it('resetFrame (after a reopen): turns off every mode an older attach may have left, clears, then repaints', async () => {
    const m = mirror(20, 2);
    await m.write('\x1b[?1006hhello');
    const f = m.resetFrame();
    for (const n of [1, 1000, 1002, 1003, 1004, 1006, 2004]) expect(f).toContain(`\x1b[?${n}l`);
    // The modes this attach asked for come after the reset, so they stay on.
    expect(f.lastIndexOf('\x1b[?1006h')).toBeGreaterThan(f.indexOf('\x1b[?1006l'));
    expect(f.indexOf('\x1b[2J')).toBeGreaterThan(f.indexOf('\x1b[?1004l'));
    expect(plain(f)).toContain('hello');
    expect(m.frame(false)).toBeNull();
  });

  it('isAgentView', async () => {
    const m = mirror(80, 3);
    expect(m.isAgentView()).toBe(false);
    await m.write('enter to return · space to reply · ctrl+x to remove');
    expect(m.isAgentView()).toBe(true);
  });

  it('isAgentView at a narrow width, with the footer wrapped over rows', async () => {
    const m = mirror(24, 8);
    await m.write('session list\r\n\r\nenter to return · space to reply · ctrl+x to remove');
    expect(m.isAgentView()).toBe(true);
  });

  it('isAgentView: the words in the conversation, above the prompt, do not count', async () => {
    const m = mirror(80, 8);
    await m.write('the footer says enter to return · space to reply\r\n\r\n\r\n\r\n\r\n> \r\n? for shortcuts');
    expect(m.isAgentView()).toBe(false);
  });

  it('resize keeps the mirror usable and repaints at the new size', async () => {
    const m = mirror(20, 2);
    await m.write('abc');
    m.resize(30, 4);
    const f = m.frame(true)!;
    expect(f).toContain('abc');
    expect(f).toContain('\x1b[4;1H');
  });
});
