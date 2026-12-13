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
import type { LanAddress } from '../core/lan.js';
import type { Config } from '../core/config.js';
import type { PushSender } from './phone/webpush.js';
import type { Gateway } from '../core/gateway.js';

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
   * The new version notice (spec 2026-12-10-new-version-notice): the answer of the update check, the hub's install,
   * and the folder update. Given by main; absent (tests, a hub run by hand): no notice, and `POST /api/plugin-update`
   * answers 409 `no-install`.
   */
  updates?: HubUpdates;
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
  /**
   * Phone access on the local network (spec 2026-12-13-phone-access). Absent: none (tests that do not ask for it).
   * main() passes the fixed port; the listener opens only while `/cc phone on` is set. The rest is for tests.
   */
  phone?: {
    port: number;
    tlsDir?: string;
    devicesFile?: string;
    bindHost?: string;
    lan?: () => LanAddress[];
    /** The router of an interface (default: readGateway). */
    gateway?: (iface: string) => Promise<Gateway | null>;
    hostname?: () => string;
    readConfig?: () => Promise<Pick<Config, 'phoneAccess' | 'phoneNetwork'>>;
    saveConfig?: (patch: Partial<Pick<Config, 'phoneAccess' | 'phoneNetwork'>>) => Promise<unknown>;
    watchMs?: number;
    /** Web Push (round 3): how pushes are posted (default: HTTPS to the push service) and how often to look. */
    push?: { send?: PushSender; everyMs?: number };
  };
  /** For tests: background sessions (spec 2026-11-24-background-sessions). Defaults: the real commands. */
  bg?: {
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
  };
}
