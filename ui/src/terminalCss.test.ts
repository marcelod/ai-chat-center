import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Terminal mode: xterm.css loads after index.css (it comes with the lazy TerminalView chunk), so our rules must be
// more specific than its `.xterm .xterm-viewport` (black background, overflow-y: scroll), or its black shows in the
// margin and its native scrollbar on the right.
const css = fs.readFileSync(path.join(__dirname, 'index.css'), 'utf8');
const rule = (selector: string) => {
  const i = css.indexOf(`${selector} {`);
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
};

describe('terminal pane CSS', () => {
  it('the viewport under the screen has the pane colour and no scrollbar, beating xterm.css', () => {
    const vp = rule('.terminal-view .xterm .xterm-viewport');
    expect(vp).toContain('background-color: #14161c');
    expect(vp).toContain('overflow-y: hidden');
  });

  it('the same margin on every side, with the leftover of the cell grid split evenly', () => {
    const x = rule('.terminal-view .xterm');
    expect(x).toMatch(/padding: \d+px;/);
    expect(x).toContain('justify-content: center');
    expect(x).toContain('align-items: center');
    expect(x).toContain('background-color: #14161c');
  });
});
