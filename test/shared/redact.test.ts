import { describe, expect, it } from 'vitest';
import { redactAppSecrets, stripAppBlocks, stripTerminalCodes } from '../../src/shared/redact.js';

describe('stripTerminalCodes', () => {
  it('removes colours, OSC titles, carriage returns and control characters, keeps tabs and newlines', () => {
    expect(stripTerminalCodes('\x1b[31mred\x1b[0m\x1b]0;title\x07 a\r\nb\tc\x07')).toBe('red a\nb\tc');
  });
  it('stays linear on many OSC or DCS openers without a terminator', () => {
    for (const s of ['\x1b]a'.repeat(50_000), '\x1bPa'.repeat(50_000)]) {
      const t = performance.now();
      expect(stripTerminalCodes(s)).toBe('a'.repeat(50_000));
      expect(performance.now() - t).toBeLessThan(300);
    }
    expect(stripTerminalCodes('\x1b]8;;http://x\x1b\\link\x1b]8;;\x1b\\ \x1bPq#0\x1b\\ok')).toBe('link ok');
  });
});

describe('redactAppSecrets', () => {
  it('hides a phone pairing link and a phone device credential (spec 2026-12-13-phone-access)', () => {
    const code = 'c'.repeat(64);
    const cred = `${'a'.repeat(32)}.${'B'.repeat(43)}`;
    const out = redactAppSecrets(`https://192.168.1.2:7800/#phone-pair=${code} cookie __Host-acc_device=${cred}`);
    expect(out).not.toContain(code);
    expect(out).not.toContain(cred);
    expect(out).toContain('https://192.168.1.2:7800/#phone-pair=');
  });

  const TOKEN = '0123456789abcdef'.repeat(4);
  const KEY = 'fedcba9876543210'.repeat(2);
  const SECRET = 'abcdefabcdef0123'.repeat(4);

  it('masking twice gives the same text (the hub masks a log line, then the log writer again)', () => {
    const text = `#token=${TOKEN} AI Chat Center key: ${KEY} [AI Chat Center message id=m1 key=${KEY}] ${SECRET} ok`;
    const once = redactAppSecrets(text, [SECRET]);
    expect(once).toBe('#token=•••• AI Chat Center key: [redacted] [AI Chat Center message id=m1 key=[redacted]] [redacted] ok');
    expect(redactAppSecrets(once, [SECRET])).toBe(once);
  });

  it('masks the token and pairing code inside a link, and keeps the address', () => {
    expect(redactAppSecrets(`open http://127.0.0.1:7777/#token=${TOKEN} now`)).toBe('open http://127.0.0.1:7777/#token=•••• now');
    expect(redactAppSecrets(`open http://127.0.0.1:7777/#token=${TOKEN} now`, [TOKEN])).toBe('open http://127.0.0.1:7777/#token=•••• now');
    expect(redactAppSecrets(`frag #pair=${'9'.repeat(64)}, old ?token=${TOKEN}&x=1 "http://localhost:7777/#token=${TOKEN}"`)).toBe(
      'frag #pair=••••, old ?token=••••&x=1 "http://localhost:7777/#token=••••"',
    );
  });
  it("shows another app's token or pair value whole: only the app's 64-hex value is masked", () => {
    for (const text of [
      "curl 'http://localhost:3000/api?token=abc123'",
      'GET /cb?x=1&token=eyJhbGciOiJIUzI1NiJ9.e30.sig and #pair=zz',
      `too long ?token=${TOKEN}0 and too short #token=${TOKEN.slice(1)}`,
    ]) {
      expect(redactAppSecrets(text, [KEY, SECRET]), text).toBe(text);
    }
  });
  it('masks the token, the key and the secret by value', () => {
    expect(redactAppSecrets(`a ${TOKEN} b ${KEY} c ${SECRET} d`, [TOKEN, KEY, SECRET])).toBe('a [redacted] b [redacted] c [redacted] d');
  });
  it('masks a key in its known shapes even when its value is not known', () => {
    expect(redactAppSecrets(`AI Chat Center key: ${KEY}`)).toBe('AI Chat Center key: [redacted]');
    expect(redactAppSecrets(`[AI Chat Center message id=m1 key=${KEY}]`)).toBe('[AI Chat Center message id=m1 key=[redacted]]');
  });
  it('masks the rest of a link value the terminal cut at the end of a line, only when it is cut', () => {
    expect(redactAppSecrets(`link: http://127.0.0.1:7777/#token=${TOKEN.slice(0, 30)}\n  ${TOKEN.slice(30)} rest`)).toBe(
      'link: http://127.0.0.1:7777/#token=••••\n  •••• rest',
    );
    expect(redactAppSecrets(`link: http://127.0.0.1:7777/#token=${TOKEN}\nabc rest`)).toBe('link: http://127.0.0.1:7777/#token=••••\nabc rest');
    // Another app's shorter token: neither it nor the next line is masked.
    expect(redactAppSecrets(`GET http://localhost:4000/?token=${'ab12'.repeat(8)}\necho done`)).toBe(`GET http://localhost:4000/?token=${'ab12'.repeat(8)}\necho done`);
  });
  it('masks a link value cut over three lines, with a head shorter than 8 characters (phone width)', () => {
    const t = `   ready: http://127.0.0.1:7791/#token=${TOKEN.slice(0, 7)}\n   ${TOKEN.slice(7, 50)}\n   ${TOKEN.slice(50)}\n> next`;
    expect(redactAppSecrets(t)).toBe('   ready: http://127.0.0.1:7791/#token=••••\n   ••••\n   ••••\n> next');
    // A short hex word after a cut that does not add up to 64 stays.
    const short = `#token=${TOKEN.slice(0, 7)}\n   ${TOKEN.slice(7, 20)}\n   abc rest`;
    expect(redactAppSecrets(short)).toBe(short);
  });
  it('shows every other address, command, hash and id as is', () => {
    const text = [
      "curl -s http://localhost:4000/graphql -H 'Content-Type: application/json'",
      'open http://127.0.0.1:7777/ and http://[::1]:5173/app, 0.0.0.0:8080, ws://127.1.2.3:9/a',
      'commit b60599d1f2e3a4b5c6d7e8f9a0b1c2d3e4f5a6b7 and id eded50bc-d802-4024-ac92-bb8fe087d400',
      'sha256 ' + 'c'.repeat(64),
    ].join('\n');
    expect(redactAppSecrets(text, [TOKEN, KEY, SECRET])).toBe(text);
  });
  it('stays fast on long runs', () => {
    const hex = Array.from({ length: 100_000 }, (_, i) => '0123456789abcdef'[(i * 7) % 16]).join('');
    for (const s of [hex, 'a1'.repeat(50_000), '#token='.repeat(30_000), '\n#pair=1'.repeat(30_000), 'AI Chat Center key: '.repeat(10_000)]) {
      const t = performance.now();
      redactAppSecrets(s, [TOKEN, KEY, SECRET]);
      expect(performance.now() - t).toBeLessThan(300);
    }
  });
  it('ignores short secrets and keeps ordinary text', () => {
    expect(redactAppSecrets('see https://example.com and abc123', ['abc'])).toBe('see https://example.com and abc123');
  });
});

describe('stripAppBlocks', () => {
  it('keeps only the body of app message blocks, without id or key', () => {
    const raw = 'before\n[AI Chat Center message id=m1 key=k9]\nhello\nthere\n[/AI Chat Center message]\nafter';
    expect(stripAppBlocks(raw)).toBe('before\nhello\nthere\nafter');
  });
  it('drops stray open and close tags', () => {
    expect(stripAppBlocks('[AI Chat Center message id=x key=y] hi [/AI Chat Center message]')).toBe('hi');
  });
  it('unescapes an escaped close tag in a body', () => {
    expect(stripAppBlocks('[AI Chat Center message id=a]\nx [\\/AI Chat Center message] y\n[/AI Chat Center message]')).toBe(
      'x [/AI Chat Center message] y',
    );
  });
});
