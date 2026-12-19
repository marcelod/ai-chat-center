// The app's Update button (backlog idea 29): `claude plugin marketplace update ai-chat-center`, then
// `claude plugin update ai-chat-center@ai-chat-center`, the same GitHub fetches `/plugin` makes. Fixed arguments
// only. Both commands print one JSON result line with `--json` (read in Claude Code 2.1.340):
//   {"command":"marketplace-update","outcome":"ok"|"failed","message":…,"failureCode"?:…}
//   {"command":"update","outcome":"ok","updateOutcome":"updated"|"up_to_date","oldVersion":…,"newVersion":…}
//   {"command":"update","outcome":"ok","updateOutcome":"skipped","skipReason":"engine_range","message":…,…}
//   {"command":"update","outcome":"failed","message":…,"failureCode":…}
// with exit 0 on "ok" and 1 on "failed". `claude plugin update` alone does not refresh the marketplace (it says
// "already at the latest version" until the marketplace is updated), and after a failed refresh it would still
// say so: the refresh must succeed first. "skipped" (read in 2.1.346) is a newer version whose `engines` range
// leaves out this Claude Code: it stays at oldVersion, and claude's message says which version it needs.
import os from 'node:os';
import path from 'node:path';
import { MARKETPLACE, PLUGIN_ID, readMarketplaceInstall, type MarketplaceInstall } from '../core/pluginInstall.js';
import { runClaudeProcess, type BgDeps, type ClaudeRun } from './bgSessions.js';
import { ClaudeMissingError } from '../core/claudePath.js';
import type { PluginUpdateResult } from '../shared/types.js';

/** Longer than the 120 s Claude Code gives a git clone or fetch of a marketplace. */
const STEP_TIMEOUT_MS = 180_000;
/** The error the app shows: the first lines of claude's message. */
const MAX_ERROR_LINES = 3;
const MAX_ERROR_CHARS = 300;

export interface PluginUpdateDeps extends BgDeps {
  timeoutMs?: number;
  /** How the plugin is installed in that config dir (default: readMarketplaceInstall). */
  readInstall?: (configDir: string) => Promise<MarketplaceInstall | null>;
}

type JsonResult = { outcome?: unknown; message?: unknown; updateOutcome?: unknown; oldVersion?: unknown; newVersion?: unknown };

/** The `--json` result line of a run: the last stdout line that starts like one (claude may print other lines). */
export function resultLine(stdout: string): JsonResult | null {
  const lines = stdout.split(/\r?\n/).filter((l) => l.startsWith('{"command":'));
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const j = JSON.parse(lines[i]) as unknown;
      if (j && typeof j === 'object' && !Array.isArray(j)) return j as JsonResult;
    } catch {
      /* not the result line */
    }
  }
  return null;
}

/** The first lines of a failure, without the ✘ marks; the route masks the secrets and the home folder. */
export function shortError(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[✘✔]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, MAX_ERROR_LINES);
  const s = lines.join('\n');
  return s.length > MAX_ERROR_CHARS ? `${s.slice(0, MAX_ERROR_CHARS - 1)}…` : s;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** A failed step: claude's own message when the JSON line has one, else the start of its output. */
function failure(r: ClaudeRun, j: JsonResult | null): PluginUpdateResult {
  if ('error' in r) return { outcome: 'failed', error: shortError(r.error) };
  const msg = str(j?.message);
  return { outcome: 'failed', error: shortError(msg ?? r.out) || `claude exited with code ${r.code}` };
}

/**
 * Updates AI Chat Center in the Claude config dir `configDir` (undefined: the default ~/.claude). A folder install
 * runs nothing: `claude plugin update` would copy the folder and report "updated" in JSON, while the plugin is read
 * from that folder anyway, so updating means updating the folder.
 */
export async function updatePlugin(configDir: string | undefined, deps: PluginUpdateDeps = {}): Promise<PluginUpdateResult> {
  const home = deps.home ?? os.homedir();
  const readInstall = deps.readInstall ?? readMarketplaceInstall;
  const install = await readInstall(configDir ?? path.join(home, '.claude')).catch(() => null);
  if (install?.kind === 'folder') return { outcome: 'folder' };
  const timeout = deps.timeoutMs ?? STEP_TIMEOUT_MS;
  // Never `-y`: that would accept a command a marketplace declares, which only a person may approve.
  const refresh = await runClaudeProcess(['plugin', 'marketplace', 'update', MARKETPLACE, '--json'], home, configDir, deps, timeout);
  // Not found: the route answers `claude-missing`, as every other one that runs claude.
  if ('error' in refresh && refresh.code === 'claude-missing') throw new ClaudeMissingError();
  const rj = 'error' in refresh ? null : resultLine(refresh.stdout);
  if ('error' in refresh || refresh.code !== 0 || rj?.outcome === 'failed') return failure(refresh, rj);
  const update = await runClaudeProcess(['plugin', 'update', PLUGIN_ID, '--json'], home, configDir, deps, timeout);
  const uj = 'error' in update ? null : resultLine(update.stdout);
  if ('error' in update || update.code !== 0 || uj?.outcome === 'failed') return failure(update, uj);
  if (uj?.updateOutcome === 'skipped') return failure(update, uj);
  const from = str(uj?.oldVersion);
  const to = str(uj?.newVersion);
  if (uj?.updateOutcome === 'updated' || (from && to && from !== to)) return { outcome: 'updated', ...(from ? { from } : {}), ...(to ? { to } : {}) };
  return { outcome: 'up-to-date', ...(to ? { version: to } : {}) };
}
