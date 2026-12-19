import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readMarketplaceInstall } from '../../src/core/pluginInstall.js';
import { tmpDir } from '../helpers/tmp.js';

// Idea 29: how AI Chat Center is installed, read (never written) from Claude Code's known_marketplaces.json.
const withRecord = (content: string | object) => {
  const dir = tmpDir('cfg-');
  fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugins', 'known_marketplaces.json'), typeof content === 'string' ? content : JSON.stringify(content));
  return dir;
};

describe('readMarketplaceInstall', () => {
  it('a GitHub marketplace: auto-update only when the record says true (a third-party one starts off)', async () => {
    const gh = { source: { source: 'github', repo: 'marcelod/ai-chat-center' }, installLocation: '/x', lastUpdated: '2026-12-09T00:00:00.000Z' };
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': gh }))).toEqual({ kind: 'remote', autoUpdate: false });
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': { ...gh, autoUpdate: true } }))).toEqual({ kind: 'remote', autoUpdate: true });
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': { ...gh, autoUpdate: 'yes' } }))).toEqual({ kind: 'remote', autoUpdate: false });
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': { source: { source: 'git', url: 'https://x/y.git' } } }))).toEqual({
      kind: 'remote',
      autoUpdate: false,
    });
  });

  it('an autoUpdate on the user settings entry (extraKnownMarketplaces) wins; anything else there is ignored', async () => {
    const gh = { source: { source: 'github', repo: 'marcelod/ai-chat-center' } };
    const withSettings = (known: object, settings: string | object) => {
      const dir = withRecord({ 'ai-chat-center': known });
      fs.writeFileSync(path.join(dir, 'settings.json'), typeof settings === 'string' ? settings : JSON.stringify(settings));
      return dir;
    };
    const declared = (autoUpdate?: unknown) => ({ extraKnownMarketplaces: { 'ai-chat-center': { ...gh, ...(autoUpdate === undefined ? {} : { autoUpdate }) } } });
    expect(await readMarketplaceInstall(withSettings(gh, declared(true)))).toEqual({ kind: 'remote', autoUpdate: true });
    expect(await readMarketplaceInstall(withSettings({ ...gh, autoUpdate: true }, declared(false)))).toEqual({ kind: 'remote', autoUpdate: false });
    expect(await readMarketplaceInstall(withSettings({ ...gh, autoUpdate: true }, declared()))).toEqual({ kind: 'remote', autoUpdate: true });
    expect(await readMarketplaceInstall(withSettings({ ...gh, autoUpdate: true }, declared('no')))).toEqual({ kind: 'remote', autoUpdate: true });
    expect(await readMarketplaceInstall(withSettings({ ...gh, autoUpdate: true }, '{broken'))).toEqual({ kind: 'remote', autoUpdate: true });
    // A folder install stays a folder install whatever the settings say.
    expect(await readMarketplaceInstall(withSettings({ source: { source: 'directory', path: '/r' } }, declared(false)))).toEqual({ kind: 'folder' });
  });

  it('a folder marketplace (how the author runs it) or a local marketplace file', async () => {
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': { source: { source: 'directory', path: '/repo' } } }))).toEqual({ kind: 'folder' });
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': { source: { source: 'file', path: '/repo/m.json' } } }))).toEqual({ kind: 'folder' });
  });

  it('null when it cannot tell: no file, no entry, another marketplace, bad JSON or shape', async () => {
    expect(await readMarketplaceInstall(tmpDir('cfg-'))).toBeNull();
    expect(await readMarketplaceInstall(withRecord({ other: { source: { source: 'github', repo: 'a/b' } } }))).toBeNull();
    expect(await readMarketplaceInstall(withRecord('{not json'))).toBeNull();
    expect(await readMarketplaceInstall(withRecord([]))).toBeNull();
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': null }))).toBeNull();
    expect(await readMarketplaceInstall(withRecord({ 'ai-chat-center': { source: 'github' } }))).toBeNull();
  });
});
