// The folder of a scheduled task (spec 2026-12-12-scheduled-tasks): a real folder inside the home folder, never the
// home folder itself (Claude Code trusts it one interactive session at a time, so `claude --bg` always refuses it),
// and, as a hint for the form, whether Claude Code trusts it.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { configDirFor } from '../bgSessions.js';
import { FolderError, resolveHomeFolder } from '../folderBrowse.js';
import { ScheduleError } from './scheduler.js';

/** The real path of a schedule's folder; throws ScheduleError home-folder, folder-missing or folder-outside. */
export async function scheduleFolder(cwd: string, home: string = os.homedir()): Promise<string> {
  let real: string;
  try {
    real = await resolveHomeFolder(cwd, home);
  } catch (e) {
    if (e instanceof FolderError) throw new ScheduleError(e.code === 'outside' || e.code === 'invalid' ? 'folder-outside' : 'folder-missing');
    throw e;
  }
  let homeReal = path.resolve(home);
  try {
    homeReal = await fs.realpath(home);
  } catch {
    /* compared as given */
  }
  if (real === homeReal) throw new ScheduleError('home-folder');
  return real;
}

/** The biggest Claude Code global config read for the trust hint. */
const MAX_CONFIG_BYTES = 32 * 1024 * 1024;

/**
 * Whether Claude Code has accepted the trust dialog for `dir` or a folder above it (below the home folder):
 * `projects[<path>].hasTrustDialogAccepted` in `<configDir>/.claude.json`, or `~/.claude.json` for the default
 * config. Only that flag is read. False when unknown.
 */
export async function folderTrusted(dir: string, configDir: string | undefined, home: string = os.homedir()): Promise<boolean> {
  // A registration records the default ~/.claude too; Claude Code reads ~/.claude.json then (a ~/.claude/.claude.json
  // is a stale leftover), so only a different CLAUDE_CONFIG_DIR moves the file.
  const ownDir = configDirFor(configDir, home);
  const file = ownDir ? path.join(ownDir, '.claude.json') : path.join(home, '.claude.json');
  let projects: Record<string, { hasTrustDialogAccepted?: unknown }> | undefined;
  try {
    const st = await fs.stat(file);
    if (st.size > MAX_CONFIG_BYTES) return false;
    projects = (JSON.parse(await fs.readFile(file, 'utf8')) as { projects?: typeof projects }).projects;
  } catch {
    return false;
  }
  if (!projects || typeof projects !== 'object') return false;
  const top = path.resolve(home);
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (d === top) return false;
    if (projects[d]?.hasTrustDialogAccepted === true) return true;
    if (path.dirname(d) === d) return false;
  }
}
