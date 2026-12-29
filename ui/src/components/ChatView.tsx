import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ChatEvent, PluginUpdateResponse, SessionView, Usage } from '@shared/types';
import { formatTime, initials } from '../format';
import { avatarStyle } from './backgrounds';
import { useLang, useT } from '../i18n';
import type { PendingMessage } from '../useLiveSessions';
import { ActionsGroup } from './ActionsGroup';
import { QuestionCard } from './QuestionCard';
import { Composer } from './Composer';
import { CopyCommand } from './CopyCommand';
import { BackIcon, BranchIcon, ChatModeIcon, ChevronIcon, CloseIcon, SearchIcon, SideQuestionIcon, TerminalModeIcon, WarningIcon } from './icons';
import { ModeMenu, type ModeBlock } from './ModeMenu';
import type { PermissionTarget } from '@shared/permissionModes';
import { lastReplyAsksForTerminal } from '../terminalAsk';
import { useAskColdResume, useTerminalMode } from '../prefs';

// Terminal mode (spec 2026-12-03-terminal-mode): xterm.js is fetched only when a conversation enters it.
const TerminalView = lazy(() => import('./TerminalView'));
import { eventHits, useDebounced, useFindInChat } from '../useFindInChat';
import { MIN_QUERY } from '@shared/search';
import { compareVersions } from '@shared/version';
import { ChatMenu } from './ChatMenu';
import type { BackgroundPreset } from '@shared/background';
import { BackgroundPicker } from './BackgroundPicker';
import { ChatBackground } from './ChatBackground';
import { useCommandProgress } from '../useCommandProgress';
import { sentHistory } from '../useMessageHistory';
import { RoleInfo } from './RoleTag';
import { SessionControls } from './SessionControls';
import { ContextMeter, contextPct, formatTokens } from './ContextMeter';
import { ColdCacheDialog } from './ColdCacheDialog';
import { UpdateStatusPanel, useUpdateRunner } from './PluginUpdate';
import { sessionState } from '../overview';
import { SidePanel, type PanelApi, type PanelItem } from './SidePanel';
import { EMPTY_TREE, FileTree, type TreeState } from './FileTree';
import { lastUserMessageAt, SubagentList, SubagentTranscript } from './SubagentsPanel';
import { ScreenView } from './ScreenPanel';
import { SideQuestionCard, SideQuestionList } from './SideQuestions';
import { useSideQuestions, type SideApi } from '../useSideQuestions';
import { joinText, loadDraft, saveDraft } from '../drafts';
import { FileLinksProvider, useExistingFiles, type FileLinks } from '../fileLinks';
import { useQueueEdit, type QueueActions } from '../useQueueEdit';
import { AgentBubble, RecapCard, AssistantBubble, ToAgentBubble, FailedBubble, QueuedBubble, UserBubble } from './MessageBubble';

type Props = {
  /** Version of the hub (the app); a session whose plugin differs is flagged in the header. */
  hubVersion?: string;
  /** Opens the conversation search with this text (a hit picked in the list search). */
  initialSearch?: string;
  session: SessionView;
  /** The account's usage, for the desk background's piggy bank. */
  usage?: Usage;
  events: ChatEvent[];
  pending: PendingMessage[];
  loading: boolean;
  /** The conversation could not be read from the hub: an error line with "Try again" (onReload). */
  loadFailed?: boolean;
  onReload?: () => void;
  /** `now` (spec 2026-12-02-send-now): Ctrl/⌘+Enter, delivered into the running turn. */
  onSend: (text: string, opts?: { now?: boolean }) => Promise<void>;
  /** Uploads a file attached in the composer (see Composer). */
  onUpload?: (file: File) => Promise<string>;
  onRetry?: (id: string) => void;
  /** Edit and cancel of a queued message (spec 2026-12-01-queue-edit); absent: the queued bubbles have no buttons. */
  onQueue?: QueueActions;
  answersFromApp?: boolean;
  onAnswer?: (toolUseId: string, answers: Record<string, string>) => Promise<void>;
  onRelease?: (toolUseId: string) => Promise<void>;
  onRename?: (name: string) => Promise<{ name: string } | void>;
  /** Removes the session from the app (⋮ menu); rejects when the hub refused. */
  onRemove?: () => Promise<void>;
  /** Pins/unpins the conversation (⋮ menu). */
  onPin?: (pinned: boolean) => Promise<void>;
  /** Disconnects the session from the app, keeping it listed (⋮ menu; only for an active session). */
  onDisconnect?: () => Promise<void>;
  /** Background of the conversation (⋮ menu → Background); absent: no Background item. */
  onSetBackground?: (bg: BackgroundPreset | null) => Promise<void>;
  onUploadBackground?: (file: File) => Promise<void>;
  /** Fetches the background image (with the token) when the background is an image. */
  onLoadBackgroundImage?: () => Promise<Blob>;
  /** Resumes an ended session in the background (spec 2026-11-24-background-sessions); rejects with ApiError. */
  onResume?: () => Promise<void>;
  /** Opens another conversation of the list: where this one continued after a Resume, or where it came from. */
  onOpenSession?: (sid: string) => void;
  /** The name the list shows for a session (undefined: not in the list), for those continuation notices. */
  nameOf?: (sid: string) => string | undefined;
  /** Types a slash command into a background session; rejects with ApiError (409 busy, 501 Windows). */
  /** Resolves to when the hub started typing the command, if it said (see useCommandProgress). */
  onCommand?: (text: string) => Promise<string | void>;
  /** Opens the system terminal on a background session (`claude attach`); rejects with ApiError. */
  onOpenTerminal?: () => Promise<void>;
  /**
   * Switches the permission mode (spec 2026-12-15-permission-mode) and resolves to the mode read on screen;
   * `ticket`: through the open terminal (terminal mode). Absent: the mode is only shown (a hub on Windows).
   */
  onSwitchMode?: (mode: PermissionTarget, ticket?: string) => Promise<string>;
  /** The Update button where the session's plugin is older than the hub (backlog idea 29). */
  onUpdatePlugin?: () => Promise<PluginUpdateResponse>;
  /** Terminal mode is on in the hub (`/cc terminal on`) and the platform has it: the Chat/Terminal toggle shows. */
  terminalAvailable?: boolean;
  /** `claude stop` on a running background session (⋮ menu, after a confirmation); rejects with ApiError. */
  onStop?: () => Promise<void>;
  /** `claude respawn` on a running background session (⋮ menu); rejects with ApiError. */
  onRespawn?: () => Promise<void>;
  /** `claude rm` on a running background session, also out of the app (⋮ menu, after a confirmation). */
  onRmBackground?: () => Promise<void>;
  /** Exports the whole conversation (⋮ menu); `name` is the name shown in the header. Rejects when it failed. */
  onExport?: (format: 'md' | 'pdf', name: string) => Promise<void>;
  /** The side panel's loaders for this session (spec 2026-11-26-side-panel); absent: no panel, no file links. */
  panel?: PanelApi;
  /** The session's side questions (`/btw`); absent: `/btw` is a command like any other. */
  sides?: SideApi;
  /** For tests: the clock of the subagent times. */
  now?: () => number;
  onBack: () => void;
  /**
   * Where the focus goes once the conversation shows (spec 2026-12-02-overview-panel): `reply` to the control that
   * answers it (the question, "Open in a terminal" for a permission, the message field), `view` to the
   * conversation itself. `n` makes each request new.
   */
  focusRequest?: { kind: 'reply' | 'view'; n: number };
  /**
   * Side-by-side conversations: false in the half that is not the active one, whose window-wide keys (Escape on
   * the side panel) are left to the active half. Default true.
   */
  active?: boolean;
  /** Closes this half of two conversations side by side (an X at the end of the header); absent: no X. */
  onCloseSide?: () => void;
};

const NEAR_BOTTOM = 80;

/**
 * A long conversation renders only its last WINDOW events; "Load earlier" adds PAGE more at a time, and the
 * search in the conversation renders the part that has an occurrence (spec 2026-12-01-perf-long-chat): the
 * rendered part grows up to MAX_SPAN events, then moves to the occurrence (with "Go to the latest" below).
 */
export const WINDOW = 200;
export const PAGE = 200;
export const MAX_SPAN = 2 * WINDOW;
/** Wait between keystrokes before the search in the conversation runs. */
export const SEARCH_DEBOUNCE_MS = 200;

const NOTICE_KEY = {
  connected: 'ui.chat.connectedAt',
  disconnected: 'ui.chat.disconnectedAt',
  compacted: 'ui.chat.compacted',
} as const;


function InfoPart({ label, value, icon, cls }: { label: string; value: string; icon?: ReactNode; cls: string }) {
  return (
    <span title={label} aria-label={`${label}: ${value}`} className={`inline-flex min-w-0 items-center gap-1 truncate ${cls}`}>
      <span aria-hidden="true" className="hidden md:inline">
        {'· '}
      </span>
      {icon}
      <span className="min-w-0 truncate">{value}</span>
    </span>
  );
}

/**
 * The session's plugin version, discreet (Claude Code's is in its title). Flagged when it differs from the hub's,
 * with the fix for whichever side is older: the session (reload the plugin) or the hub (run /cc anywhere). An
 * older session also gets the Update button (`onUpdate`, backlog idea 29), with its progress and result above.
 */
function VersionInfo({ session, hubVersion, onUpdate }: { session: SessionView; hubVersion?: string; onUpdate?: () => Promise<PluginUpdateResponse> }) {
  const t = useT();
  const { pluginVersion, claudeVersion } = session;
  const update = useUpdateRunner(onUpdate, session.sessionId);
  const order = pluginVersion && hubVersion ? compareVersions(pluginVersion, hubVersion) : 0;
  // Shown only when it differs from the hub's (design round 0.11.0): the same version says nothing worth the room;
  // the hub's own version is in Settings → About. An update in progress keeps its panel.
  if (!pluginVersion || (order === 0 && !update.state)) return null;
  const stale = order < 0;
  const hubOld = order > 0;
  const hint = stale ? t('ui.chat.versionOld') : hubOld ? t('ui.chat.versionHubOld') : '';
  const claude = claudeVersion ? ` · ${t('ui.chat.claudeVersionValue', { v: claudeVersion })}` : '';
  return (
    <>
      <span
        data-testid="version-info"
        data-stale={stale ? 'true' : undefined}
        data-hub-old={hubOld ? 'true' : undefined}
        title={(hint || t('ui.chat.pluginVersion')) + claude}
        className={`shrink-0 whitespace-nowrap text-[11px] ${stale ? 'font-semibold text-waiting-text' : 'text-muted'}`}
      >
        {t('ui.chat.pluginVersionValue', { v: pluginVersion })}
        {hint && <span aria-hidden="true"> ↻</span>}
        <span className="sr-only">{hint ? ` · ${hint}` : ''}{claude}</span>
      </span>
      {stale && onUpdate && (
        <button
          type="button"
          data-testid="plugin-update"
          onClick={() => void update.run()}
          disabled={update.running}
          title={t('ui.chat.update.buttonTitle')}
          className="inline-flex h-6 shrink-0 items-center rounded-full border border-banner-border bg-banner-bg px-2 text-[11px] font-semibold text-waiting-text disabled:opacity-60"
        >
          {t('ui.chat.update.button')}
        </button>
      )}
      {update.state && <UpdateStatusPanel state={update.state} onDismiss={update.dismiss} placement="session-bar" />}
    </>
  );
}

/** Under the message field, right of the keyboard hint: context use, model and effort chip, permission mode, plugin version. */
function SessionBar({
  session,
  hubVersion,
  runCommand,
  onUpdatePlugin,
  onSwitchMode,
  onSwitching,
}: {
  session: SessionView;
  hubVersion?: string;
  runCommand?: (line: string) => Promise<void>;
  onUpdatePlugin?: () => Promise<PluginUpdateResponse>;
  onSwitchMode?: (mode: PermissionTarget) => Promise<string>;
  onSwitching?: (on: boolean) => void;
}) {
  const t = useT();
  const live = session.state !== 'disconnected';
  return (
    <div data-testid="session-bar" className="relative flex min-w-0 items-center justify-end gap-1.5">
      {live && session.context && <ContextMeter context={session.context} model={session.model} />}
      {live && session.bgId && runCommand && (
        <SessionControls key={session.sessionId} onCommand={runCommand} working={session.state !== 'idle'} model={session.model} effort={session.effort} />
      )}
      {live && !session.bgId && <SessionControls onCommand={async () => {}} working={false} unavailable model={session.model} effort={session.effort} />}
      {/* A background session the app cannot type into (the hub runs on Windows). */}
      {live && session.bgId && !runCommand && (
        <SessionControls onCommand={async () => {}} working={false} unavailable unavailableHint="ui.chat.controlsWindows" model={session.model} effort={session.effort} />
      )}
      {(session.mode || (live && session.bgId && onSwitchMode)) && (
        <ModeMenu
          key={`mode-${session.sessionId}`}
          mode={session.mode}
          where="chat"
          onSwitch={live && session.bgId ? onSwitchMode : undefined}
          block={modeBlock(session, Boolean(onSwitchMode))}
          onSwitching={onSwitching}
        />
      )}
      <VersionInfo session={session} hubVersion={hubVersion} onUpdate={live ? onUpdatePlugin : undefined} />
    </div>
  );
}

/** Why the permission mode menu cannot switch now: a window session, a hub on Windows, a turn running. */
function modeBlock(session: SessionView, canSwitch: boolean): ModeBlock {
  if (session.state === 'disconnected') return null;
  if (!session.bgId) return 'window';
  if (!canSwitch) return 'windows';
  return session.state === 'idle' ? null : 'busy';
}

/** The session state; a button that opens the subagents in the side panel when `onOpen` is given. */
function StatusPill({ state, asking, agents = 0, continued = false, onOpen }: { state: SessionView['state']; asking: boolean; agents?: number; continued?: boolean; onOpen?: () => void }) {
  const t = useT();
  // The turn ended but subagents still work: a state of its own, never "working" (spec 2026-11-26-side-panel).
  const agentsOnly = state === 'idle' && agents > 0;
  const label = asking
    ? t('ui.question.waiting')
    : agentsOnly
      ? t('ui.status.agents', { n: agents })
      : continued && state === 'disconnected'
        ? t('ui.status.continued')
        : t(`ui.status.${state}`);
  const style: Record<SessionView['state'], string> = {
    busy: 'bg-busy-bg text-busy-text',
    waiting: 'bg-warn-bg text-waiting-text',
    idle: 'bg-field text-muted',
    disconnected: 'bg-field text-muted',
  };
  // On a phone a long label ("continued in another conversation") would leave the name no room: it is cut
  // there, whole in the title (live test 2026-12-08).
  // Next to the name (design round 0.11.0): the right side of the header holds only the tools, which never move.
  const cls = `inline-flex h-7 min-w-0 max-w-[30%] shrink items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold sm:max-w-[14rem] ${agentsOnly ? 'bg-busy-bg text-busy-text' : style[state]}`;
  const dot: Record<SessionView['state'], string> = { busy: 'bg-busy', idle: 'bg-idle', waiting: '', disconnected: 'bg-disconnected' };
  const inner = (
    <>
      {agentsOnly ? (
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full border-2 border-busy" />
      ) : state === 'waiting' ? (
        <WarningIcon width={14} height={14} className="shrink-0" />
      ) : (
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dot[state]}`} />
      )}
      <span className="truncate">{label}</span>
    </>
  );
  if (onOpen) {
    return (
      <button
        type="button"
        data-state={agentsOnly ? 'agents' : state}
        onClick={onOpen}
        // The state first (what is seen, and what a voice user says), then what the button does.
        aria-label={`${label}. ${t('ui.panel.showSubagents')}`}
        title={t('ui.panel.showSubagents')}
        className={`${cls} hover:brightness-95`}
      >
        {inner}
      </button>
    );
  }
  return (
    <span data-state={agentsOnly ? 'agents' : state} title={label} className={cls}>
      {inner}
    </span>
  );
}

const statusOf = (e: unknown): number | undefined => {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === 'number' ? s : undefined;
};

/** `claude attach <id>` for a background session, with a copy button (spec 2026-11-24-background-sessions). */
export function AttachCommand({ id, bullet = true }: { id: string; bullet?: boolean }) {
  const t = useT();
  return <CopyCommand cmd={`claude attach ${id}`} title={t('ui.chat.attach')} bullet={bullet} testId="attach-command" />;
}

/**
 * `claude --resume <id>`, after Claude Code refused to resume the session in the background in the home folder: the
 * conversation goes on in a terminal opened there.
 */
function ResumeCommand({ sessionId }: { sessionId: string }) {
  const t = useT();
  return <CopyCommand cmd={`claude --resume ${sessionId}`} title={t('ui.chat.resume.homeCommand')} bullet={false} testId="resume-command" />;
}

/** The last Resume was refused by Claude Code because of the home folder (SessionView.resumeErrorCode). */
const homeRefused = (s: SessionView) => s.resumeErrorCode === 'home-folder';

type TerminalOutcome = 'opened' | 'noTerminal' | 'failed' | 'notBackground' | 'folderMissing' | 'claudeMissing';

/** What the hub's refusal of "Open in a terminal" means for the user. */
function terminalOutcome(e: unknown): TerminalOutcome {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'folder-missing') return 'folderMissing';
  if (code === 'claude-missing') return 'claudeMissing';
  if (statusOf(e) === 409) return 'notBackground';
  return code === 'no-terminal' ? 'noTerminal' : 'failed';
}

function OpenTerminalButton({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      data-open-terminal
      className="min-h-11 shrink-0 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-field"
    >
      {t('ui.chatMenu.openTerminal')}
    </button>
  );
}

/**
 * Offers to resume an ended session in the background; shows the hub's progress and failures. `asking`: the cold
 * cache question is open (ColdCacheDialog): the button does not say "Resuming…" yet. `coldTokens`: Resume goes
 * straight on (Settings → Sessions does not ask first) though the prompt cache went cold: a line under the text says
 * what it reloads, like the one above the message box of an idle session. After Claude Code refused the
 * resume because of the home folder ("trusted one session at a time"), no button: the panel explains it and says to
 * run `claude --resume <id>` in a terminal opened there.
 */
function ResumePanel({
  session,
  onResume,
  asking = false,
  coldTokens,
}: {
  session: SessionView;
  onResume: () => Promise<void>;
  asking?: boolean;
  coldTokens?: number;
}) {
  const t = useT();
  const lang = useLang();
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<'running' | 'copyRunning' | 'claudeMissing' | 'folderMissing' | 'error' | null>(null);
  const resuming = (sending && !asking) || !!session.resuming;
  if (homeRefused(session) && !resuming) {
    return (
      <div data-testid="resume-panel" data-home-folder className="flex flex-col gap-2 self-stretch rounded-xl border border-line bg-surface p-3.5">
        <p className="text-sm font-semibold">{t('ui.chat.resume.title')}</p>
        <p className="text-[13px] text-muted">{t('ui.chat.resume.homeBody')}</p>
        <div className="text-[13px] text-ink">
          <ResumeCommand sessionId={session.sessionId} />
        </div>
      </div>
    );
  }
  const click = async () => {
    if (resuming) return;
    setSending(true);
    setRefused(null);
    try {
      await onResume();
    } catch (e) {
      const code = (e as { code?: unknown } | null)?.code;
      // Codes first: a 409 without one is "still open in a terminal".
      setRefused(
        code === 'copy-running'
          ? 'copyRunning'
          : code === 'folder-missing'
            ? 'folderMissing'
            : statusOf(e) === 409
              ? 'running'
              : code === 'claude-missing'
                ? 'claudeMissing'
                : 'error',
      );
    } finally {
      setSending(false);
    }
  };
  return (
    <div data-testid="resume-panel" className="flex flex-wrap items-center gap-3 self-stretch rounded-xl border border-line bg-surface p-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t('ui.chat.resume.title')}</p>
        <p className="mt-0.5 text-[13px] text-muted">{t('ui.chat.resume.body')}</p>
        {coldTokens !== undefined && (
          <p data-testid="resume-cold-notice" role="note" title={t('ui.coldCache.resumeLineTitle')} className="mt-1 text-[13px] text-waiting-text">
            {t('ui.coldCache.resumeLine', { tokens: formatTokens(coldTokens, lang) })}
          </p>
        )}
        {session.resumeError && !resuming && (
          <p role="alert" className="mt-1 text-[13px] text-danger">
            {t('ui.chat.resume.failed', { error: session.resumeError })}
          </p>
        )}
        {refused === 'folderMissing' && (
          <p role="alert" data-folder-missing className="mt-1 break-all text-[13px] text-danger">
            {t('ui.chat.resume.folderMissing', { folder: session.cwd })}
          </p>
        )}
        {refused && refused !== 'folderMissing' && (
          <p role="alert" className="mt-1 text-[13px] text-danger">
            {t(
              refused === 'running'
                ? 'ui.chat.resume.running'
                : refused === 'copyRunning'
                  ? 'ui.chat.resume.copyRunning'
                  : refused === 'claudeMissing'
                    ? 'ui.claudeMissing'
                    : 'ui.chat.resume.error',
            )}
          </p>
        )}
      </div>
      <button
        type="button"
        data-resume
        onClick={() => void click()}
        disabled={resuming || asking}
        className="min-h-11 shrink-0 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-contrast disabled:opacity-60"
      >
        {resuming ? t('ui.chat.resume.resuming') : t('ui.chat.resume.button')}
      </button>
    </div>
  );
}

/**
 * An ended conversation that a Resume continued in a copy (Claude Code made one because another process still
 * held it): where it goes on, in place of "Session ended" and Resume.
 */
function ContinuedPanel({ name, onOpen }: { name: string; onOpen: () => void }) {
  const t = useT();
  return (
    <div data-testid="continued-panel" className="flex flex-wrap items-center gap-3 self-stretch rounded-xl border border-line bg-surface p-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t('ui.chat.continued.title')}</p>
        <p className="mt-0.5 text-[13px] text-muted">{t('ui.chat.continued.body', { name })}</p>
      </div>
      <button
        type="button"
        data-open-continued
        onClick={onOpen}
        className="min-h-11 shrink-0 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-contrast"
      >
        {t('ui.chat.continued.open')}
      </button>
    </div>
  );
}

function Typing() {
  const t = useT();
  return (
    <div
      data-testid="typing"
      role="status"
      aria-label={t('ui.chat.typing')}
      className="flex items-center gap-1.5 self-start rounded-[14px_14px_14px_4px] border border-line bg-surface px-4 py-3.5"
    >
      {[0, 0.2, 0.4].map((d) => (
        <span key={d} className="typing-dot h-2 w-2 rounded-full bg-idle" style={{ animationDelay: `${d}s` }} />
      ))}
    </div>
  );
}

function SessionTitle({
  session,
  name,
  onRename,
  onRenamed,
  onRemove,
  onPin,
  onDisconnect,
  onSetBackground,
  onUploadBackground,
  onResume,
  onOpenTerminal,
  onStop,
  onRespawn,
  onRmBackground,
  onScreen,
  onFiles,
  onExport,
  status,
}: {
  session: SessionView;
  name: string;
  /** The status pill, drawn between the name and the ⋮ menu. */
  status?: ReactNode;
  onRename?: (name: string) => Promise<{ name: string } | void>;
  onRenamed: (name: string) => void;
  onRemove?: () => Promise<void>;
  onPin?: (pinned: boolean) => Promise<void>;
  onDisconnect?: () => Promise<void>;
  onSetBackground?: (bg: BackgroundPreset | null) => Promise<void>;
  onUploadBackground?: (file: File) => Promise<void>;
  onResume?: () => Promise<void>;
  onOpenTerminal?: () => void;
  onStop?: () => Promise<void>;
  onRespawn?: () => Promise<void>;
  onRmBackground?: () => Promise<void>;
  onScreen?: () => void;
  onFiles?: () => void;
  onExport?: (format: 'md' | 'pdf', name: string) => Promise<void>;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  const open = () => {
    if (!onRename) return;
    done.current = false;
    setValue(name);
    setFailed(false);
    setEditing(true);
  };
  useLayoutEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
    if (!editing && refocus.current) {
      refocus.current = false;
      menuButton.current?.focus();
    }
  }, [editing]);

  const save = async () => {
    if (done.current) return;
    done.current = true;
    const next = value.trim();
    if (next === name) {
      setEditing(false);
      return;
    }
    try {
      const res = await onRename?.(next);
      if (res && typeof res.name === 'string') onRenamed(res.name);
      refocus.current = true;
      setEditing(false);
    } catch {
      done.current = false;
      setFailed(true);
    }
  };
  const cancel = () => {
    done.current = true;
    refocus.current = true;
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="min-w-0">
        <input
          ref={input}
          value={value}
          maxLength={80}
          aria-label={t('ui.rename.label')}
          aria-invalid={failed || undefined}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void save();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          className="h-11 w-full min-w-0 rounded-lg border border-line bg-field px-2 text-base font-semibold text-text"
        />
        {failed && (
          <p role="alert" className="text-xs text-waiting-text">
            {t('ui.rename.failed')}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-2">
      <h2
        title={session.originalName}
        onClick={open}
        className={`min-w-0 truncate text-base font-semibold ${onRename ? 'cursor-text' : ''}`}
      >
        {name}
      </h2>
      {status}
      <ChatMenu
        ref={menuButton}
        onRename={onRename ? open : undefined}
        onRemove={onRemove}
        onPin={onPin}
        pinned={!!session.pinned}
        onDisconnect={session.state === 'disconnected' ? undefined : onDisconnect}
        onBackground={onSetBackground && onUploadBackground ? () => setPicking(true) : undefined}
        onResume={session.state === 'disconnected' && !session.resuming ? onResume : undefined}
        onOpenTerminal={onOpenTerminal}
        onStop={onStop}
        onRespawn={onRespawn}
        onRmBackground={onRmBackground}
        onScreen={onScreen}
        onFiles={onFiles}
        onExport={onExport ? (format) => onExport(format, name) : undefined}
      />
      {picking && onSetBackground && onUploadBackground && (
        <BackgroundPicker
          current={session.background}
          onSelect={onSetBackground}
          onUpload={onUploadBackground}
          onClose={() => {
            setPicking(false);
            menuButton.current?.focus();
          }}
        />
      )}
    </div>
  );
}

type RowProps = {
  event: ChatEvent;
  /** A question card: the hook is waiting for the app's answer to it. */
  pendingQuestion: boolean;
  answersFromApp: boolean;
  onAnswer: (toolUseId: string, answers: Record<string, string>) => Promise<void>;
  onRelease: (toolUseId: string) => Promise<void>;
};

/**
 * One event of the conversation. Memoized: its props stay the same object (events keep their identity in
 * mergeEvents) and the callbacks are stable, so a change elsewhere (a new event, another session's update)
 * does not render the other bubbles again (spec 2026-12-01-perf-long-chat).
 */
export const EventRow = memo(function EventRow({ event: e, pendingQuestion, answersFromApp, onAnswer, onRelease }: RowProps) {
  const t = useT();
  const lang = useLang();
  switch (e.kind) {
    case 'user':
      return <UserBubble event={e} />;
    case 'assistant':
      return <AssistantBubble text={e.text} />;
    case 'agent':
      return <AgentBubble event={e} />;
    case 'recap':
      return <RecapCard text={e.text} />;
    case 'toAgent':
      return <ToAgentBubble event={e} />;
    case 'actions':
      return <ActionsGroup items={e.items} />;
    case 'question':
      return (
        <QuestionCard
          event={e}
          pending={pendingQuestion}
          answersFromApp={answersFromApp}
          onAnswer={(answers) => onAnswer(e.toolUseId, answers)}
          onRelease={() => onRelease(e.toolUseId)}
        />
      );
    case 'notice':
      return <p className="self-center rounded-full bg-field px-3 py-1 text-xs text-muted">{t(NOTICE_KEY[e.code], { time: formatTime(e.ts, lang, t) })}</p>;
  }
});

export function ChatView({ hubVersion, initialSearch, session, usage, events, pending, loading, loadFailed = false, onReload, onSend, onUpload, onRetry, onQueue, onBack, answersFromApp = false, onAnswer, onRelease, onRename, onRemove, onPin, onDisconnect, onResume, onOpenSession, nameOf, onCommand, onOpenTerminal, onSwitchMode, onUpdatePlugin, onStop, onRespawn, onRmBackground, onExport, panel, sides, now = Date.now, focusRequest, terminalAvailable = false, active = true, onCloseSide, ...bg }: Props) {
  const t = useT();
  const lang = useLang();
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const root = useRef<HTMLElement>(null);
  const waitingKindRef = useRef(session.waitingKind);
  waitingKindRef.current = session.state === 'waiting' ? session.waitingKind : undefined;
  // A focus request from the overview panel, handled once. The question card may turn interactive a moment later
  // (answers from the app are read after it shows): a few tries, then the best target found.
  const focusN = focusRequest?.n;
  const focusKind = focusRequest?.kind;
  useEffect(() => {
    if (focusN === undefined) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = () => {
      const box = root.current;
      if (!box) return;
      if (focusKind === 'view') {
        box.focus();
        return;
      }
      // Only the pending question's card has enabled fieldsets (when the app may answer it): its first option.
      const card = box.querySelector<HTMLElement>('fieldset:not([disabled]) input, fieldset:not([disabled]) button');
      const terminal = box.querySelector<HTMLElement>('[data-open-terminal]');
      const field = box.querySelector<HTMLElement>('textarea:not(:disabled)');
      // An ended session (one Claude Code keeps stopped at "Needs input"): Retomar, then the reply.
      const resume = box.querySelector<HTMLElement>('[data-resume]:not(:disabled)');
      // A permission is answered in the terminal; anything else in the message field.
      const target = card ?? (waitingKindRef.current === 'permission' ? (terminal ?? field) : (field ?? terminal)) ?? resume;
      if (target) target.focus();
      else if (++tries < 6) timer = setTimeout(attempt, 150);
      else (box.querySelector<HTMLElement>('[data-testid="waiting-banner"]') ?? box).focus();
    };
    timer = setTimeout(attempt, 0);
    return () => clearTimeout(timer);
  }, [focusN, focusKind]);
  const { state } = session;
  // A Resume that continued in a copy (both ends shown only while the list has the other one).
  const linkTo = (sid: string | undefined) => {
    const name = sid && onOpenSession ? nameOf?.(sid) : undefined;
    return sid && name !== undefined && onOpenSession ? { name, open: () => onOpenSession(sid) } : null;
  };
  const continuedTo = state === 'disconnected' ? linkTo(session.continuedAs) : null;
  const continuedFrom = linkTo(session.continuedFrom);
  // Cold prompt cache (backlog idea 26): Resume, from the panel or the menu, asks first when it would reload a
  // large context, if Settings → Sessions says so (off by default since the 2026-12-17 request: the panel then
  // shows the cost as a line and Resume goes straight on). The question settles the caller's promise: Cancel
  // resolves it, Resume anyway runs onResume.
  const coldTokens = state === 'disconnected' ? session.coldCache?.tokens : undefined;
  const askCold = useAskColdResume();
  const [coldAsk, setColdAsk] = useState<{ tokens: number; resolve: () => void; reject: (e: unknown) => void } | null>(null);
  const coldAskRef = useRef(coldAsk);
  coldAskRef.current = coldAsk;
  useEffect(
    () => () => {
      coldAskRef.current?.resolve();
      setColdAsk(null);
    },
    [session.sessionId],
  );
  const resume =
    onResume && coldTokens !== undefined && askCold
      ? () => new Promise<void>((resolve, reject) => setColdAsk({ tokens: coldTokens, resolve, reject }))
      : onResume;
  const confirmCold = () => {
    const ask = coldAsk;
    setColdAsk(null);
    if (!ask) return;
    if (onResume) onResume().then(ask.resolve, ask.reject);
    else ask.resolve();
  };
  const cancelCold = () => {
    coldAsk?.resolve();
    setColdAsk(null);
  };
  const [override, setOverride] = useState<{ base: string; name: string } | null>(null);
  const shownName = override && override.base === session.name ? override.name : session.name;
  // Once the session moved off the name the override was made on, the override is stale.
  useEffect(() => {
    setOverride((o) => (o && o.base !== session.name ? null : o));
  }, [session.name]);

  const progress = useCommandProgress(session, events);
  // The side panel: a stack of what was opened in it (Back pops, X and Esc close it all).
  const [panelStack, setPanelStack] = useState<PanelItem[]>([]);
  // The subagents' History stays as left while a subagent is viewed (spec 2026-11-27-subagents-history).
  const [subagentHistoryOpen, setSubagentHistoryOpen] = useState(false);
  const openPanel = (item: PanelItem) => setPanelStack((st) => [...st, item]);
  const closePanel = () => setPanelStack([]);
  useEffect(() => setPanelStack([]), [session.sessionId]);
  // The file explorer's tree, kept while a file opened from it is shown (Back finds it as it was left). It
  // belongs to one session: an answer that comes back after the session changed is dropped.
  const [fileTree, setFileTree] = useState<{ sid: string; tree: TreeState }>({ sid: session.sessionId, tree: EMPTY_TREE });
  const treeOf = (sid: string) => (f: (t: TreeState) => TreeState) => setFileTree((b) => (b.sid === sid ? { sid, tree: f(b.tree) } : b));
  const side = useSideQuestions(session.sessionId, session.sideQuestions, sides);
  const openSides = panel ? () => setPanelStack([{ kind: 'sideQuestions' }]) : undefined;
  const [insert, setInsert] = useState<string | null>(null);
  const openFiles = () => {
    // Every time from the menu: a fresh listing (files change while Claude works).
    setFileTree({ sid: session.sessionId, tree: EMPTY_TREE });
    setPanelStack([{ kind: 'files' }]);
  };
  const panelOpen = panelStack.length > 0 && !!panel;
  useEffect(() => {
    // With two conversations side by side, only the active half answers keys pressed anywhere in the window.
    if (!panelOpen || !active) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== 'Escape' || e.defaultPrevented || el?.closest?.('input, textarea, [role="menu"], [role="dialog"]')) return;
      setPanelStack([]);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [panelOpen, active]);
  const existing = useExistingFiles(session.sessionId, events, panel?.filesExist);
  // One object while the known files stay the same: the bubbles that read it are memoized.
  const fileLinks: FileLinks | null = useMemo(
    () =>
      panel
        ? {
            isLinkable: (p) => existing.has(p),
            open: (p, line) => setPanelStack((st) => [...st, { kind: 'file', path: p, line }]),
            openDiff: (title, diff) => setPanelStack((st) => [...st, { kind: 'diff', title, diff }]),
          }
        : null,
    [panel, existing],
  );

  // The rendered part of the conversation: events `first` to `end` (excluded). `range` null follows the newest
  // WINDOW events; with `end` null it follows the newest from `first` on; with an `end`, it stays where the
  // search or "Load earlier"/"Load later" put it (spec 2026-12-01-perf-long-chat).
  const [range, setRange] = useState<{ first: number; end: number | null } | null>(null);
  const count = events.length;
  const latest = Math.max(0, count - WINDOW);
  const end = range?.end != null && range.end < count ? range.end : count;
  const following = end === count;
  const first = range === null ? latest : Math.min(range.first, following ? latest : end);
  const shown = useMemo(() => events.slice(first, end), [events, first, end]);
  /** scrollHeight - scrollTop before "Load earlier": the same messages stay in view after it. */
  const restore = useRef<number | null>(null);
  const loadEarlier = () => {
    const el = scroller.current;
    if (el) restore.current = el.scrollHeight - el.scrollTop;
    setRange({ first: Math.max(0, first - PAGE), end: following ? null : end });
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && restore.current !== null) el.scrollTop = el.scrollHeight - restore.current;
    restore.current = null;
  }, [first]);
  const loadLater = () => setRange({ first, end: end + PAGE >= count ? null : end + PAGE });
  const goLatest = () => {
    stick.current = true;
    setRange(null);
  };
  /** Renders event `i`: the part grows to it, or moves to it when it would grow past MAX_SPAN. */
  const reveal = (i: number) => {
    let f = first;
    let e = end;
    if (i < f) f = i;
    else if (i >= e) e = i + 1;
    else return;
    if (e - f > MAX_SPAN) {
      if (f === i) e = f + WINDOW;
      else f = Math.max(0, e - WINDOW);
    }
    setRange({ first: f, end: e >= count || count - f <= MAX_SPAN ? null : e });
  };
  /** A message sent while an old part is shown: back to the latest, where it appears. */
  // While the permission mode is being switched, a message waits (author's decision C): delivered in the middle,
  // it would start its turn in a mode the switch only passes through.
  const modeSwitch = useRef<{ wait: Promise<void>; done: () => void } | null>(null);
  const onSwitching = useCallback((on: boolean) => {
    if (on) {
      let done!: () => void;
      const wait = new Promise<void>((r) => (done = r));
      modeSwitch.current = { wait, done };
    } else {
      modeSwitch.current?.done();
      modeSwitch.current = null;
    }
  }, []);
  const send = async (text: string, opts?: { now?: boolean }) => {
    if (!following) goLatest();
    if (modeSwitch.current) await modeSwitch.current.wait;
    return opts?.now ? onSend(text, opts) : onSend(text);
  };

  // Search in this conversation (spec 2026-11-25-app-batch): null while the search bar is closed. It runs once
  // typing pauses, over the rendered bubbles; the events not rendered are searched in the data and rendered
  // when the search gets to them.
  const [search, setSearch] = useState<string | null>(initialSearch ?? null);
  const sq = (search ?? '').trim();
  const searching = sq.length >= MIN_QUERY;
  const query = useDebounced(search !== null && searching ? sq : null, SEARCH_DEBOUNCE_MS);
  const hits = useMemo(() => (query ? eventHits(events, query) : []), [events, query]);
  const find = useFindInChat(scroller, query, shown, { hits, first, end, reveal });
  const runCommand = onCommand
    ? async (text: string) => {
        const typedAt = await onCommand(text);
        progress.started(text, typedAt ?? undefined);
      }
    : undefined;

  // "Open in a terminal": only for a background session that is still connected.
  const [terminal, setTerminal] = useState<TerminalOutcome | null>(null);
  useEffect(() => {
    if (terminal !== 'opened') return;
    const timer = setTimeout(() => setTerminal((o) => (o === 'opened' ? null : o)), 6000);
    return () => clearTimeout(timer);
  }, [terminal]);
  const openTerminal =
    onOpenTerminal && session.bgId && state !== 'disconnected'
      ? () => {
          setTerminal(null);
          onOpenTerminal().then(
            () => setTerminal('opened'),
            (e: unknown) => setTerminal(terminalOutcome(e)),
          );
        }
      : undefined;
  // Stop, restart and remove (spec 2026-11-26-stop-respawn-rm): only for a background session that still runs.
  const liveBg = Boolean(session.bgId) && state !== 'disconnected';
  // Terminal mode: offered for a live session; only a background one can open it.
  const [terminalChosen, setTerminalChosen] = useTerminalMode(session.sessionId);
  /** The open terminal's ticket (terminal mode): the permission mode is switched through it. */
  const [termTicket, setTermTicket] = useState<string | null>(null);
  const canTerminal = terminalAvailable && state !== 'disconnected';
  const inTerminal = canTerminal && liveBg && terminalChosen;
  // Terminal mode chosen for a session in a terminal window: it opens once the session runs in the background
  // (the window closed, then Resume); until then a notice says how.
  const windowPending = canTerminal && !session.bgId && terminalChosen;
  const [confirmQueue, setConfirmQueue] = useState(false);
  const [respawned, setRespawned] = useState(false);
  useEffect(() => {
    if (!respawned) return;
    const timer = setTimeout(() => setRespawned(false), 60_000);
    return () => clearTimeout(timer);
  }, [respawned]);
  const respawn = onRespawn
    ? async () => {
        await onRespawn();
        setRespawned(true);
      }
    : undefined;
  // A question Claude Code shows in its own dialog (answers from the app off, or a turn from the terminal).
  const terminalQuestion = state === 'waiting' && session.waitingKind === 'question' && !session.pendingQuestion;

  const reconciled = new Set(events.flatMap((e) => (e.kind === 'user' && e.appMessageId ? [e.appMessageId] : [])));
  const queued = pending.filter((m) => !reconciled.has(m.id));
  const enterTerminal = () => {
    // App messages still in the queue are delivered at the end of the turn even in terminal mode: say so first.
    if (queued.length > 0 && !confirmQueue) return setConfirmQueue(true);
    setConfirmQueue(false);
    setTerminalChosen(true);
  };
  const queue = useQueueEdit(onQueue);
  const inEdit = new Set((session.editingAppMessages ?? []).map((m) => m.id));
  // Marked "send now" at the hub (spec 2026-12-02-send-now), maybe from another tab.
  const nowIds = new Set((session.pendingAppMessages ?? []).filter((m) => m.now).map((m) => m.id));
  // What ↑ recalls in the message field (`queued` follows from events and pending).
  const history = useMemo(() => sentHistory(events, queued), [events, pending]);
  // Claude's last reply asks for something in the terminal (a command to run there, an answer it needs there): the
  // same banner as an approval offers the terminal, for a background session the app can open one for.
  const terminalAsked = useMemo(() => lastReplyAsksForTerminal(events), [events]);
  const askedBanner = Boolean(openTerminal) && terminalAsked && state !== 'waiting';

  useLayoutEffect(() => {
    const el = scroller.current;
    // An old part shown (by the search) is not the bottom of the conversation: new events do not move it.
    if (el && stick.current && following) el.scrollTop = el.scrollHeight;
  }, [events, queued.length, state, loading, progress.run, progress.rejected, terminal, respawned, following]);
  // Back from terminal mode the message list is mounted again, scrolled to the top: show the newest messages.
  const wasTerminal = useRef(inTerminal);
  useLayoutEffect(() => {
    const left = wasTerminal.current && !inTerminal;
    wasTerminal.current = inTerminal;
    const el = scroller.current;
    if (!left || !el) return;
    stick.current = true;
    el.scrollTop = el.scrollHeight;
  }, [inTerminal]);

  const onScroll = () => {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM;
  };

  // Stable callbacks for the memoized rows; they call the latest props.
  const answerRef = useRef(onAnswer);
  const releaseRef = useRef(onRelease);
  answerRef.current = onAnswer;
  releaseRef.current = onRelease;
  const answer = useCallback((id: string, answers: Record<string, string>) => answerRef.current?.(id, answers) ?? Promise.resolve(), []);
  const release = useCallback((id: string) => releaseRef.current?.(id) ?? Promise.resolve(), []);
  /** Event `e` at index `i` of the conversation (`data-ev`: for the search; `contents`: no box of its own). */
  const render = (e: ChatEvent, i: number) => {
    const question = e.kind === 'question';
    return (
      <div key={e.id} data-ev={i} className="contents">
        <EventRow
          event={e}
          pendingQuestion={question && session.pendingQuestion?.toolUseId === e.toolUseId}
          answersFromApp={question && answersFromApp}
          onAnswer={answer}
          onRelease={release}
        />
      </div>
    );
  };

  const askSide = async (question: string) => {
    if (!question) return openSides?.();
    await side.ask(question);
  };
  /** Puts a side question and its answer in the message field, after what is there; the person sends it. */
  const takeSide =
    state === 'disconnected'
      ? undefined
      : (q: { question: string; answer?: string }) => {
          const text = t('ui.side.takeText', { question: q.question, answer: q.answer ?? '' });
          // Terminal mode has no field: the text waits in the draft for the chat mode.
          if (inTerminal) saveDraft(session.sessionId, joinText(loadDraft(session.sessionId), text));
          else setInsert(text);
          // On a phone the panel covers the field.
          if (window.matchMedia?.('(max-width: 767.98px)').matches) closePanel();
        };

  const view = (
    <section ref={root} tabIndex={-1} className="@container flex h-full min-h-0 min-w-0 flex-1 flex-col outline-none" aria-label={shownName}>
      <header className="flex items-center gap-2 border-b border-line bg-surface px-3 py-3 sm:gap-3 md:px-5">
        <button
          type="button"
          aria-label={t('ui.back')}
          onClick={onBack}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field md:hidden"
        >
          <BackIcon />
        </button>
        {/* On a phone the header has no room for it: the name would be cut to nothing (live test 2026-12-08). */}
        <div
          data-avatar
          className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-avatar text-sm font-semibold text-avatar-text sm:flex"
          style={avatarStyle(session.background)}
        >
          {initials(shownName)}
        </div>
        <div className="min-w-0 flex-1">
          <SessionTitle
            session={session}
            name={shownName}
            onRename={onRename}
            onRenamed={(n) => setOverride({ base: session.name, name: n })}
            onRemove={onRemove}
            onPin={onPin}
            onDisconnect={onDisconnect}
            onSetBackground={bg.onSetBackground}
            onUploadBackground={bg.onUploadBackground}
            onResume={continuedTo || (homeRefused(session) && !session.resuming) ? undefined : resume}
            onOpenTerminal={openTerminal}
            onStop={liveBg ? onStop : undefined}
            onRespawn={liveBg ? respawn : undefined}
            onRmBackground={liveBg ? onRmBackground : undefined}
            onScreen={panel?.screen && session.bgId && state !== 'disconnected' ? () => setPanelStack([{ kind: 'screen' }]) : undefined}
            onFiles={panel?.listFolder ? openFiles : undefined}
            onExport={onExport}
            status={
              <StatusPill
                state={state}
                asking={session.waitingKind === 'question'}
                agents={session.agentsWorking}
                continued={continuedTo !== null}
                onOpen={panel?.subagents ? () => setPanelStack([{ kind: 'subagents' }]) : undefined}
              />
            }
          />
          {/* The role tag is outside the line that hides what does not fit: its list opens below. In a narrow column
              (a phone, two conversations side by side) it has a line of its own: beside the folder both would be cut
              to nothing. */}
          <div className="flex min-w-0 flex-col items-start gap-0.5 @md:flex-row @md:items-center @md:gap-1.5">
            <RoleInfo key={`role-${session.sessionId}`} session={session} />
            <div data-testid="session-info" className="flex min-w-0 max-w-full flex-col overflow-hidden font-mono text-xs text-muted @md:flex-1 md:flex-row md:items-baseline md:gap-1.5">
              <span className="min-w-0 truncate md:min-w-[6ch]">{session.cwd}</span>
              {session.bgId && state !== 'disconnected' && <AttachCommand id={session.bgId} />}
              {session.branch && (
                <span className="flex min-w-0 md:shrink-0">
                  <InfoPart label={t('ui.chat.branch')} value={session.branch} icon={<BranchIcon width={13} height={13} className="shrink-0" />} cls="max-w-[14rem]" />
                </span>
              )}
            </div>
          </div>
        </div>
        {/* The tools, in one group on the right: search, then the Chat/Terminal toggle. Nothing in it depends on the
            mode, so no button moves when the mode changes (design round 0.11.0: back from the terminal, search used
            to land where the Terminal button was). In terminal mode search is only dimmed. */}
        <div data-testid="header-tools" className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Terminal mode has no message field, so the permission mode chip moves here: first in the group, so the
              buttons after it keep their place (spec 2026-12-15-permission-mode). */}
          {inTerminal && (
            <ModeMenu
              key={`mode-${session.sessionId}`}
              mode={session.mode}
              where="terminal"
              onSwitch={onSwitchMode && termTicket ? (m) => onSwitchMode(m, termTicket) : undefined}
              block={state === 'idle' ? null : 'busy'}
              onSwitching={onSwitching}
              placement="down"
              compact
            />
          )}
          <button
            type="button"
            aria-label={t('ui.chat.search')}
            title={inTerminal ? t('ui.chat.searchChatOnly') : t('ui.chat.search')}
            aria-pressed={!inTerminal && search !== null}
            aria-disabled={inTerminal || undefined}
            onClick={inTerminal ? undefined : () => setSearch((s) => (s === null ? '' : null))}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted aria-pressed:bg-field ${inTerminal ? 'cursor-not-allowed opacity-40' : 'hover:bg-field'}`}
          >
            <SearchIcon width={18} height={18} />
          </button>
          {session.sideQuestions && openSides && (
            <button
              type="button"
              data-testid="side-open"
              aria-label={t('ui.side.open', { n: session.sideQuestions.n })}
              title={t('ui.side.open', { n: session.sideQuestions.n })}
              onClick={openSides}
              className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl px-1.5 text-muted hover:bg-field"
            >
              <SideQuestionIcon width={18} height={18} />
              <span aria-hidden="true" className="text-xs font-semibold">{session.sideQuestions.n}</span>
            </button>
          )}
          {canTerminal && (
            <>
              <span aria-hidden="true" className="h-6 w-px bg-line" />
              <div role="group" aria-label={t('ui.terminal.mode')} className="flex shrink-0 rounded-xl border border-field-border bg-field p-[3px]">
                <button
                  type="button"
                  aria-label={t('ui.terminal.modeChat')}
                  title={t('ui.terminal.modeChat')}
                  aria-pressed={!inTerminal}
                  onClick={() => {
                    setConfirmQueue(false);
                    setTerminalChosen(false);
                  }}
                  className="flex h-9 w-10 items-center justify-center gap-1.5 rounded-[9px] text-[13px] text-muted aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-sm @2xl:w-[5.25rem]"
                >
                  <ChatModeIcon width={16} height={16} className="shrink-0" />
                  <span aria-hidden="true" className="hidden @2xl:inline">
                    {t('ui.terminal.labelChat')}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={t('ui.terminal.modeTerminal')}
                  title={liveBg ? t('ui.terminal.modeTerminal') : t('ui.terminal.needsBackground')}
                  aria-pressed={inTerminal}
                  onClick={liveBg ? enterTerminal : () => setTerminalChosen(true)}
                  className={`flex h-9 w-10 items-center justify-center gap-1.5 rounded-[9px] text-[13px] text-muted aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-sm @2xl:w-[6.75rem] ${liveBg ? '' : 'opacity-60'}`}
                >
                  <TerminalModeIcon width={16} height={16} className="shrink-0" />
                  <span aria-hidden="true" className="hidden @2xl:inline">
                    {t('ui.terminal.labelTerminal')}
                  </span>
                </button>
              </div>
            </>
          )}
          {onCloseSide && (
            <>
              <span aria-hidden="true" className="h-6 w-px bg-line" />
              <button
                type="button"
                data-testid="close-side"
                aria-label={t('ui.split.close')}
                title={t('ui.split.close')}
                onClick={onCloseSide}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field hover:text-ink"
              >
                <CloseIcon width={18} height={18} />
              </button>
            </>
          )}
        </div>
      </header>
      {confirmQueue && !inTerminal && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-banner-border bg-banner-bg px-3 py-2.5 text-sm text-waiting-text md:px-5">
          <span className="min-w-0 flex-1">{t('ui.terminal.queued', { n: queued.length })}</span>
          <button type="button" onClick={enterTerminal} className="h-10 rounded-[10px] bg-accent px-3.5 text-[13px] font-semibold text-accent-contrast">
            {t('ui.terminal.openAnyway')}
          </button>
          <button type="button" onClick={() => setConfirmQueue(false)} className="h-10 rounded-[10px] border border-line bg-surface px-3 text-[13px]">
            {t('ui.terminal.stayChat')}
          </button>
        </div>
      )}
      {windowPending && (
        <div role="status" data-testid="terminal-window-notice" className="flex flex-wrap items-center gap-2 border-b border-banner-border bg-banner-bg px-3 py-2.5 text-sm text-waiting-text md:px-5">
          <span className="min-w-0 flex-1">{t('ui.terminal.windowSession')}</span>
          <button type="button" onClick={() => setTerminalChosen(false)} className="h-10 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-ink">
            {t('ui.terminal.stayChat')}
          </button>
        </div>
      )}
      {inTerminal ? (
        <Suspense fallback={<div className="flex-1 bg-[#14161c]" />}>
          <TerminalView key={session.sessionId} sessionId={session.sessionId} onBackToChat={() => setTerminalChosen(false)} onTicket={setTermTicket} />
        </Suspense>
      ) : (
      <>
      {search !== null && (
        <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2 md:px-5">
          <input
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSearch(null);
              else if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) find.previous();
                else find.next();
              }
            }}
            placeholder={t('ui.chat.searchPlaceholder')}
            aria-label={t('ui.chat.search')}
            className="h-10 min-w-0 flex-1 rounded-[10px] bg-field px-3 text-sm text-ink outline-none focus:ring-2 focus:ring-accent"
          />
          {searching && (
            <>
              <span role="status" title={find.more ? t('ui.chat.searchMoreHint') : undefined} className="shrink-0 text-xs text-muted tabular-nums">
                {find.total > 0
                  ? t(find.more ? 'ui.chat.searchPositionMore' : 'ui.chat.searchPosition', { i: find.current + 1, n: find.total })
                  : query === sq && !find.more
                    ? t('ui.chat.searchNone')
                    : ''}
              </span>
              <button
                type="button"
                aria-label={t('ui.chat.searchPrevious')}
                title={t('ui.chat.searchPrevious')}
                disabled={find.total === 0}
                onClick={find.previous}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field disabled:opacity-40"
              >
                <ChevronIcon width={18} height={18} className="-rotate-90" />
              </button>
              <button
                type="button"
                aria-label={t('ui.chat.searchNext')}
                title={t('ui.chat.searchNext')}
                disabled={find.total === 0}
                onClick={find.next}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field disabled:opacity-40"
              >
                <ChevronIcon width={18} height={18} className="rotate-90" />
              </button>
            </>
          )}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col bg-page">
      {session.background && <ChatBackground background={session.background} loadImage={bg.onLoadBackgroundImage} session={session} usage={usage} />}
      <div
        ref={scroller}
        onScroll={onScroll}
        role="log"
        aria-label={t('ui.chat.messages')}
        className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-5 md:px-6"
      >
        {loading && events.length === 0 && <p className="self-center text-sm text-muted">{t('ui.chat.loading')}</p>}
        {loadFailed && !loading && (
          <p role="alert" className="flex flex-wrap items-center justify-center gap-2 self-center text-sm text-muted">
            {t('ui.chat.loadFailed')}
            {onReload && (
              <button type="button" onClick={onReload} className="rounded-lg px-2 py-1 font-semibold text-accent hover:bg-field">
                {t('ui.chat.loadRetry')}
              </button>
            )}
          </p>
        )}
        {first > 0 && (
          <button
            type="button"
            data-testid="load-earlier"
            onClick={loadEarlier}
            className="min-h-11 self-center rounded-full bg-field px-4 text-sm font-semibold text-accent hover:brightness-95"
          >
            {t('ui.chat.loadEarlier', { n: first })}
          </button>
        )}
        {shown.map((e, k) => render(e, first + k))}
        {!following && (
          <div data-testid="load-later" className="flex flex-wrap items-center justify-center gap-2 self-center">
            <button type="button" onClick={loadLater} className="min-h-11 rounded-full bg-field px-4 text-sm font-semibold text-accent hover:brightness-95">
              {t('ui.chat.loadLater', { n: count - end })}
            </button>
            <button type="button" onClick={goLatest} className="min-h-11 rounded-full bg-accent px-4 text-sm font-semibold text-accent-contrast hover:brightness-95">
              {t('ui.chat.goLatest')}
            </button>
          </div>
        )}
        {/* Claude Code writes the AskUserQuestion entry to the transcript only after the tool returns: while the
            hook waits for the app, the card comes from the hub's pending question. */}
        {session.pendingQuestion &&
          !events.some((e) => e.kind === 'question' && e.toolUseId === session.pendingQuestion!.toolUseId) &&
          render({
            kind: 'question',
            id: `pending-${session.pendingQuestion.toolUseId}`,
            ts: session.pendingQuestion.createdAt,
            toolUseId: session.pendingQuestion.toolUseId,
            questions: session.pendingQuestion.questions,
          }, count)}
        {queued.map((m) =>
          m.failed ? (
            <FailedBubble key={m.id} text={m.text} onRetry={() => onRetry?.(m.id)} />
          ) : (
            <QueuedBubble
              key={m.id}
              text={m.text}
              editing={inEdit.has(m.id) || queue.editing?.id === m.id}
              now={m.now || nowIds.has(m.id)}
              actionsDisabled={queue.busy || state === 'disconnected'}
              onEdit={onQueue && queue.editing?.id !== m.id ? () => queue.startEdit(m.id) : undefined}
              onCancel={onQueue && queue.editing?.id !== m.id ? () => queue.cancel(m.id) : undefined}
              onSendNow={onQueue?.now && queue.editing?.id !== m.id && !inEdit.has(m.id) && !(m.now || nowIds.has(m.id)) ? () => queue.sendNow(m.id) : undefined}
            />
          ),
        )}
        {queue.notice && (
          <p data-testid="queue-notice" role="alert" className="flex items-center gap-2 self-end rounded-xl border border-banner-border bg-banner-bg px-3 text-sm text-waiting-text">
            {queue.notice === 'disconnected' ? t('ui.composer.sendDisconnected') : t(`ui.chat.queue.${queue.notice}`)}
            <button type="button" onClick={queue.dismiss} className="min-h-11 rounded-lg px-2 font-semibold underline">
              {t('ui.chat.queue.dismiss')}
            </button>
          </p>
        )}
        {progress.run && (
          <p data-testid="command-progress" role="status" className="self-center rounded-full bg-field px-3 py-1 text-xs text-muted">
            {progress.rejected
              ? progress.rejected.suggestion
                ? t('ui.chat.commandUnknownSuggestion', { cmd: progress.rejected.cmd, suggestion: progress.rejected.suggestion })
                : t('ui.chat.commandUnknown', { cmd: progress.rejected.cmd })
              : progress.run.doneAt
              ? `✓ ${t('ui.chat.commandDone', { cmd: progress.run.cmd, time: formatTime(new Date(progress.run.doneAt).toISOString(), lang, t) })}`
              : `⏳ ${t('ui.chat.commandRunning', { cmd: progress.run.cmd })}`}
          </p>
        )}
        {state === 'busy' && <Typing />}
        {session.deliveryStalled && state === 'idle' && (
          <div
            data-testid="delivery-stalled"
            role="status"
            className="flex items-start gap-3 self-stretch rounded-xl border border-banner-border bg-banner-bg p-3.5 text-waiting-text"
          >
            <WarningIcon className="mt-0.5 shrink-0" />
            <p className="text-sm">{t('ui.chat.deliveryStalled')}</p>
          </div>
        )}
        {session.transcriptMissing && state !== 'disconnected' && (
          <div
            data-testid="transcript-missing"
            role="status"
            className="flex items-start gap-3 self-stretch rounded-xl border border-banner-border bg-banner-bg p-3.5 text-waiting-text"
          >
            <WarningIcon className="mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">{t('ui.chat.transcriptMissing.title')}</p>
              <p className="mt-1 text-sm">{t('ui.chat.transcriptMissing.body')}</p>
            </div>
          </div>
        )}
        {session.transcriptUnrecognized && (
          <div
            data-testid="transcript-unrecognized"
            role="status"
            className="flex items-start gap-3 self-stretch rounded-xl border border-banner-border bg-banner-bg p-3.5 text-waiting-text"
          >
            <WarningIcon className="mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">{t('ui.chat.transcriptUnrecognized.title')}</p>
              <p className="mt-1 text-sm">{t('ui.chat.transcriptUnrecognized.body')}</p>
            </div>
          </div>
        )}
        {(session.undeliveredUnsigned ?? 0) > 0 && state !== 'disconnected' && (
          <div
            data-testid="undelivered-unsigned"
            role="status"
            className="flex items-start gap-3 self-stretch rounded-xl border border-banner-border bg-banner-bg p-3.5 text-waiting-text"
          >
            <WarningIcon className="mt-0.5 shrink-0" />
            <p className="text-sm">{t('ui.chat.undeliveredUnsigned')}</p>
          </div>
        )}
        {continuedFrom && (
          <div data-testid="continued-from" role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1 self-stretch rounded-xl border border-line bg-surface px-3.5 py-2">
            <p className="min-w-0 flex-1 text-[13px] text-muted">{t('ui.chat.continued.from', { name: continuedFrom.name })}</p>
            <button type="button" data-open-continued-from onClick={continuedFrom.open} className="text-[13px] font-semibold text-accent underline-offset-2 hover:underline">
              {t('ui.chat.continued.openFrom')}
            </button>
          </div>
        )}
        {continuedTo ? (
          <ContinuedPanel name={continuedTo.name} onOpen={continuedTo.open} />
        ) : (
          state === 'disconnected' && resume && <ResumePanel session={session} onResume={resume} asking={coldAsk !== null} coldTokens={askCold ? undefined : coldTokens} />
        )}
        {coldAsk && <ColdCacheDialog tokens={coldAsk.tokens} usage={usage} now={now} onConfirm={confirmCold} onCancel={cancelCold} />}
        {state === 'waiting' && (
          <div
            data-testid="waiting-banner"
            tabIndex={-1}
            className="flex items-start gap-3 self-stretch rounded-xl border border-banner-border bg-banner-bg p-3.5 text-waiting-text"
          >
            <WarningIcon className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {t(
                  terminalQuestion
                    ? 'ui.question.terminalTitle'
                    : session.waitingKind === 'question'
                      ? 'ui.question.banner'
                      : session.waitingKind === 'input'
                        ? 'ui.chat.waitingInputBanner'
                        : 'ui.chat.waitingBanner',
                )}
              </p>
              {session.waitingKind !== 'input' && session.waitingKind !== 'question' && <p className="mt-0.5 text-[13px]">{t('ui.chat.waitingBannerHint')}</p>}
              {terminalQuestion && session.bgId && (
                <p className="mt-0.5 text-[13px]">{t(answersFromApp ? 'ui.question.bgBodyOn' : 'ui.question.bgBody')}</p>
              )}
              {terminalQuestion && !session.bgId && (
                <>
                  <p className="mt-0.5 text-[13px]">{t('ui.question.terminalBody')}</p>
                  {!answersFromApp && <p className="mt-0.5 text-[13px]">{t('ui.question.enableHint')}</p>}
                </>
              )}
              {session.bgId && session.waitingKind !== 'question' && (
                <p className="mt-0.5 text-[13px]">{t('ui.chat.waitingBgHint', { cmd: `claude attach ${session.bgId}` })}</p>
              )}
              {session.bgId && (terminalQuestion || session.waitingKind !== 'question') && (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[13px]">
                  {canTerminal && liveBg && (
                    <button type="button" onClick={enterTerminal} className="h-9 rounded-[10px] bg-accent px-3 font-semibold text-accent-contrast">
                      {t('ui.terminal.openFromBanner')}
                    </button>
                  )}
                  {openTerminal && <OpenTerminalButton onOpen={openTerminal} />}
                  {terminalQuestion && <AttachCommand id={session.bgId} bullet={false} />}
                </div>
              )}
            </div>
          </div>
        )}
        {askedBanner && session.bgId && (
          <div
            data-testid="terminal-asked-banner"
            role="status"
            className="flex items-start gap-3 self-stretch rounded-xl border border-banner-border bg-banner-bg p-3.5 text-waiting-text"
          >
            <WarningIcon className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t('ui.chat.terminalAsked')}</p>
              <p className="mt-0.5 text-[13px]">{t('ui.chat.waitingBgHint', { cmd: `claude attach ${session.bgId}` })}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[13px]">
                {canTerminal && liveBg && (
                  <button type="button" onClick={enterTerminal} className="h-9 rounded-[10px] bg-accent px-3 font-semibold text-accent-contrast">
                    {t('ui.terminal.openFromBanner')}
                  </button>
                )}
                {openTerminal && <OpenTerminalButton onOpen={openTerminal} />}
              </div>
            </div>
          </div>
        )}
        {respawned && (
          <p data-testid="respawn-notice" role="status" className="self-center rounded-2xl bg-field px-3 py-1 text-center text-xs text-muted">
            {t('ui.chat.respawned')}
          </p>
        )}
        {terminal && session.bgId && (
          <p
            data-testid="terminal-outcome"
            role={terminal === 'opened' ? 'status' : 'alert'}
            className={`self-center rounded-full bg-field px-3 py-1 text-xs ${terminal === 'opened' ? 'text-muted' : 'text-danger'}`}
          >
            {terminal === 'claudeMissing' ? t('ui.claudeMissing') : t(`ui.chat.terminal.${terminal}`, { cmd: `claude attach ${session.bgId}` })}
          </p>
        )}
      </div>
      </div>

      {side.card && <SideQuestionCard q={side.card} onTake={takeSide} onAll={openSides} onClose={side.closeCard} />}
      <Composer key={session.sessionId} sessionId={session.sessionId} name={session.name} disabled={state === 'disconnected'}
        disabledHint={continuedTo ? t('ui.composer.continuedHint', { name: continuedTo.name }) : undefined}
        blockedByQuestion={Boolean(session.pendingQuestion)} onSend={send} onUpload={onUpload}
        onCommand={session.bgId && state !== 'disconnected' ? runCommand : undefined} commandRejected={Boolean(progress.rejected)} attachId={session.bgId}
        onScreenCommand={panel?.screen && session.bgId && state !== 'disconnected' ? (cmd) => setPanelStack([{ kind: 'screen', cmd, at: Date.now() }]) : undefined} terminalHint={state === 'disconnected' ? false : !session.bgId ? true : runCommand ? false : 'ui.composer.commandWindows'}
        controls={<SessionBar session={session} hubVersion={hubVersion} runCommand={runCommand} onUpdatePlugin={onUpdatePlugin} onSwitchMode={onSwitchMode ? (m) => onSwitchMode(m) : undefined} onSwitching={onSwitching} />}
        edit={queue.editing && { key: queue.editing.id, text: queue.editing.text, note: queue.names.length > 0 ? t('ui.chat.queue.attachmentsKept', { names: queue.names.join(', ') }) : undefined, allowEmpty: queue.editing.paths.length > 0 }}
        onSide={sides ? askSide : undefined} insert={insert} onInserted={() => setInsert(null)}
        onEditSend={queue.sendEdit} onEditCancel={queue.cancelEdit} history={history}
        suggestion={state === 'idle' && queued.length === 0 ? session.suggestion : undefined}
        notice={state === 'idle' && session.coldCache ? { text: t('ui.coldCache.reply', { tokens: formatTokens(session.coldCache.tokens, lang) }), title: t('ui.coldCache.replyTitle') } : undefined}
        voice={{
          session: { state, waitingKind: session.waitingKind, pendingQuestion: answersFromApp ? session.pendingQuestion : undefined, queued: session.pendingAppMessageIds?.length ?? 0, events },
          onAnswer: answersFromApp ? onAnswer : undefined,
        }} />
      </>
      )}
    </section>
  );
  if (!panel || !fileLinks) return view;
  return (
    <FileLinksProvider value={fileLinks}>
      <div className="flex h-full min-h-0">
        {view}
        {panelOpen && (
          <SidePanel
            stack={panelStack}
            api={panel}
            onBack={() => setPanelStack((st) => st.slice(0, -1))}
            onClose={closePanel}
            renderOther={(item) => {
              if (item.kind === 'subagents' && panel.subagents) {
                const load = panel.subagents;
                return (
                  <SubagentList
                    load={load}
                    now={now}
                    since={lastUserMessageAt(events)}
                    historyOpen={subagentHistoryOpen}
                    onHistoryOpen={setSubagentHistoryOpen}
                    onOpen={(a) => openPanel({ kind: 'subagent', id: a.id, title: a.description || a.agentType || a.id, finished: a.status === 'finished' })}
                  />
                );
              }
              if (item.kind === 'subagent' && panel.subagentEvents) {
                const load = panel.subagentEvents;
                return <SubagentTranscript key={item.id} title={item.title} finished={item.finished} load={() => load(item.id)} />;
              }
              if (item.kind === 'sideQuestions' || item.kind === 'sideQuestion') {
                return (
                  <SideQuestionList
                    side={side}
                    id={item.kind === 'sideQuestion' ? item.id : undefined}
                    onOpen={(q) => openPanel({ kind: 'sideQuestion', id: q.id })}
                    onGone={() => setPanelStack((st) => (st.length > 1 ? st.slice(0, -1) : [{ kind: 'sideQuestions' }]))}
                    onTake={takeSide}
                  />
                );
              }
              if (item.kind === 'files' && panel.listFolder) {
                return (
                  <FileTree
                    root={session.cwd}
                    tree={fileTree.sid === session.sessionId ? fileTree.tree : EMPTY_TREE}
                    update={treeOf(session.sessionId)}
                    load={panel.listFolder}
                    onOpen={(p) => openPanel({ kind: 'file', path: p })}
                  />
                );
              }
              if (item.kind === 'screen' && panel.screen) return <ScreenView key={item.at ?? 0} load={panel.screen} after={item.cmd} />;
              return null;
            }}
          />
        )}
      </div>
    </FileLinksProvider>
  );
}
