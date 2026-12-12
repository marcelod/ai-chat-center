// PLACEHOLDER (front 3): replaced by front 1/2 at integration
import type { CheckResult, FolderInstall, FolderUpdateResult } from '../../shared/updateCheck.js';
import type { RunGit } from './git.js';

export async function checkFolder(_install: FolderInstall, _deps?: { runGit?: RunGit }): Promise<CheckResult> {
  return { ok: false, error: 'placeholder' };
}

export async function updateFolder(_install: FolderInstall, _deps?: { runGit?: RunGit }): Promise<FolderUpdateResult> {
  return { outcome: 'blocked', reason: 'fetch-failed' };
}
