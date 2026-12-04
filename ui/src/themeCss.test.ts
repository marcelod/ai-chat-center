import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLOR_THEMES, DARK_THEMES } from './theme';

// jsdom does not load index.css: read it as text. Every extra theme is a `:root[data-theme='…']` block with the same
// `--c-*` colours as the base (light) block, so a colour left out never falls back to another theme's value.
const css = fs.readFileSync(path.join(__dirname, 'index.css'), 'utf8');

function block(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) return '';
  return css.slice(i, css.indexOf('}', i));
}

/** The colour variables of a block (fonts are not colours). */
function colours(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--c-[a-z-]+):\s*([^;]+);/g)) if (!m[1].startsWith('--c-font-')) out.set(m[1], m[2].trim());
  return out;
}

const base = colours(block(':root'));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Text colours on the backgrounds they are drawn on in the app (bubbles, banners, pills, links, code tokens).
const PAIRS: [string, string][] = [
  ['text', 'page'],
  ['text', 'surface'],
  ['text', 'field'],
  ['muted', 'page'],
  ['muted', 'surface'],
  ['muted', 'field'],
  ['text', 'bubble-user'],
  ['bubble-meta', 'bubble-user'],
  ['accent-contrast', 'accent'],
  ['accent', 'surface'],
  ['accent', 'field'],
  ['text', 'selected'],
  ['muted', 'selected'],
  ['text', 'queued-bg'],
  ['muted', 'queued-bg'],
  ['waiting-text', 'banner-bg'],
  ['waiting-text', 'warn-bg'],
  ['waiting-text', 'surface'],
  ['busy-text', 'busy-bg'],
  ['danger', 'surface'],
  ['danger', 'field'],
  ['ok', 'surface'],
  ['ok', 'field'],
  ['avatar-text', 'avatar'],
  ['avatar-text', 'field'],
];

describe('theme CSS', () => {
  it('the base block has the colour variables', () => {
    expect(base.size).toBeGreaterThan(20);
  });

  it.each(COLOR_THEMES)('%s has a block with exactly the base colours, as hex', (id) => {
    const p = colours(block(`:root[data-theme='${id}']`));
    expect([...p.keys()].sort()).toEqual([...base.keys()].sort());
    for (const v of p.values()) expect(v).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each(COLOR_THEMES)('%s sets color-scheme for native controls (dark for the dark themes)', (id) => {
    expect(block(`:root[data-theme='${id}']`)).toContain(`color-scheme: ${DARK_THEMES.includes(id) ? 'dark' : 'light'};`);
  });

  it('the OS dark colours apply only when no theme is chosen', () => {
    expect(css).toContain(':root:not([data-theme]) {');
    expect(css).not.toContain(":root:not([data-theme='light'])");
  });

  it.each(COLOR_THEMES)('%s keeps text readable (at least 4.5:1)', (id) => {
    const p = colours(block(`:root[data-theme='${id}']`));
    const low = PAIRS.map(([fg, bg]) => ({ pair: `${fg} on ${bg}`, ratio: contrast(p.get(`--c-${fg}`) ?? '#000000', p.get(`--c-${bg}`) ?? '#000000') })).filter((r) => r.ratio < 4.5);
    expect(low).toEqual([]);
  });

  it('the terminal theme uses a monospace font for the whole app', () => {
    const b = block(":root[data-theme='terminal']");
    expect(b).toMatch(/--c-font-sans:[^;]*monospace/);
    expect(b).toMatch(/--c-font-display:[^;]*monospace/);
    expect(css).toContain('--font-sans: var(--c-font-sans);');
    expect(css).toContain('--font-display: var(--c-font-display);');
  });
});
