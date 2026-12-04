import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { translate } from './i18n';

// Review 2026-11-27 (macOS): Safari before 16.4 has no RegExp lookbehind, which the app's code uses, so the
// module never parses and the page stays blank. A classic script says which browser is needed instead.
const file = path.join(__dirname, '..', 'public', 'unsupported.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function run(opts: { lookbehind: boolean; language: string }) {
  const root = { textContent: '', style: {} as Record<string, string>, setAttribute() {} };
  const ctx = {
    navigator: { language: opts.language },
    document: { readyState: 'complete', getElementById: (id: string) => (id === 'root' ? root : null), addEventListener() {} },
    RegExp: function (src: string) {
      if (!opts.lookbehind && src.includes('(?<')) throw new SyntaxError('invalid group specifier name');
      return new RegExp(src);
    },
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
  return root.textContent;
}

describe('unsupported browser message', () => {
  it('index.html loads it as a classic script, before the app module', () => {
    const classic = html.indexOf('<script src="/unsupported.js"></script>');
    expect(classic).toBeGreaterThan(-1);
    expect(classic).toBeLessThan(html.indexOf('type="module"'));
  });

  it('shows the localized text where lookbehind is missing, nothing where it works', () => {
    expect(run({ lookbehind: false, language: 'en-US' })).toBe(translate('en', 'ui.unsupportedBrowser'));
    expect(run({ lookbehind: false, language: 'pt-BR' })).toBe(translate('pt-BR', 'ui.unsupportedBrowser'));
    expect(run({ lookbehind: true, language: 'en-US' })).toBe('');
  });

  it('is plain ES5 (no arrow functions, let/const or template strings): old browsers must parse it', () => {
    const src = fs.readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    expect(src).not.toMatch(/=>|\blet\b|\bconst\b|`/);
  });
});
