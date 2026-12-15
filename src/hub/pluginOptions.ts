// Settings → Plugin (backlog item of 2026-12-15, author's decision): the state of the `/ai-chat-center:cc`
// options, read only. The app may change `window` and `updates` (routes/config.ts); `answers`, `terminal` and
// `usage` are shown only, because they give the app more power and a page holding the token must not grant itself that.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Config } from '../core/config.js';
import { claudeConfigDir } from '../core/registry.js';
import { readStatuslineState, type StatuslineRead } from '../core/statuslineState.js';
import { isWrapperStatusLine } from '../core/usage.js';
import type { PluginOptions, UsageState } from '../shared/types.js';
import { updateCheckOffByEnv } from './updateCheck/index.js';

export interface UsageStateDeps {
  /** Claude Code's settings.json (default: the hub's Claude config dir, the one provider.ts reads too). */
  settingsFile?: string;
  /** The record `/cc usage on` signed (default: readStatuslineState). */
  readState?: () => Promise<StatuslineRead | null>;
}

/**
 * Whether the status line goes through the plugin:
 * - `on`: settings.json runs the wrapper and the record of `usage on` carries a valid signature;
 * - `off`: settings.json was read and runs no wrapper (never turned on, turned off, or replaced since);
 * - `unknown`: settings.json cannot be read or parsed, or it runs the wrapper but the signed record is missing or
 *   its signature does not verify (a record from before 0.6.13, or a file written by something else).
 * Nothing of the record (the user's own status line command) leaves this function.
 */
export async function usageState(deps: UsageStateDeps = {}): Promise<UsageState> {
  const file = deps.settingsFile ?? path.join(claudeConfigDir(), 'settings.json');
  let settings: unknown;
  try {
    settings = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e) {
    // No settings.json: no status line at all, so nothing goes through the plugin.
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 'off';
    return 'unknown';
  }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return 'unknown';
  if (!isWrapperStatusLine((settings as { statusLine?: unknown }).statusLine)) return 'off';
  let state: StatuslineRead | null;
  try {
    state = await (deps.readState ?? readStatuslineState)();
  } catch {
    return 'unknown';
  }
  return state?.signed ? 'on' : 'unknown';
}

/** The five options as the app shows them. `env`: the hub's environment (tests inject it). */
export async function pluginOptions(c: Config, deps: UsageStateDeps & { env?: Record<string, string | undefined> } = {}): Promise<PluginOptions> {
  const updatesLocked = updateCheckOffByEnv(deps.env ?? process.env);
  return {
    answers: c.answersFromApp,
    window: c.openWindow,
    terminal: c.terminalMode,
    usage: await usageState(deps),
    updates: c.checkUpdates && !updatesLocked,
    updatesLocked,
  };
}
