import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom does not load index.css: read it as text. The page never scrolls; each area of the app scrolls inside
// its own box (live test 2026-12-15: something hanging out of the subagent panel let the wheel push the app up).
const css = fs.readFileSync(path.join(__dirname, 'index.css'), 'utf8');
/** The body of the top-level rule whose selector list is exactly `selector` (spaces aside). */
const rule = (selector: string) => {
  const want = selector.replace(/\s+/g, '');
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/(?<=^|\})([^{}@]+)\{([^{}]*)\}/g)) if (m[1].replace(/\s+/g, '') === want) return m[2];
  return '';
};

describe('page scroll', () => {
  it('html and body do not scroll', () => {
    expect(rule('html, body')).toMatch(/overflow:\s*hidden/);
  });
  it('#root holds and clips what hangs out of the app, without being a scroll box itself', () => {
    const root = rule('#root');
    expect(root).toMatch(/position:\s*relative/);
    expect(root).toMatch(/overflow:\s*clip/);
  });
  it('the PDF export still prints every page', () => {
    expect(css).toMatch(/html:has\(> body > \.print-export\), html:has\(> body > \.print-export\) > body \{[^}]*overflow:\s*visible/);
  });
});
