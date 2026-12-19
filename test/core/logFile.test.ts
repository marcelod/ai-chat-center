import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLogWriter, logLine, repeatFilter } from '../../src/core/logFile.js';

let dir: string;
let prevHome: string | undefined;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-log-'));
  prevHome = process.env.AI_CHAT_CENTER_HOME;
  process.env.AI_CHAT_CENTER_HOME = dir;
});
afterEach(() => {
  if (prevHome === undefined) delete process.env.AI_CHAT_CENTER_HOME;
  else process.env.AI_CHAT_CENTER_HOME = prevHome;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('createLogWriter', () => {
  it('appends lines with a timestamp', () => {
    const file = path.join(dir, 'a.log');
    const w = createLogWriter(file, { now: () => new Date('2026-11-30T00:00:00Z') });
    w('hello');
    w('world');
    expect(fs.readFileSync(file, 'utf8')).toBe('2026-11-30T00:00:00.000Z hello\n2026-11-30T00:00:00.000Z world\n');
  });

  it('rotates to <name>.1 when the file passes the limit, replacing the old one', () => {
    const file = path.join(dir, 'a.log');
    fs.writeFileSync(`${file}.1`, 'ancient\n');
    const w = createLogWriter(file, { maxBytes: 100 });
    for (let i = 0; i < 50; i++) w(`line ${i} ${'x'.repeat(20)}`);
    expect(fs.statSync(file).size).toBeLessThanOrEqual(100 + 60);
    expect(fs.statSync(`${file}.1`).size).toBeLessThanOrEqual(100 + 60);
    expect(fs.readFileSync(`${file}.1`, 'utf8')).not.toContain('ancient');
    expect(fs.readFileSync(file, 'utf8')).toContain('line 49');
    expect(fs.existsSync(`${file}.2`)).toBe(false);
  });

  it('counts a file that was already over the limit when opened', () => {
    const file = path.join(dir, 'a.log');
    fs.writeFileSync(file, 'y'.repeat(500));
    const w = createLogWriter(file, { maxBytes: 100 });
    w('first');
    expect(fs.readFileSync(`${file}.1`, 'utf8')).toBe('y'.repeat(500));
    expect(fs.readFileSync(file, 'utf8')).toMatch(/ first\n$/);
  });

  it('notices growth from another writer of the same file', () => {
    const file = path.join(dir, 'a.log');
    const a = createLogWriter(file, { maxBytes: 200, checkEvery: 2 });
    const b = createLogWriter(file, { maxBytes: 200, checkEvery: 2 });
    for (let i = 0; i < 40; i++) (i % 2 ? a : b)(`line ${i} ${'z'.repeat(10)}`);
    expect(fs.statSync(file).size).toBeLessThan(200 + 200);
    expect(fs.existsSync(`${file}.1`)).toBe(true);
  });

  it('masks the secrets in their known shapes in every line, and leaves hashes, addresses and ids', () => {
    // Fake values only.
    const file = path.join(dir, 'a.log');
    const w = createLogWriter(file, { now: () => new Date('2026-11-30T00:00:00Z') });
    const hash = 'deadbeef'.repeat(8);
    w(`failed: http://127.0.0.1:7777/#token=${'f0'.repeat(32)} key: [AI Chat Center message id=m1 key=fake-key-1] AI Chat Center key: fake-key-2`);
    w(`plain: ${hash} http://localhost:4000/graphql 5e1b5e9b`);
    expect(fs.readFileSync(file, 'utf8')).toBe(
      '2026-11-30T00:00:00.000Z failed: http://127.0.0.1:7777/#token=•••• key: [AI Chat Center message id=m1 key=[redacted]] AI Chat Center key: [redacted]\n' +
        `2026-11-30T00:00:00.000Z plain: ${hash} http://localhost:4000/graphql 5e1b5e9b\n`,
    );
  });

  it('never throws when the file cannot be written', () => {
    const w = createLogWriter(path.join(dir, 'missing', 'deeper', 'a.log'));
    fs.writeFileSync(path.join(dir, 'missing'), 'a file, not a folder');
    expect(() => w('x')).not.toThrow();
  });
});

describe('logLine', () => {
  it('writes to the named log under the state folder, creating it', () => {
    logLine('hook.log', 'boom');
    expect(fs.readFileSync(path.join(dir, 'logs', 'hook.log'), 'utf8')).toMatch(/ boom\n$/);
  });

  it('follows a change of state folder', () => {
    logLine('hook.log', 'one');
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-log2-'));
    process.env.AI_CHAT_CENTER_HOME = other;
    try {
      logLine('hook.log', 'two');
      expect(fs.readFileSync(path.join(other, 'logs', 'hook.log'), 'utf8')).toMatch(/ two\n$/);
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
  });
});

describe('repeatFilter', () => {
  it('drops immediate repeats and notes how many when the line changes', () => {
    const out: string[] = [];
    let t = 0;
    const f = repeatFilter((m) => out.push(m), { now: () => t, everyMs: 60_000 });
    f('poll failed: x');
    f('poll failed: x');
    f('poll failed: x');
    f('poll timed out');
    expect(out).toEqual(['poll failed: x', '(previous line repeated 2 more times)', 'poll timed out']);
  });

  it('notes the count at most once per interval while the same line keeps coming', () => {
    const out: string[] = [];
    let t = 0;
    const f = repeatFilter((m) => out.push(m), { now: () => t, everyMs: 1000 });
    for (let i = 0; i < 10; i++) {
      f('poll failed: x');
      t += 500;
    }
    // first line at t=0; repeats at 500..4500; a note when a repeat comes 1000 ms or more after the last note.
    expect(out[0]).toBe('poll failed: x');
    expect(out.slice(1).every((l) => /^\(previous line repeated \d+ more times\)$/.test(l))).toBe(true);
    expect(out.length).toBeLessThanOrEqual(6);
    const total = out.slice(1).reduce((n, l) => n + Number(/(\d+)/.exec(l)![1]), 0);
    expect(total).toBeLessThanOrEqual(9);
    expect(total).toBeGreaterThanOrEqual(8);
  });
});
