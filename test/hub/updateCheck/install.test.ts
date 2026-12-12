import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cacheLocation, defaultPluginRoot, hubInstall, installedVersion, isInside, pluginPathFrom, readSmallFile } from '../../../src/hub/updateCheck/install.js';

// Shapes as Claude Code 2.1.345 writes them (spec "Findings → Marketplace install"). Every test injects the files:
// none reads the real ~/.claude (the author's has a directory marketplace pointing at this repository).
// Paths go through path.resolve (fixtures and lookups alike) so the tests also run on Windows.
const R = (p: string) => path.resolve(p);
const CFG = R('/home/u/.claude');
const CACHE_ROOT = R(`${CFG}/plugins/cache/ai-chat-center/ai-chat-center/0.9.14`);
const KNOWN = `${CFG}/plugins/known_marketplaces.json`;
const CLONE = R(`${CFG}/plugins/marketplaces/ai-chat-center`);
const MKT_JSON = `${CLONE}/.claude-plugin/marketplace.json`;
const INSTALLED = `${CFG}/plugins/installed_plugins.json`;
const REPO = R('/home/u/src/ai-chat-center');
const FOLDER_ROOT = R(`${REPO}/plugin`);

const files = (m: Record<string, unknown>) => (p: string) => {
  const byPath = new Map(Object.entries(m).map(([k, v]) => [R(k), v]));
  const v = byPath.get(R(p));
  return v === undefined ? undefined : typeof v === 'string' ? v : JSON.stringify(v);
};

const githubKnown = (source: Record<string, unknown> = { source: 'github', repo: 'marcelod/ai-chat-center' }) => ({
  'ai-chat-center': { source, installLocation: CLONE, lastUpdated: '2026-12-10T00:00:00.000Z' },
});
const manifest = { name: 'ai-chat-center', plugins: [{ name: 'ai-chat-center', source: './plugin' }] };

describe('hubInstall: marketplace (plugin root in the cache)', () => {
  it('a github source gives repo, plugin path from the local clone and the config dir from the path', () => {
    const readFile = files({ [KNOWN]: githubKnown(), [MKT_JSON]: manifest });
    expect(hubInstall({ pluginRoot: CACHE_ROOT, configDir: '/elsewhere', readFile })).toEqual({
      kind: 'marketplace',
      configDir: CFG,
      repo: 'marcelod/ai-chat-center',
      pluginPath: 'plugin',
    });
  });

  it('keeps the source ref', () => {
    const readFile = files({ [KNOWN]: githubKnown({ source: 'github', repo: 'a/b', ref: 'stable' }), [MKT_JSON]: manifest });
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile })).toMatchObject({ repo: 'a/b', ref: 'stable' });
  });

  it('a custom config dir (CLAUDE_CONFIG_DIR) is read from the plugin root path', () => {
    const cfg = R('/data/claude-work');
    const readFile = files({
      [`${cfg}/plugins/known_marketplaces.json`]: { 'ai-chat-center': { source: { source: 'github', repo: 'a/b' } } },
    });
    // No installLocation: the clone is looked for in <config>/plugins/marketplaces/<name>; missing → `plugin`.
    expect(hubInstall({ pluginRoot: `${cfg}/plugins/cache/ai-chat-center/ai-chat-center/1.0.0`, readFile })).toEqual({
      kind: 'marketplace',
      configDir: cfg,
      repo: 'a/b',
      pluginPath: 'plugin',
    });
  });

  it('the plugin path comes from the marketplace entry of that plugin', () => {
    const m = { plugins: [{ name: 'other', source: './x' }, { name: 'ai-chat-center', source: './packages/acc/' }] };
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: githubKnown(), [MKT_JSON]: m }) })).toMatchObject({ pluginPath: 'packages/acc' });
    const atRoot = { plugins: [{ name: 'ai-chat-center', source: './' }] };
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: githubKnown(), [MKT_JSON]: atRoot }) })).toMatchObject({ pluginPath: '' });
  });

  it('a plugin with an object source (another repository) is not checked', () => {
    const m = { plugins: [{ name: 'ai-chat-center', source: { source: 'github', repo: 'x/y' } }] };
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: githubKnown(), [MKT_JSON]: m }) })).toBeNull();
  });

  it('a plugin path leaving the repository is not checked', () => {
    const m = { plugins: [{ name: 'ai-chat-center', source: '../outside' }] };
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: githubKnown(), [MKT_JSON]: m }) })).toBeNull();
  });

  it('non-github sources are not checked (git, directory: a stale cache copy of a folder marketplace)', () => {
    for (const source of [
      { source: 'git', url: 'https://example.com/x.git' },
      { source: 'directory', path: REPO },
      { source: 'url', url: 'https://example.com/marketplace.json' },
    ]) {
      expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: githubKnown(source), [MKT_JSON]: manifest }) })).toBeNull();
    }
  });

  it('null without a record, with a malformed one, or without the marketplace entry', () => {
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({}) })).toBeNull();
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: '{not json' }) })).toBeNull();
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: { other: { source: { source: 'github', repo: 'a/b' } } } }) })).toBeNull();
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: githubKnown({ source: 'github' }) }) })).toBeNull();
    expect(hubInstall({ pluginRoot: CACHE_ROOT, readFile: files({ [KNOWN]: [] }) })).toBeNull();
  });

  it('does not use inherited keys', () => {
    const known = JSON.stringify({ ['__proto__']: { source: { source: 'github', repo: 'a/b' } } });
    expect(hubInstall({ pluginRoot: `${CFG}/plugins/cache/__proto__/ai-chat-center/1.0.0`, readFile: files({ [KNOWN]: known }) })).toMatchObject({ repo: 'a/b' });
    expect(hubInstall({ pluginRoot: `${CFG}/plugins/cache/constructor/ai-chat-center/1.0.0`, readFile: files({ [KNOWN]: {} }) })).toBeNull();
  });
});

describe('hubInstall: folder', () => {
  const pluginJson = { [`${FOLDER_ROOT}/.claude-plugin/plugin.json`]: { name: 'ai-chat-center', version: '0.9.16' } };

  it('confirmed by a directory source containing the plugin root, in the given config dir', () => {
    const readFile = files({ ...pluginJson, [KNOWN]: { 'ai-chat-center': { source: { source: 'directory', path: REPO } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile })).toEqual({ kind: 'folder', root: FOLDER_ROOT });
  });

  it('any marketplace name; the source may be the plugin root itself', () => {
    const readFile = files({ ...pluginJson, [KNOWN]: { mine: { source: { source: 'directory', path: FOLDER_ROOT } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile })).toEqual({ kind: 'folder', root: FOLDER_ROOT });
  });

  it('a file source names its marketplace.json: the marketplace root is the folder above .claude-plugin', () => {
    const readFile = files({ ...pluginJson, [KNOWN]: { m: { source: { source: 'file', path: `${REPO}/.claude-plugin/marketplace.json` } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile })).toEqual({ kind: 'folder', root: FOLDER_ROOT });
    const plain = files({ ...pluginJson, [KNOWN]: { m: { source: { source: 'file', path: `${REPO}/marketplace.json` } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile: plain })).toEqual({ kind: 'folder', root: FOLDER_ROOT });
  });

  it('a sibling folder with the same prefix is not inside', () => {
    const readFile = files({
      [`${REPO}2/plugin/.claude-plugin/plugin.json`]: { version: '1.0.0' },
      [KNOWN]: { m: { source: { source: 'directory', path: REPO } } },
    });
    expect(hubInstall({ pluginRoot: `${REPO}2/plugin`, configDir: CFG, readFile })).toBeNull();
  });

  it('null for a folder no marketplace points at (a copy run by hand)', () => {
    const readFile = files({ ...pluginJson, [KNOWN]: { m: { source: { source: 'directory', path: '/somewhere/else' } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile })).toBeNull();
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile: files(pluginJson) })).toBeNull();
  });

  it('a github source does not confirm a folder', () => {
    const readFile = files({ ...pluginJson, [KNOWN]: { m: { source: { source: 'github', repo: 'a/b', path: REPO } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile })).toBeNull();
  });

  it('a relative source path is ignored', () => {
    const readFile = files({ ...pluginJson, [KNOWN]: { m: { source: { source: 'directory', path: '.' } } } });
    expect(hubInstall({ pluginRoot: FOLDER_ROOT, configDir: CFG, readFile })).toBeNull();
  });

  it('null when the root has no plugin.json (the source tree: src/hub inside a directory marketplace)', () => {
    const readFile = files({ [KNOWN]: { m: { source: { source: 'directory', path: REPO } } } });
    expect(hubInstall({ pluginRoot: `${REPO}/src/hub`, configDir: CFG, readFile })).toBeNull();
  });

  it('the default plugin root, run from the source tree, is src/hub and is never an install', () => {
    expect(defaultPluginRoot()).toBe(path.resolve(__dirname, '../../../src/hub'));
    const readFile = files({ [KNOWN]: { m: { source: { source: 'directory', path: path.resolve(__dirname, '../../..') } } } });
    expect(hubInstall({ configDir: CFG, readFile })).toBeNull();
  });
});

describe('installedVersion', () => {
  const mkt = { kind: 'marketplace' as const, configDir: CFG, repo: 'a/b', pluginPath: 'plugin' };

  it('marketplace: the newest x.y.z among the entries for the plugin id from the cache path', () => {
    const readFile = files({
      [INSTALLED]: {
        version: 2,
        plugins: {
          'ai-chat-center@ai-chat-center': [
            { scope: 'project', version: '0.9.9', installPath: `${CFG}/plugins/cache/ai-chat-center/ai-chat-center/0.9.9` },
            { scope: 'user', version: '0.9.15', installPath: `${CFG}/plugins/cache/ai-chat-center/ai-chat-center/0.9.15` },
            { scope: 'local', version: 'c976f697a0dd' },
          ],
          'other@x': [{ version: '9.9.9' }],
        },
      },
    });
    expect(installedVersion(mkt, { readFile, pluginRoot: CACHE_ROOT })).toBe('0.9.15');
    expect(installedVersion(mkt, { readFile })).toBe('0.9.15');
  });

  it('marketplace: the plugin id follows a renamed marketplace in the cache path', () => {
    const readFile = files({ [INSTALLED]: { plugins: { 'ai-chat-center@fork': [{ version: '2.0.0' }], 'ai-chat-center@ai-chat-center': [{ version: '1.0.0' }] } } });
    expect(installedVersion(mkt, { readFile, pluginRoot: `${CFG}/plugins/cache/fork/ai-chat-center/2.0.0` })).toBe('2.0.0');
    expect(installedVersion(mkt, { readFile, pluginId: 'ai-chat-center@ai-chat-center' })).toBe('1.0.0');
  });

  it('marketplace: undefined without a record, an entry or a valid version', () => {
    expect(installedVersion(mkt, { readFile: files({}) })).toBeUndefined();
    expect(installedVersion(mkt, { readFile: files({ [INSTALLED]: 'nope' }) })).toBeUndefined();
    expect(installedVersion(mkt, { readFile: files({ [INSTALLED]: { plugins: {} } }) })).toBeUndefined();
    expect(installedVersion(mkt, { readFile: files({ [INSTALLED]: { plugins: { 'ai-chat-center@ai-chat-center': [{ version: 'abc123' }] } } }) })).toBeUndefined();
    expect(installedVersion(mkt, { readFile: files({ [INSTALLED]: { plugins: { 'ai-chat-center@ai-chat-center': { version: '1.0.0' } } } }) })).toBeUndefined();
  });

  it('folder: the version in <root>/.claude-plugin/plugin.json', () => {
    const folder = { kind: 'folder' as const, root: FOLDER_ROOT };
    expect(installedVersion(folder, { readFile: files({ [`${FOLDER_ROOT}/.claude-plugin/plugin.json`]: { version: '0.9.16' } }) })).toBe('0.9.16');
    expect(installedVersion(folder, { readFile: files({ [`${FOLDER_ROOT}/.claude-plugin/plugin.json`]: { version: '0.9' } }) })).toBeUndefined();
    expect(installedVersion(folder, { readFile: files({ [`${FOLDER_ROOT}/.claude-plugin/plugin.json`]: '{' }) })).toBeUndefined();
    expect(installedVersion(folder, { readFile: files({}) })).toBeUndefined();
  });
});

describe('helpers', () => {
  it('cacheLocation reads <config>/plugins/cache/<marketplace>/<plugin>/<version> only', () => {
    expect(cacheLocation(CACHE_ROOT)).toEqual({ configDir: CFG, marketplace: 'ai-chat-center', plugin: 'ai-chat-center' });
    expect(cacheLocation(`${CACHE_ROOT}${path.sep}`)).toEqual({ configDir: CFG, marketplace: 'ai-chat-center', plugin: 'ai-chat-center' });
    expect(cacheLocation(`${CFG}/plugins/cache/ai-chat-center/0.9.14`)).toBeNull();
    expect(cacheLocation(`${CFG}/plugins/other/ai-chat-center/ai-chat-center/0.9.14`)).toBeNull();
    expect(cacheLocation(FOLDER_ROOT)).toBeNull();
  });

  it('pluginPathFrom normalizes and refuses paths outside the repository', () => {
    expect(pluginPathFrom('./plugin')).toBe('plugin');
    expect(pluginPathFrom('plugin/')).toBe('plugin');
    expect(pluginPathFrom('./a//b/')).toBe('a/b');
    expect(pluginPathFrom('./')).toBe('');
    expect(pluginPathFrom('.')).toBe('');
    expect(pluginPathFrom('../x')).toBeNull();
    expect(pluginPathFrom('./a/../../x')).toBeNull();
    expect(pluginPathFrom('/abs')).toBeNull();
    expect(pluginPathFrom('C:/x')).toBeNull();
  });

  it('isInside compares by path', () => {
    const repo = R('/a/repo');
    expect(isInside(repo, repo)).toBe(true);
    expect(isInside(repo, R('/a/repo/plugin'))).toBe(true);
    expect(isInside(repo, R('/a/repo2/plugin'))).toBe(false);
    expect(isInside(repo, R('/a'))).toBe(false);
    expect(isInside(repo, R('/a/repo/..foo'))).toBe(true);
  });

  it('readSmallFile reads a file, and nothing for a folder, a missing or an oversized file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-install-'));
    try {
      fs.writeFileSync(path.join(dir, 'a.json'), '{"x":1}');
      fs.writeFileSync(path.join(dir, 'big.json'), Buffer.alloc(1024 * 1024 + 1, 32));
      expect(readSmallFile(path.join(dir, 'a.json'))).toBe('{"x":1}');
      expect(readSmallFile(dir)).toBeUndefined();
      expect(readSmallFile(path.join(dir, 'missing'))).toBeUndefined();
      expect(readSmallFile(path.join(dir, 'big.json'))).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
