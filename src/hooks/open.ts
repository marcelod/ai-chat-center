// What the "AI Chat Center" launcher icon runs (dist/open.mjs): starts the hub if it is not running and
// opens the app window, or leaves the one already open (it then shows nothing new). The window gets a
// one-time pairing code, never the token (see openWindow.ts).
import { ensureHub } from './ensureHub.js';
import { launchAppWindow } from './openWindow.js';
import { logLine } from '../core/logFile.js';

export interface OpenDeps {
  ensureHub?: (notice: (msg: string) => void) => Promise<string>;
  launch?: typeof launchAppWindow;
  log?: (msg: string) => void;
}

export async function openApp(deps: OpenDeps = {}): Promise<'opened' | 'tab' | 'reused' | 'no-display' | 'no-browser' | 'failed'> {
  const log = deps.log ?? launcherLog;
  try {
    const url = await (deps.ensureHub ?? ((notice) => ensureHub({ notice })))(log);
    const r = await (deps.launch ?? launchAppWindow)(url, { onError: log });
    if (r === false) {
      log('launcher: no browser found');
      return 'no-browser';
    }
    return r;
  } catch (e) {
    // Messages from ensureHub and launchAppWindow never carry the token.
    log(`launcher: ${e instanceof Error ? e.message : String(e)}`);
    return 'failed';
  }
}

function launcherLog(msg: string): void {
  logLine('launcher.log', msg);
}
