import type { Provider } from './providerApi.js';
import type { LiveList } from './status.js';
import type { PluginUpdateResult, StoppedBackground } from '../shared/types.js';
import type { Registration } from '../core/registry.js';
import type { BgAction, NewSession, ResumeResult, StartResult } from './bgSessions.js';
import type { OpenTerminalResult, TerminalTarget } from './openTerminal.js';
import type { TerminalManager } from './terminal.js';
import type { HubUpdates } from './updateCheck/index.js';
import type { OsScheduler } from './scheduler/osScheduler.js';
import type { DraftModel } from './scheduler/draftChat.js';
import type { SideTerm, SideTimings } from './sideQuestion.js';
import type { ModeResult, ModeScreen } from './modeSwitch.js';
import type { PermissionTarget } from '../shared/permissionModes.js';
import type { PeerCheckOptions } from './peerUid.js';
import type { PluginLookup } from './pluginTemplates.js';

export interface HubOptions {
  provider: Provider;
  token: string;
  port: number;
  staticDir: string;
  /**
   * The CHANGELOG.md shipped with the hub (plugin/dist/CHANGELOG.md, next to the bundle), served to the app's
   * "What's new". Absent: no entries.
   */
  changelogFile?: string;
  pollMs?: number;
  /** For tests: how long a poll may take before the stream moves on (default 10 s). */
  pollTimeoutMs?: number;
  log?: (msg: string) => void;
  /** For tests: the clock of the window pings. */
  now?: () => number;
  /**
   * For tests: the pairing peer check (only the hub's own account may trade a pairing code, on Linux outside WSL):
   * the platform, WSL, the hub's uid and the /proc/net reader. Defaults: the real ones.
   */
  pairPeer?: PeerCheckOptions;
  /**
   * The new version notice (spec 2026-12-10-new-version-notice): the answer of the update check, the hub's install,
   * and the folder update. Given by main; absent (tests, a hub run by hand): no notice, and `POST /api/plugin-update`
   * answers 409 `no-install`.
   */
  updates?: HubUpdates;
  /**
   * For tests: where Settings → Plugin reads the `usage` state and the update check lock (default: the hub's Claude
   * config dir settings.json and process.env).
   */
  pluginOptions?: { settingsFile?: string; env?: Record<string, string | undefined> };
  /**
   * Scheduled tasks (spec 2026-12-12-scheduled-tasks). Absent: no scheduler and no schedule routes (tests that do not
   * ask for them never touch a system scheduler). main() passes the real system scheduler and wake script. The
   * scheduler's checks start only once the hub owns hub.json (startHub): a hub that defers to another never fires.
   */
  schedules?: {
    /** The system scheduler that wakes the hub (null: none). */
    osScheduler: () => Promise<OsScheduler | null>;
    /** Writes the wake script the system entries run. */
    writeWake: () => Promise<void>;
    /** The hub's IANA time zone (default: Intl's). */
    timezone?: () => string;
    /** "Configure with Claude": one model call per message (default: `claude -p` with no tools, see draftChat.ts). */
    draftModel?: DraftModel;
  };
  /** For tests: background sessions (spec 2026-11-24-background-sessions). Defaults: the real commands. */
  bg?: {
    /** The full path of `claude`, or null when it is nowhere (default: resolveClaude). Routes answer `claude-missing` without it. */
    claude?: () => string | null;
    listLive?: () => Promise<LiveList | null>;
    resume?: (reg: Registration) => Promise<ResumeResult>;
    type?: (id: string, text: string) => Promise<void>;
    start?: (s: NewSession) => Promise<StartResult>;
    /** Background sessions that no longer run (default: `claude agents --json --all`). */
    listStopped?: () => Promise<StoppedBackground[] | null>;
    /** Runs `claude stop|respawn|rm <bgId>` (default: manageBackground). */
    manage?: (action: BgAction, bgId: string, configDir: string | undefined) => Promise<ResumeResult>;
    /** The Update button: updates the plugin in a Claude config dir (default: updatePlugin). */
    updatePlugin?: (configDir: string | undefined) => Promise<PluginUpdateResult>;
    /** Opens the system terminal running `claude attach <bgId>` (default: openTerminal). */
    openTerminal?: (t: TerminalTarget) => Promise<OpenTerminalResult>;
    /** Whether a folder exists (default: stat). */
    folderExists?: (p: string) => Promise<boolean>;
    /** Whether a folder is in a git repository (default: isGitFolder, files only). */
    isGitFolder?: (p: string) => Promise<boolean>;
    platform?: NodeJS.Platform;
    /**
     * Typing a skill start template after the new session connects (backlog idea 32): how often to look and how long
     * to wait (defaults 2 s and 3 min), and the pause between looks.
     */
    templateWatch?: { intervalMs?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void> };
    /** The plugins enabled for a folder, for the start templates (default: `claude plugin list --json`, createPluginLookup). */
    listPlugins?: PluginLookup;
    /** The home folder the folder browser and a new session are limited to (default: os.homedir()). */
    home?: string;
    /** The raw screen of a background session, `claude logs <bgId>` (default: readScreen). */
    screen?: (bgId: string, configDir?: string) => Promise<string>;
    /**
     * Terminal mode (spec 2026-12-03-terminal-mode): the open `claude attach` terminals, or a factory given the
     * secrets to mask (default: a TerminalManager).
     */
    terminals?: TerminalManager | ((secrets: () => string[]) => TerminalManager);
    /** How often an open terminal rechecks terminal mode and the secrets to mask (default: TERMINAL_WATCH_MS). */
    terminalWatchMs?: number;
    /** The screen of a background session for a permission mode switch from chat mode (default: openAttachScreen). */
    modeScreen?: (bgId: string) => Promise<{ screen: ModeScreen; close: () => void }>;
    /** The screen and keys of a background session for a side question (default: openSideTerm), and its timings. */
    sideTerm?: (bgId: string) => Promise<SideTerm>;
    sideTimings?: SideTimings;
    /** The Shift+Tab loop of a permission mode switch (default: switchMode with its real timings). */
    switchMode?: (screen: ModeScreen, target: PermissionTarget) => Promise<ModeResult>;
  };
}
