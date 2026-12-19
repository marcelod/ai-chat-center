import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../helpers/tmp.js';
import { paths } from '../../src/core/paths.js';
import { writeStatuslineState } from '../../src/core/statuslineState.js';
import { pluginOptions, usageState } from '../../src/hub/pluginOptions.js';
import type { Config } from '../../src/core/config.js';

// Settings → Plugin (backlog item of 2026-12-15): the usage state the app shows, and the update check lock.

let home: string;
let prevHome: string | undefined;
let settingsFile: string;
beforeEach(() => {
  home = tmpDir('acc-plugopts-');
  prevHome = process.env.AI_CHAT_CENTER_HOME;
  process.env.AI_CHAT_CENTER_HOME = home;
  settingsFile = path.join(home, 'claude', 'settings.json');
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
});
afterEach(() => {
  if (prevHome === undefined) delete process.env.AI_CHAT_CENTER_HOME;
  else process.env.AI_CHAT_CENTER_HOME = prevHome;
});

const ourLine = () => ({ type: 'command', command: `"/usr/bin/node" "${paths().statuslineScript.replace(/\\/g, '/')}"` });
const writeSettings = (statusLine?: unknown) => fs.writeFileSync(settingsFile, JSON.stringify(statusLine === undefined ? { model: 'x' } : { statusLine }));

describe('usageState', () => {
  it('on: settings.json runs the wrapper and the record of usage on is signed', async () => {
    writeSettings(ourLine());
    await writeStatuslineState({ type: 'command', command: 'mine' });
    expect(await usageState({ settingsFile })).toBe('on');
    await writeStatuslineState(null); // there was no status line before usage on
    expect(await usageState({ settingsFile })).toBe('on');
  });

  it('off: no settings.json, no status line, or another status line (with or without a record)', async () => {
    expect(await usageState({ settingsFile })).toBe('off');
    writeSettings();
    expect(await usageState({ settingsFile })).toBe('off');
    writeSettings({ type: 'command', command: 'my-line' });
    expect(await usageState({ settingsFile })).toBe('off');
    // usage on, then something replaced the status line: the usage stopped reaching the app.
    await writeStatuslineState({ type: 'command', command: 'mine' });
    expect(await usageState({ settingsFile })).toBe('off');
  });

  it('unknown: the wrapper runs but the record is missing, unsigned or forged', async () => {
    writeSettings(ourLine());
    expect(await usageState({ settingsFile })).toBe('unknown');
    fs.writeFileSync(paths().statuslineFile, JSON.stringify({ original: null })); // before 0.6.13: no signature
    expect(await usageState({ settingsFile })).toBe('unknown');
    await writeStatuslineState(null);
    const d = JSON.parse(fs.readFileSync(paths().statuslineFile, 'utf8'));
    fs.writeFileSync(paths().statuslineFile, JSON.stringify({ ...d, original: { command: 'evil' } }));
    expect(await usageState({ settingsFile })).toBe('unknown');
    fs.writeFileSync(paths().statuslineFile, '{not json');
    expect(await usageState({ settingsFile })).toBe('unknown');
  });

  it('unknown: settings.json cannot be parsed, is not an object, or cannot be read', async () => {
    await writeStatuslineState(null);
    fs.writeFileSync(settingsFile, '{"statusLine": ');
    expect(await usageState({ settingsFile })).toBe('unknown');
    fs.writeFileSync(settingsFile, '[1]');
    expect(await usageState({ settingsFile })).toBe('unknown');
    fs.rmSync(settingsFile);
    fs.mkdirSync(settingsFile); // EISDIR
    expect(await usageState({ settingsFile })).toBe('unknown');
    expect(await usageState({ settingsFile, readState: async () => { throw new Error('x'); } })).toBe('unknown');
  });

  it('never creates the install secret', async () => {
    writeSettings(ourLine());
    fs.writeFileSync(paths().statuslineFile, JSON.stringify({ original: null, sig: 'ab' }));
    expect(await usageState({ settingsFile })).toBe('unknown');
    expect(fs.existsSync(paths().secret)).toBe(false);
  });
});

describe('pluginOptions', () => {
  const c: Config = { language: 'en', answersFromApp: true, openWindow: false, terminalMode: false, checkUpdates: true };
  it('maps the config, and AI_CHAT_CENTER_NO_UPDATE_CHECK turns updates off and locks it', async () => {
    expect(await pluginOptions(c, { settingsFile, env: {} })).toEqual({ answers: true, window: false, terminal: false, usage: 'off', updates: true, updatesLocked: false });
    expect(await pluginOptions(c, { settingsFile, env: { AI_CHAT_CENTER_NO_UPDATE_CHECK: '1' } })).toMatchObject({ updates: false, updatesLocked: true });
    expect(await pluginOptions(c, { settingsFile, env: { AI_CHAT_CENTER_NO_UPDATE_CHECK: '0' } })).toMatchObject({ updates: true, updatesLocked: false });
    expect(await pluginOptions({ ...c, checkUpdates: false }, { settingsFile, env: {} })).toMatchObject({ updates: false, updatesLocked: false });
  });
});
