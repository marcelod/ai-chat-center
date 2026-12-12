// src/hub/updateCheck contract for the new version notice (spec docs/superpowers/specs/2026-12-10-new-version-notice-design.md).
// Identical in the three development branches; changed only at integration.

/** The install the hub runs from. Folder: `root` is the plugin root folder (the one with .claude-plugin/plugin.json). */
export type MarketplaceInstall = { kind: 'marketplace'; configDir: string; repo: string; ref?: string; pluginPath: string };
export type FolderInstall = { kind: 'folder'; root: string };
export type PluginInstall = MarketplaceInstall | FolderInstall;

/** One check: the newest version found upstream, or why none (for the hub log only, never the app). */
export type CheckResult = { ok: true; latest: string } | { ok: false; error: string };

export type FolderBlock = 'detached' | 'no-upstream' | 'in-progress' | 'dirty' | 'diverged' | 'fetch-failed' | 'refused' | 'up-to-date';
export type FolderUpdateResult = { outcome: 'updated'; from: string; to: string } | { outcome: 'blocked'; reason: FolderBlock };
