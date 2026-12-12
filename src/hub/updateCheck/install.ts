// PLACEHOLDER (front 3): replaced by front 1/2 at integration
import type { PluginInstall } from '../../shared/updateCheck.js';

export function hubInstall(_opts?: { pluginRoot?: string; configDir?: string; readFile?: (p: string) => string | undefined }): PluginInstall | null {
  return null;
}

export function installedVersion(_install: PluginInstall, _opts?: unknown): string | undefined {
  return undefined;
}
