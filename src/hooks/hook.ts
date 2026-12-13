// Manual probe (Claude Code, interactive, plugin loaded with --plugin-dir, haiku):
//  (a) UserPromptSubmit DOES fire for a plugin slash command.
//  (b) `prompt` is the literal typed text, NOT the expanded command body:
//      typing `/ai-chat-center-probe:cc` delivered prompt "/ai-chat-center-probe:cc".
//      Typing `/cc` + Enter also delivered "/ai-chat-center-probe:cc" (the autocomplete menu
//      completed it to the namespaced form first), so both forms must be accepted.
//  So no `cc-command` fallback is needed. Only `/cc` and `/ai-chat-center:cc` are valid.
//  (c) process.ppid inside a hook is NOT the claude process: Claude Code runs hooks via
//      `/bin/sh -c <command>`, so ppid is that short-lived shell and the claude process is its
//      parent (2 prompts in one session: ppid differed each time, grandparent was always the
//      same `claude --plugin-dir ...` pid). Hence the claude pid comes from `claude agents --json`
//      (resolveClaudePid) and is stored as Registration.pid (null when it cannot be resolved).
// Stop and SessionStart are not hooked synchronously: the asyncRewake waiter (`waiter.mjs stop`)
// clears waiting/busy when a turn ends, and `waiter.mjs start` handles /clear, /resume and fork.
// UserPromptSubmit also starts `waiter.mjs prompt` (asyncRewake), so a waiter exists during every turn,
// including one interrupted with Esc, which fires no Stop.
// notification_type values (code.claude.com/docs/en/hooks.md): permission_prompt, idle_prompt,
//  auth_success, auth_storage_failure, elicitation_dialog, elicitation_url_dialog,
//  elicitation_complete, elicitation_response, agent_needs_input, agent_completed, ...
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import { assertSessionId, paths } from '../core/paths.js';
import { errorText, logLine } from '../core/logFile.js';
import { DIR_MODE, ensureDir, readJson } from '../core/fsAtomic.js';
import { claudeConfigDir, codeStamp, getRegistration, isActive, markDisconnected, register, stampedByThisCode, updateRegistration } from '../core/registry.js';
import { clearWaiting, setWaiting } from '../core/waiting.js';
import { setBusy } from '../core/busy.js';
import { setEffort, setMode } from '../core/meta.js';
import { installStatusline, refreshWrapper, removeStatusline, type InstallResult, type RemoveResult } from './statusline.js';
import { readStatuslineState } from '../core/statuslineState.js';
import { clearTurnOrigin, promptOrigin, setTurnOrigin } from '../core/turn.js';
import { ensureHub } from './ensureHub.js';
import { hubUpgradeDue, runHubUpgrade, spawnUpgradeHelper } from './hubUpgrade.js';
import { loadConfig, saveConfig, type Lang } from '../core/config.js';
import { t } from '../core/i18n.js';
import { isCcCommand } from '../core/ccCommand.js';
import { readMarketplaceInstall, type MarketplaceInstall } from '../core/pluginInstall.js';

export { isCcCommand };
import { resolveClaudePid } from './claudePid.js';
import { parentClaudePid } from './parentClaude.js';
import { findBrowser, findDefaultOpener, hasDisplay, launchAppWindow, type DefaultOpener } from './openWindow.js';
import { installLauncher, removeLauncher } from './launcher.js';
import { currentLan, identified, networkOf, phonePort, type Interfaces } from '../core/lan.js';
import { readGateway, type Gateway } from '../core/gateway.js';

export type HookEvent = 'prompt-submit' | 'notification';
export type HookInput = {
  session_id: string;
  transcript_path: string;
  cwd: string;
  prompt?: string;
  source?: string;
  notification_type?: string;
  message?: string;
  effort?: { level?: unknown };
  permission_mode?: unknown;
};
export interface HookContext {
  /** Returns the hub URL; `notice` receives lines for the user (an older hub that could not be stopped). */
  ensureHub: (notice?: (msg: string) => void) => Promise<string>;
  /** Resolves the claude process pid of a session, or null. Default: resolveClaudePid. */
  resolvePid?: (sessionId: string) => Promise<number | null>;
  /** The claude process from the hook's parent, or null. Default: parentClaudePid (src/hooks/parentClaude.ts). */
  parentClaudePid?: () => number | null;
  /** Path of a Chrome, Chromium or Edge binary, or null. Default: findBrowser (src/hooks/openWindow.ts). */
  findBrowser?: () => string | null;
  /** The default-browser command used without Chrome, Chromium or Edge. Default: findDefaultOpener. */
  findDefaultOpener?: () => DefaultOpener | null;
  /** For tests: the network interfaces `/cc phone on` reads. Default: os.networkInterfaces(). */
  networkInterfaces?: () => Interfaces;
  /** For tests: the router of an interface `/cc phone on` saves with the network. Default: readGateway. */
  readGateway?: (iface: string) => Promise<Gateway | null>;
  /** For tests: the platform the /cc tips are for. Default: process.platform. */
  platform?: NodeJS.Platform;
  /** For tests: the environment that tells whether a window can show (hasDisplay). Default: process.env. */
  env?: Record<string, string | undefined>;
  /** For tests: the pair-code request and the browser launch. Default: global fetch, child_process.spawn. */
  fetch?: typeof fetch;
  spawn?: typeof import('node:child_process').spawn;
  /** The launcher icon (src/hooks/launcher.ts). Absent (tests): no launcher is written or removed. */
  launcher?: { install(comment: string): boolean; remove(): void };
  /** The status line wrapper of `/cc usage on|off` (src/hooks/statusline.ts). Absent (tests): settings.json untouched. */
  statusline?: { install(): Promise<InstallResult>; remove(): Promise<RemoveResult>; refresh(): Promise<void> };
  /**
   * Hub swap without /cc: a quick check (file reads) that starts a detached helper when the hub is older than
   * this plugin (src/hooks/hubUpgrade.ts). Never awaited work. Absent (tests): nothing is checked.
   */
  upgradeHub?: () => void;
  /** For tests: the Node.js version the hook runs on. Default: process.versions.node. */
  nodeVersion?: string;
  /**
   * How the plugin is installed in this session's Claude config dir (src/core/pluginInstall.ts), for the /cc
   * reminder to turn on automatic updates. Absent (tests): nothing is read.
   */
  marketplaceInstall?: () => Promise<MarketplaceInstall | null>;
}
export interface HookResult {
  stdout?: string;
  exitCode: 0;
}

const MAX_PREVIOUS_KEYS = 20;

export const UNKNOWN_ARG = 'AI Chat Center: unknown argument. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on, /ai-chat-center:cc updates off, /ai-chat-center:cc phone on or /ai-chat-center:cc phone off.';
export const WINDOW_ON = 'AI Chat Center: opening the app in its own window is ON';
export const WINDOW_OFF = 'AI Chat Center: opening the app in its own window is OFF';
export const USAGE_ON = 'AI Chat Center: showing the 5-hour usage in the app is ON';
export const USAGE_OFF = 'AI Chat Center: showing the 5-hour usage in the app is OFF';
export const USAGE_FAILED = 'AI Chat Center: the status line could not be changed';
export const ANSWERS_ON = 'AI Chat Center: answering questions from the app is ON';
export const ANSWERS_OFF = 'AI Chat Center: answering questions from the app is OFF';
export const TERMINAL_ON = 'AI Chat Center: terminal mode in the app is ON';
export const TERMINAL_OFF = 'AI Chat Center: terminal mode in the app is OFF';
export const UPDATES_ON = 'AI Chat Center: looking for a new version once a day is ON';
export const UPDATES_OFF = 'AI Chat Center: looking for a new version once a day is OFF';
export const PHONE_ON = 'AI Chat Center: phone access on the local network is ON';
export const PHONE_OFF = 'AI Chat Center: phone access on the local network is OFF';
export const PHONE_NO_NETWORK = 'AI Chat Center: phone access was not turned on (no local network)';
export const CONNECTED = 'AI Chat Center: connected';
export const NODE_TOO_OLD = 'AI Chat Center: Node.js is too old';
/** The oldest Node.js major the plugin supports (the bundles are built for node18). */
export const MIN_NODE_MAJOR = 18;

/** True for a Node.js version older than MIN_NODE_MAJOR (an unreadable version is not judged). */
export function nodeTooOld(version: string): boolean {
  const major = Number(/^v?(\d+)\./.exec(version)?.[1]);
  return Number.isInteger(major) && major < MIN_NODE_MAJOR;
}
export const PID_UNKNOWN =
  'AI Chat Center: could not identify the Claude process; closing the terminal will be detected by the hub.';

const output = (context: string, systemMessage?: string): HookResult => ({
  exitCode: 0,
  stdout: JSON.stringify({
    ...(systemMessage ? { systemMessage } : {}),
    hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context },
  }),
});

async function tightenHome(): Promise<void> {
  try {
    await ensureDir(paths().home);
    await fs.promises.chmod(paths().home, DIR_MODE);
  } catch {
    /* best effort (no-op on Windows) */
  }
}

async function connect(input: HookInput, resolve: (sid: string) => Promise<number | null>, ctx: HookContext) {
  const sid = input.session_id;
  const prev = await getRegistration(sid);
  const keep = prev && isActive(prev);
  await tightenHome();
  // Not listed by `claude agents`: the hook's parent, when it is the claude process (exec-form hooks).
  const pid = (await resolve(sid)) ?? (ctx.parentClaudePid ?? parentClaudePid)();
  const previousKeys = [...(prev?.previousKeys ?? []), ...(prev?.key && !keep ? [prev.key] : [])].slice(-MAX_PREVIOUS_KEYS);
  const reg = await register({
    sessionId: sid,
    transcriptPath: input.transcript_path,
    cwd: input.cwd,
    pid,
    configDir: claudeConfigDir(),
    ...codeStamp(),
    // The key stays while the connection is active; a reactivation gets a new one.
    key: keep && prev.key ? prev.key : crypto.randomBytes(16).toString('hex'),
    ...(previousKeys.length ? { previousKeys } : {}),
    // Re-running /cc on an active session keeps its original connectedAt.
    ...(keep ? { connectedAt: prev.connectedAt } : {}),
  });
  // The /cc turn itself is running: a fresh marker (any older one belonged to an earlier turn) so the app
  // shows it busy (the hub needs `claude agents` busy AND the marker) and no app message is injected
  // mid-turn. Written now, before the turn's Stop waiter is spawned: that waiter clears it (clearBusyIfOlder).
  await setBusy(sid);
  await clearWaiting(sid);
  await clearTurnOrigin(sid);
  // A question left by a hook killed without cleanup would keep the session waiting in the app.
  await fs.promises.rm(paths().questionsDir(sid), { recursive: true, force: true });
  const { language, openWindow } = await loadConfig();
  const statuslineUnsigned = await refreshStatusline(ctx);
  // The token URL is shown to the user only (systemMessage). The model gets the key and a status
  // line: the token must not end up in the model context or be repeated in its reply.
  let status: string;
  let shown: string;
  const notices: string[] = [];
  const notice = (m: string) => {
    notices.push(m);
    logError(m);
  };
  try {
    const url = await ctx.ensureHub(notice);
    shown = t(language, 'hook.ready', { url });
    status = CONNECTED;
    if (openWindow) {
      // The plugin folder and the Node path change with updates: keep the launcher pointing at this copy.
      refreshLauncher(ctx, language);
      const opened = await openWindowQuietly(url, ctx, sid);
      // Safari (or another default browser) got an ordinary tab: say how to get the app in its own window.
      if (opened === 'tab' && (ctx.platform ?? process.platform) === 'darwin') shown += `\n${t(language, 'hook.tabMacTip')}`;
      if (opened === 'no-display') shown += `\n${t(language, 'hook.noDisplay')}`;
    }
  } catch (e) {
    // Keep the registration: the hub will show the session once it is up.
    logError(e);
    const log = path.join(paths().logDir, 'hook.log');
    status = `AI Chat Center: the hub failed to start. See ${log}`;
    shown = t(language, 'hook.hubFailed', { log });
  }
  // Shown to the user only: the status line they had stopped showing until `usage on` signs its record.
  if (statuslineUnsigned) shown += `\n${t(language, 'hook.statuslineUnsigned')}`;
  // Shown to the user only: installed from GitHub with automatic updates off, each new version needs /plugin.
  // A folder install, or a record that cannot be read, says nothing.
  const install = await ctx.marketplaceInstall?.().catch(() => null);
  if (install?.kind === 'remote' && !install.autoUpdate) shown += `\n${t(language, 'hook.autoUpdateOff')}`;
  const lines = [status, `AI Chat Center key: ${reg.key}`, ...notices];
  if (pid === null) lines.push(PID_UNKNOWN);
  return output(lines.join('\n'), [shown, ...notices].join('\n'));
}

/** Writes or refreshes the launcher icon; true when there is one (Linux, Windows, macOS). Never fails the hook. */
/** `/cc usage on|off`: points the status line at the wrapper, or puts the user's back. */
async function usageCommand(on: boolean, ctx: HookContext): Promise<HookResult> {
  const { language } = await loadConfig();
  try {
    if (on) {
      const r = await (ctx.statusline?.install() ?? Promise.resolve<InstallResult>('installed'));
      if (r === 'failed') throw new Error('status line install failed');
      if (r === 'resigned') {
        // The user sees the command that the wrapper will run from now on, and can undo with usage off.
        const cmd = (await readStatuslineState())?.original?.command;
        const shown = typeof cmd === 'string' && cmd.trim() ? cmd : t(language, 'hook.statuslineNone');
        return output(USAGE_ON, t(language, 'hook.usageResigned', { cmd: shown }));
      }
      return output(USAGE_ON, t(language, 'hook.usageOn'));
    }
    const r = await (ctx.statusline?.remove() ?? Promise.resolve<RemoveResult>('restored'));
    return output(USAGE_OFF, t(language, r === 'changed-since' ? 'hook.usageOffChanged' : 'hook.usageOff'));
  } catch (e) {
    logError(e);
    const log = path.join(paths().logDir, 'hook.log');
    return output(`${USAGE_FAILED}. See ${log}`, t(language, 'hook.usageFailed', { log }));
  }
}

/** While `usage on` is set, every /cc copies the wrapper of this plugin version to its stable path. */
async function refreshStatusline(ctx: HookContext): Promise<boolean> {
  try {
    const state = await readStatuslineState();
    if (!ctx.statusline || !state) return false;
    await ctx.statusline.refresh();
    // A record from before 0.6.13 has no signature, and the wrapper no longer runs an unsigned one. It is not
    // signed here: anything that wrote the file would then get it signed by the next /cc. `usage on` signs it,
    // showing the command, when the user asks.
    return !state.signed;
  } catch (e) {
    logError(e);
    return false;
  }
}

function refreshLauncher(ctx: HookContext, language: Lang): boolean {
  try {
    return ctx.launcher?.install(t(language, 'hook.launcherComment')) ?? false;
  } catch (e) {
    logError(e);
    return false;
  }
}

/** Opens the app window (spec 2026-11-23-app-window); never fails or delays the /cc reply beyond a short timeout. */
const windowCanShow = (ctx: HookContext) => hasDisplay(ctx.platform ?? process.platform, ctx.env ?? process.env);

async function openWindowQuietly(url: string, ctx: HookContext, sid: string): Promise<'opened' | 'tab' | 'reused' | 'no-display' | false> {
  try {
    return await launchAppWindow(url, {
      display: windowCanShow(ctx),
      findBrowser: ctx.findBrowser ?? (() => findBrowser()),
      findDefaultOpener: ctx.findDefaultOpener ?? (() => findDefaultOpener()),
      ...(ctx.fetch ? { fetch: ctx.fetch } : {}),
      ...(ctx.spawn ? { spawn: ctx.spawn } : {}),
      onError: (msg) => logError(msg),
    }, sid);
  } catch (e) {
    // Messages from launchAppWindow never carry the token; log the message only (no stack, no url).
    logError(e instanceof Error ? e.message : String(e));
    return false;
  }
}

/**
 * `/cc phone on|off` (spec 2026-12-13-phone-access). On: saved with the network the computer is in now (on another
 * network phone access pauses); the hub opens the phone port within seconds. The reply never carries a code, a QR or
 * a link: pairing happens in ⚙ → Phone of the app on this computer.
 */
async function phoneCommand(on: boolean, ctx: HookContext): Promise<HookResult> {
  if (!on) {
    const { language } = await saveConfig({ phoneAccess: false });
    return output(PHONE_OFF, t(language, 'hook.phoneOff'));
  }
  const lan = currentLan(ctx.networkInterfaces?.());
  if (!lan) return output(PHONE_NO_NETWORK, t((await loadConfig()).language, 'hook.phoneNoNetwork'));
  // The router too: the range alone matches many networks (a café on 192.168.1.0/24 too).
  const network = networkOf(lan, await (ctx.readGateway ?? ((i: string) => readGateway(i)))(lan.iface).catch(() => null));
  const { language } = await saveConfig({ phoneAccess: true, phoneNetwork: network });
  const devices = await readJson<{ devices?: unknown[] }>(paths().devicesFile);
  const n = Array.isArray(devices?.devices) ? devices!.devices.length : 0;
  const port = String(phonePort());
  let msg = t(language, 'hook.phoneOn', { port, network: network.cidr, devices: String(n) });
  if (!identified(network)) msg += `\n${t(language, 'hook.phoneNoGateway')}`;
  if ((ctx.platform ?? process.platform) === 'win32') msg += `\n${t(language, 'hook.phoneWindows')}`;
  return output(`${PHONE_ON} (port ${port})`, msg);
}

export async function handleHook(event: HookEvent, input: HookInput, ctx: HookContext): Promise<HookResult> {
  const nothing: HookResult = { exitCode: 0 };
  const sid = input?.session_id;
  const resolve = ctx.resolvePid ?? ((id: string) => resolveClaudePid(id));
  try {
    assertSessionId(sid);
  } catch {
    return nothing;
  }

  if (event === 'prompt-submit') {
    const cmd = isCcCommand(input.prompt);
    const nodeVersion = ctx.nodeVersion ?? process.versions.node;
    if (cmd !== null && cmd !== 'off' && nodeTooOld(nodeVersion)) {
      // Nothing else is attempted: the hub and the waiter need a supported Node.js too. `/cc off` still disconnects.
      const version = nodeVersion.slice(0, 32);
      return output(`${NODE_TOO_OLD} (${version})`, t((await loadConfig()).language, 'hook.nodeTooOld', { version }));
    }
    if (cmd === 'unknown') return output(UNKNOWN_ARG, t((await loadConfig()).language, 'hook.unknownArg'));
    let answersResult: HookResult | undefined;
    if (cmd === 'window-on' || cmd === 'window-off') {
      const on = cmd === 'window-on';
      const { language } = await saveConfig({ openWindow: on });
      const find = ctx.findBrowser ?? (() => findBrowser());
      const browser = on ? find() : null;
      const opener = on && browser === null ? (ctx.findDefaultOpener ?? (() => findDefaultOpener()))() : null;
      let note = '';
      if (on && browser === null) note = `\n${t(language, opener ? 'hook.windowDefaultBrowser' : 'hook.windowNoBrowser')}`;
      if (on && (browser !== null || opener !== null) && !windowCanShow(ctx)) note += `\n${t(language, 'hook.noDisplay')}`;
      if (on && (browser !== null || opener !== null) && refreshLauncher(ctx, language)) note += `\n${t(language, 'hook.windowLauncher')}`;
      if (!on) {
        try {
          ctx.launcher?.remove();
        } catch (e) {
          logError(e);
        }
      }
      answersResult = output(on ? WINDOW_ON : WINDOW_OFF, t(language, on ? 'hook.windowOn' : 'hook.windowOff') + note);
    }
    if (cmd === 'answers-on' || cmd === 'answers-off') {
      const on = cmd === 'answers-on';
      const { language } = await saveConfig({ answersFromApp: on });
      answersResult = output(on ? ANSWERS_ON : ANSWERS_OFF, t(language, on ? 'hook.answersOn' : 'hook.answersOff'));
    }
    if (cmd === 'terminal-on' || cmd === 'terminal-off') {
      const on = cmd === 'terminal-on';
      const { language } = await saveConfig({ terminalMode: on });
      answersResult = output(on ? TERMINAL_ON : TERMINAL_OFF, t(language, on ? 'hook.terminalOn' : 'hook.terminalOff'));
    }
    if (cmd === 'updates-on' || cmd === 'updates-off') {
      // Read by the hub at its next tick: off stops the requests to GitHub or the plugin folder's remote.
      const on = cmd === 'updates-on';
      const { language } = await saveConfig({ checkUpdates: on });
      answersResult = output(on ? UPDATES_ON : UPDATES_OFF, t(language, on ? 'hook.updatesOn' : 'hook.updatesOff'));
    }
    if (cmd === 'usage-on' || cmd === 'usage-off') answersResult = await usageCommand(cmd === 'usage-on', ctx);
    if (cmd === 'phone-on' || cmd === 'phone-off') answersResult = await phoneCommand(cmd === 'phone-on', ctx);
    if (cmd === 'on') return connect(input, resolve, ctx);
    // `/cc answers on|off` and `/cc window on|off` are typed turns too: they get the same bookkeeping as any other prompt.
    const reg = await getRegistration(sid);
    if (!reg) return answersResult ?? nothing;
    if (cmd === 'off') await markDisconnected(sid, 'off');
    else if (isActive(reg)) {
      try {
        ctx.upgradeHub?.();
      } catch (e) {
        logError(e);
      }
      // This session runs this code now (restarted after a plugin update): the hub may send to it again.
      if (!stampedByThisCode(reg)) await updateRegistration(sid, codeStamp(), { ifConnectedAt: reg.connectedAt });
      await clearWaiting(sid);
      // A turn starts (typed, or woken by a delivery): the waiter must not inject app messages until it ends.
      await setBusy(sid);
      await setTurnOrigin(sid, promptOrigin(input.prompt, reg.key));
      const level = input.effort?.level;
      if (typeof level === 'string') {
        try {
          await setEffort(sid, level);
        } catch (e) {
          logError(e); // display-only data: never break the prompt hook
        }
      }
      await recordMode(sid, input.permission_mode);
    }
    return answersResult ?? nothing;
  }

  if (event === 'notification') {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) return nothing;
    await recordMode(sid, input.permission_mode);
    const type = input.notification_type;
    // idle_prompt is ignored: it fires after any idle period, not when Claude asks something.
    if (type === 'permission_prompt') await setWaiting(sid, 'permission');
    else if (type === 'elicitation_dialog' || type === 'elicitation_url_dialog' || type === 'agent_needs_input')
      await setWaiting(sid, 'input');
  }
  return nothing;
}

/** Display-only: a failure is logged, never breaks the hook. */
async function recordMode(sid: string, mode: unknown): Promise<void> {
  if (typeof mode !== 'string') return;
  try {
    await setMode(sid, mode);
  } catch (e) {
    logError(e);
  }
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function logError(e: unknown): void {
  logLine('hook.log', errorText(e));
}

/** dist/statusline.mjs, next to this bundle (dist/hook.mjs). */
const wrapperSource = () => path.join(path.dirname(fileURLToPath(import.meta.url)), 'statusline.mjs');

export async function main(): Promise<void> {
  let result: HookResult = { exitCode: 0 };
  try {
    const event = process.argv[2] as HookEvent | 'hub-upgrade';
    if (event === 'hub-upgrade') {
      // The detached helper started by upgradeHub below: its output goes nowhere, its notes go to the log.
      await runHubUpgrade({ log: logError });
      return;
    }
    if (event !== 'prompt-submit' && event !== 'notification') return;
    const input = JSON.parse(await readStdin()) as HookInput;
    result = await handleHook(event, input, {
      ensureHub: (notice) => ensureHub({ notice }),
      marketplaceInstall: () => readMarketplaceInstall(claudeConfigDir()),
      upgradeHub: () => {
        if (hubUpgradeDue()) spawnUpgradeHelper(logError);
      },
      launcher: { install: (comment) => installLauncher({ comment }), remove: () => removeLauncher() },
      statusline: {
        install: () => installStatusline({ source: wrapperSource() }),
        remove: () => removeStatusline({}),
        refresh: () => refreshWrapper({ source: wrapperSource() }),
      },
    });
  } catch (e) {
    logError(e);
  }
  if (result.stdout) process.stdout.write(result.stdout, () => process.exit(0));
  else process.exitCode = 0;
}
