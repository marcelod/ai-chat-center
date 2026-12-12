import { describe, it, expect } from 'vitest';
import en from '../../src/core/locales/en.json' with { type: 'json' };
import ptBR from '../../src/core/locales/pt-BR.json' with { type: 'json' };
import { t, flatten } from '../../src/core/i18n.js';
import { FOLDER_BLOCKS } from '../../src/shared/updateCheck.js';

describe('i18n', () => {
  it('interpolates and falls back', () => {
    expect(t('pt-BR', 'hook.ready', { url: 'x' })).toBe('AI Chat Center pronto: x');
    expect(t('en', 'hook.ready', { url: 'http://h' })).toBe('AI Chat Center is ready: http://h');
    expect(t('pt-BR', 'no.such.key')).toBe('no.such.key');
  });
  it('falls back to en when key is only in en', () => {
    const k = 'test.onlyEn';
    (en as any).test = { onlyEn: 'English only' };
    try {
      expect(t('pt-BR', k)).toBe('English only');
    } finally {
      delete (en as any).test;
    }
  });
  it('locales have identical key sets', () => {
    expect(Object.keys(flatten(ptBR)).sort()).toEqual(Object.keys(flatten(en)).sort());
  });
  it('every reason a plugin folder update stops for has its text in both locales (the app builds the key)', () => {
    for (const locale of [en, ptBR]) {
      const keys = flatten(locale);
      for (const reason of FOLDER_BLOCKS) expect(keys[`ui.chat.update.blocked.${reason}`], reason).toBeTruthy();
      // No text left over for a reason the hub never sends.
      const known = new Set<string>(FOLDER_BLOCKS);
      const extra = Object.keys(keys).filter((k) => k.startsWith('ui.chat.update.blocked.') && !known.has(k.slice('ui.chat.update.blocked.'.length)));
      expect(extra).toEqual([]);
    }
  });
});
