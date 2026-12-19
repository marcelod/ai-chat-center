// src/hub/updateCheck contract for the new version notice (spec docs/superpowers/specs/2026-12-10-new-version-notice-design.md).
// Identical in the three development branches; changed only at integration.

/** The install the hub runs from. Folder: `root` is the plugin root folder (the one with .claude-plugin/plugin.json). */
export type MarketplaceInstall = { kind: 'marketplace'; configDir: string; repo: string; ref?: string; pluginPath: string };
export type FolderInstall = { kind: 'folder'; root: string };
export type PluginInstall = MarketplaceInstall | FolderInstall;

/** One check: the newest version found upstream, or why none (for the hub log only, never the app). */
export type CheckResult = { ok: true; latest: string } | { ok: false; error: string };

/**
 * Why a plugin folder was not fast-forwarded, as the app shows it (one fixed text each, `ui.chat.update.blocked.*`).
 * `git-missing`, `not-a-repo`, `timeout` (a local git command before the merge), `no-version` (the plugin version in
 * the folder is unreadable), `git-failed` (another local git command failed) and `refused` (git refused the merge)
 * all leave the folder untouched; `merge-timeout` is a merge stopped at its time limit, which may have left it
 * half done.
 */
export const FOLDER_BLOCKS = [
  'detached',
  'no-upstream',
  'in-progress',
  'dirty',
  'diverged',
  'fetch-failed',
  'git-missing',
  'not-a-repo',
  'timeout',
  'no-version',
  'git-failed',
  'refused',
  'merge-timeout',
] as const;
export type FolderBlock = (typeof FOLDER_BLOCKS)[number] | 'up-to-date';
export type FolderUpdateResult = { outcome: 'updated'; from: string; to: string } | { outcome: 'blocked'; reason: FolderBlock };
