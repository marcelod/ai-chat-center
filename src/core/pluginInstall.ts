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

type Entry = { source?: { source?: unknown }; autoUpdate?: unknown };

/** The `ai-chat-center` entry of a JSON object found at `keyPath` in `file`, or null. Throws on a read error. */
async function readEntry(file: string, keyPath: string[]): Promise<Entry | null> {
  const st = await fs.promises.stat(file);
  if (!st.isFile() || st.size > MAX_FILE) return null;
  let cur = JSON.parse(await fs.promises.readFile(file, 'utf8')) as unknown;
  for (const k of [...keyPath, MARKETPLACE]) {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur) || !Object.hasOwn(cur, k)) return null;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur && typeof cur === 'object' && !Array.isArray(cur) ? (cur as Entry) : null;
}

/**
 * The AI Chat Center marketplace as Claude Code records it in `configDir`, or null when it cannot be told (no
 * file, no entry, unreadable or unexpected content). Never throws. The `/plugin` switch writes `autoUpdate` in
 * known_marketplaces.json; an `autoUpdate` on the marketplace's entry in the user settings
 * (`extraKnownMarketplaces`) wins over it, as Claude Code says when that entry turns it off.
 */
export async function readMarketplaceInstall(configDir: string): Promise<MarketplaceInstall | null> {
  try {
    const entry = await readEntry(path.join(configDir, 'plugins', 'known_marketplaces.json'), []);
    const kind = entry?.source?.source;
    if (typeof kind !== 'string') return null;
    // `file`: a local marketplace.json, its plugins in folders next to it.
    if (kind === 'directory' || kind === 'file') return { kind: 'folder' };
    const declared = await readEntry(path.join(configDir, 'settings.json'), ['extraKnownMarketplaces']).catch(() => null);
    const setting = declared?.autoUpdate;
    return { kind: 'remote', autoUpdate: typeof setting === 'boolean' ? setting : entry?.autoUpdate === true };
  } catch {
    return null;
  }
}
