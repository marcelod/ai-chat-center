import { paths } from './paths.js';
import { readJson, writeJsonAtomic } from './fsAtomic.js';
import { normalizeWindowSize, type WindowSize } from '../shared/windowSize.js';
import { normalizeNetwork, type PhoneNetwork } from './lan.js';

export type Lang = 'en' | 'pt-BR';
export interface Config {
  language: Lang;
  /** The app may answer Claude Code's multiple-choice dialogs (/cc answers on|off). */
  answersFromApp: boolean;
  /** Opening the app in its own browser window (/cc window on|off). On unless `window off` saved false. */
  openWindow: boolean;
  /** The last size of the app window, reported by the app (PUT /api/window-size). Absent until then. */
  windowSize?: WindowSize;
  /**
   * The app may open a background session as a real terminal (/cc terminal on|off). On unless a saved false turns
   * it off (on by default since 0.9.2; a config saved before keeps its false). Never set by the app.
   */
  terminalMode: boolean;
  /**
   * The hub looks for a new plugin version once a day (/cc updates on|off). On unless a saved false turns it off;
   * AI_CHAT_CENTER_NO_UPDATE_CHECK=1 also turns it off (read by the hub, not saved here). Never set by the app.
   */
  checkUpdates: boolean;
  /**
   * Phone access on the local network (/cc phone on|off, spec 2026-12-13-phone-access). Off by default; turned on
   * only by /cc (never by the app); turned off by /cc or from the app on the computer.
   */
  phoneAccess: boolean;
  /** The network phone access was turned on in (its range, interface and router): on another one, phone access pauses. */
  phoneNetwork?: PhoneNetwork;
}

const LANGS: Lang[] = ['en', 'pt-BR'];

export async function loadConfig(): Promise<Config> {
  const c = await readJson<Partial<Config>>(paths().config);
  const language = LANGS.includes(c?.language as Lang) ? (c!.language as Lang) : 'en';
  const windowSize = normalizeWindowSize(c?.windowSize);
  const phoneNetwork = normalizeNetwork(c?.phoneNetwork) ?? undefined;
  return {
    language,
    answersFromApp: c?.answersFromApp === true,
    openWindow: c?.openWindow !== false,
    terminalMode: c?.terminalMode !== false,
    checkUpdates: c?.checkUpdates !== false,
    phoneAccess: c?.phoneAccess === true,
    ...(windowSize ? { windowSize } : {}),
    ...(phoneNetwork ? { phoneNetwork } : {}),
  };
}

export async function saveConfig(patch: Partial<Config>): Promise<Config> {
  const next = { ...(await loadConfig()), ...patch };
  await writeJsonAtomic(paths().config, next);
  return next;
}
