import { describe, expect, it } from 'vitest';
import { entriesBetween, parseChangelog, whatsNewDecision } from '../../src/shared/changelog.js';

const md = `# Changelog

## 0.8.10

- Ten

## 0.8.9

- Nine
- More nine

## Unreleased notes

- Not a version

## 0.8.3

- Three
`;

describe('parseChangelog', () => {
  it('splits the file into entries by "## " heading, in file order, bodies trimmed', () => {
    expect(parseChangelog(md)).toEqual([
      { version: '0.8.10', body: '- Ten' },
      { version: '0.8.9', body: '- Nine\n- More nine' },
      { version: 'Unreleased notes', body: '- Not a version' },
      { version: '0.8.3', body: '- Three' },
    ]);
  });
  it('ignores text before the first heading, handles CRLF and an empty file', () => {
    expect(parseChangelog('intro\r\n## 1.0.0\r\n\r\n- a\r\n')).toEqual([{ version: '1.0.0', body: '- a' }]);
    expect(parseChangelog('')).toEqual([]);
  });
});

describe('entriesBetween', () => {
  const all = parseChangelog(md);
  it('after `from` (exclusive) up to `to` (inclusive), newest first, numeric order', () => {
    expect(entriesBetween(all, '0.8.3', '0.8.10').map((e) => e.version)).toEqual(['0.8.10', '0.8.9']);
    expect(entriesBetween(all, '0.8.9', '0.8.9')).toEqual([]);
  });
  it('sorts newest first even if the file is out of order', () => {
    const shuffled = [all[3], all[0], all[1]];
    expect(entriesBetween(shuffled, '0.8.0', '0.9.0').map((e) => e.version)).toEqual(['0.8.10', '0.8.9', '0.8.3']);
  });
  it('from null: everything up to `to`; headings that are not versions are left out of a range', () => {
    expect(entriesBetween(all, null, '0.8.9').map((e) => e.version)).toEqual(['0.8.9', '0.8.3']);
  });
});

describe('whatsNewDecision', () => {
  it('fresh install (nothing stored): store, no card', () => {
    expect(whatsNewDecision(null, '0.8.3')).toEqual({ show: false, store: true });
  });
  it('newer hub (numeric: 0.8.10 > 0.8.9): card from the stored version', () => {
    expect(whatsNewDecision('0.8.9', '0.8.10')).toEqual({ show: true, store: false, from: '0.8.9' });
  });
  it('equal or lower: nothing', () => {
    expect(whatsNewDecision('0.8.3', '0.8.3')).toEqual({ show: false, store: false });
    expect(whatsNewDecision('0.9.0', '0.8.3')).toEqual({ show: false, store: false });
  });
  it('an unreadable stored value counts as a fresh install', () => {
    expect(whatsNewDecision('garbage', '0.8.3')).toEqual({ show: false, store: true });
  });
  it('an unreadable or missing hub version: nothing, nothing stored', () => {
    expect(whatsNewDecision('0.8.3', 'dev')).toEqual({ show: false, store: false });
    expect(whatsNewDecision(null, undefined)).toEqual({ show: false, store: false });
  });
});
