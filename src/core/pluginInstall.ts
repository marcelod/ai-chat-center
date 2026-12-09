// How AI Chat Center is installed in a Claude config dir, read from Claude Code's own record of the marketplaces
// (`<config dir>/plugins/known_marketplaces.json`). Read only: the plugin never writes Claude Code's files.
// Used by `/cc` (a reminder when automatic updates are off) and by the hub's Update button (a folder install
// has nothing to download).
import fs from 'node:fs';
import path from 'node:path';

/** The marketplace name in `.claude-plugin/marketplace.json` and the plugin id people install. */
export const MARKETPLACE = 'ai-chat-center';
export const PLUGIN_ID = `ai-chat-center@${MARKETPLACE}`;

/**
 * `folder`: a directory marketplace (the plugin is read from a folder on this computer; updating means updating
 * that folder). `remote`: GitHub or another git source, with whether Claude Code updates it on its own
 * (`autoUpdate: true`, set from `/plugin` → Marketplaces; a third-party marketplace starts with it off).
 */
export type MarketplaceInstall = { kind: 'folder' } | { kind: 'remote'; autoUpdate: boolean };

/** Larger than any real record; a bigger file is not read. */
const MAX_FILE = 1024 * 1024;

/**
 * The AI Chat Center marketplace as Claude Code records it in `configDir`, or null when it cannot be told (no
 * file, no entry, unreadable or unexpected content). Never throws.
 */
export async function readMarketplaceInstall(configDir: string): Promise<MarketplaceInstall | null> {
  try {
    const file = path.join(configDir, 'plugins', 'known_marketplaces.json');
    const st = await fs.promises.stat(file);
    if (!st.isFile() || st.size > MAX_FILE) return null;
    const all = JSON.parse(await fs.promises.readFile(file, 'utf8')) as unknown;
    if (!all || typeof all !== 'object' || Array.isArray(all) || !Object.hasOwn(all, MARKETPLACE)) return null;
    const entry = (all as Record<string, unknown>)[MARKETPLACE] as { source?: { source?: unknown }; autoUpdate?: unknown } | null;
    const kind = entry && typeof entry === 'object' ? entry.source?.source : undefined;
    if (typeof kind !== 'string') return null;
    // `file`: a local marketplace.json, its plugins in folders next to it.
    if (kind === 'directory' || kind === 'file') return { kind: 'folder' };
    return { kind: 'remote', autoUpdate: entry?.autoUpdate === true };
  } catch {
    return null;
  }
}
