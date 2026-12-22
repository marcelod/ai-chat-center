import { SceneSettingsHost } from './components/SceneSettingsDialog';
import { SettingsPage } from './components/SettingsMenu';
import type { PluginSource } from './components/PluginSettings';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import type { Language } from './api';
import { SessionList } from './components/SessionList';
import { ChatView } from './components/ChatView';
import { NewSessionDialog } from './components/NewSessionDialog';
import { StoppedSessionsDialog } from './components/StoppedSessionsDialog';
import { useLiveSessions, type PendingMessage } from './useLiveSessions';
import type { ChatEvent } from '@shared/types';
import { useSystemNotifications } from './useSystemNotifications';
import { useAppWindow } from './useAppWindow';
import { useWindowSize } from './useWindowSize';
import { useCollapsedList } from './useCollapsedList';
import { LangProvider, useLang, useT } from './i18n';
import { exportConversation } from './components/PrintConversation';
import { INITIAL_OVERVIEW, OverviewPanel, type OverviewView } from './components/OverviewPanel';
import { waitingCount } from './overview';
import { SidePanel, type PanelApi, type PanelItem } from './components/SidePanel';
import { ChangelogView, WhatsNewCard } from './components/WhatsNew';
import { useWhatsNew } from './whatsNew';
import { useNewVersionNotice } from './components/PluginUpdate';
import { INITIAL_SCHEDULES_VIEW, SchedulesPanel, type ScheduleActions, type SchedulesView } from './components/SchedulesPanel';
import { MissedDialog, WindowsNotice } from './components/ScheduleDialogs';
import { attentionCount, isNotMissed, missedRuns, saveWindowsNoticeSeen, useScheduleNotifications, useSchedules, windowsNoticeSeen } from './schedules';
import type { SessionView } from '@shared/types';
import type { QueueActions } from './useQueueEdit';
import { DropZone, SplitDivider } from './components/Split';
import { clampRatio, fitsTwo, mainWidth, readRatio, readSplit, saveRatio, saveSplit, useViewportWidth } from './split';

/** What the schedule pages call (spec 2026-12-12-scheduled-tasks). */
const SCHEDULE_ACTIONS: ScheduleActions = {
  create: (d) => api.createSchedule(d),
  update: (id, d) => api.updateSchedule(id, d),
  remove: (id) => api.deleteSchedule(id),
  pause: (id, paused) => api.pauseSchedule(id, paused),
  run: (id) => api.runSchedule(id),
  decide: (id, runId, action) => api.decideMissed(id, runId, action),
  checkFolder: (cwd) => api.checkScheduleFolder(cwd),
  loadFolders: () => api.listFolders(),
  browse: (path, hidden) => api.browseFolders(path, hidden),
};

/** The side panel opened from the list ("What's new") loads no session file. */
const NO_FILES: PanelApi = { file: () => Promise.reject(Object.assign(new Error('not found'), { status: 404 })) };

function NoToken() {
  const t = useT();
  return (
    <main className="flex h-full items-center justify-center p-4">
      <div className="max-w-md rounded-2xl border border-line bg-surface p-6">
        <h1 className="font-display text-xl font-semibold">{t('ui.noToken.title')}</h1>
        <p className="mt-2 text-sm text-muted">{t('ui.noToken.body')}</p>
      </div>
    </main>
  );
}

/**
 * The page lost a token it had (the hub stopped, was replaced by a newer version, or restarted with a new
 * token): nothing here works any more, and /cc opens a new window (spec 2026-11-27-old-window-after-update).
 */
function Ended() {
  const t = useT();
  return (
    <main className="flex h-full items-center justify-center p-4">
      <div className="max-w-md rounded-2xl border border-line bg-surface p-6">
        <h1 className="font-display text-xl font-semibold">{t('ui.ended.title')}</h1>
        <p className="mt-2 text-sm text-muted">{t('ui.ended.body')}</p>
      </div>
    </main>
  );
}

/** The same empty lists every render, so what ChatView memoizes on them holds. */
/** Settings → Plugin reads and saves the /cc options through the hub's config route. */
const PLUGIN_SOURCE: PluginSource = { load: api.getConfig, save: api.setConfig };
const NO_EVENTS: ChatEvent[] = [];
const NO_PENDING: PendingMessage[] = [];

type Live = ReturnType<typeof useLiveSessions>;

/**
 * One object per shown conversation, made once and kept while it shows (in either half: making the other half the
 * active one gives it the same object, so nothing that depends on it reloads). `deps` changing makes them anew.
 */
function usePerSession<T>(shown: (string | null)[], make: (sid: string) => T, deps: unknown[]): (sid: string) => T {
  const cache = useRef<{ deps: unknown[]; items: Map<string, T> }>({ deps, items: new Map() });
  if (deps.length !== cache.current.deps.length || deps.some((d, i) => d !== cache.current.deps[i])) {
    cache.current = { deps, items: new Map() };
  }
  const { items } = cache.current;
  for (const sid of [...items.keys()]) if (!shown.includes(sid)) items.delete(sid);
  return (sid) => {
    let v = items.get(sid);
    if (v === undefined) {
      v = make(sid);
      items.set(sid, v);
    }
    return v;
  };
}

/** The side panel's loaders for a conversation (no terminal screen with a hub on Windows). */
function panelFor(sid: string, windowsHub: boolean): PanelApi | undefined {
  const p = api.panelApi(sid);
  if (!p || !windowsHub) return p;
  const { screen: _screen, ...rest } = p;
  return rest;
}

/** Edit, cancel, resend… of a conversation's queued messages. */
function queueFor(sid: string, live: Live): QueueActions {
  return {
    edit: (id: string) => live.editQueued(sid, id),
    cancel: (id: string) => live.cancelQueued(sid, id),
    resend: (id: string, text: string, opts?: { now?: boolean }) => live.resendQueued(sid, id, text, opts),
    restore: (id: string) => live.restoreQueued(sid, id),
    now: (id: string) => live.sendQueuedNow(sid, id),
  };
}

function Shell({ onLanguage }: { onLanguage: (l: Language) => void }) {
  const t = useT();
  const lang = useLang();
  const [answersFromApp, setAnswersFromApp] = useState(false);
  const [terminalAvailable, setTerminalAvailable] = useState(false);
  // The hub runs on Windows: it cannot type commands into a session nor read its screen yet, so those are hidden.
  const [windowsHub, setWindowsHub] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsedList();
  const live = useLiveSessions();
  const { data, eventsById, pending, unread, selectedId, select: selectSession, send, retry, error, loadingIds, loadFailed, reload } = live;
  /**
   * Side-by-side conversations: the selected conversation is the active half; `besideId` the other one, on the left
   * when `besideLeft`. Overview, Schedules and Settings take the whole area: the split waits in `parked` meanwhile.
   */
  const { besideId, setBeside, setBesideShown, swapBeside } = live;
  const [besideLeft, setBesideLeft] = useState(false);
  const parked = useRef<{ active: string | null; beside: string; left: boolean } | null>(null);
  const besideNow = useRef(besideId);
  besideNow.current = besideId;
  const besideLeftNow = useRef(besideLeft);
  besideLeftNow.current = besideLeft;
  const selectedNow = useRef(selectedId);
  selectedNow.current = selectedId;
  const listedNow = useRef(data.connected);
  listedNow.current = data.connected;
  /** The conversations leave the area (a page takes it): the split waits until they come back. */
  const hideChats = () => {
    if (besideNow.current) parked.current = { active: selectedNow.current, beside: besideNow.current, left: besideLeftNow.current };
    setBeside(null);
    selectSession(null);
  };
  /**
   * Shows `id` as the active conversation, with the split that was there when a page took the area: `id` takes the
   * active half, or is the active half when it was the other one (each only while still listed).
   */
  const showChats = useCallback(
    (id: string | null) => {
      const p = parked.current;
      parked.current = null;
      const has = (sid: string | null): sid is string => sid !== null && listedNow.current.some((s) => s.sessionId === sid);
      if (id && p && p.beside !== id && has(p.beside)) {
        setBeside(p.beside);
        setBesideLeft(p.left);
      } else if (id && p && p.beside === id && p.active !== id && has(p.active)) {
        setBeside(p.active);
        setBesideLeft(!p.left);
      }
      selectSession(id);
    },
    [selectSession, setBeside],
  );
  /** The half showing `sid` becomes the active one (a click or the focus in it, the toggle of a narrow window). */
  const activate = useCallback(
    (sid: string) => {
      if (sid !== besideNow.current) return;
      swapBeside();
      setBesideLeft((l) => !l);
    },
    [swapBeside],
  );
  /**
   * The overview panel (spec 2026-12-02-overview-panel), in place of the conversation: open with the conversation
   * to go back to. Opening it leaves the conversation (so its new replies count as unread).
   */
  const [overview, setOverview] = useState<{ returnTo: string | null } | null>(null);
  const [overviewView, setOverviewView] = useState<OverviewView>(INITIAL_OVERVIEW);
  /** Focus for the conversation opened from the panel (a row: the conversation; "Reply": the reply control). */
  const [focusRequest, setFocusRequest] = useState<{ sid: string; kind: 'reply' | 'view'; n: number } | null>(null);
  const overviewButton = useRef<HTMLElement | null>(null);
  /**
   * The Schedules page (spec 2026-12-12-scheduled-tasks), in place of the conversation like the overview panel, and
   * the page a run's conversation goes back to.
   */
  const [schedules, setSchedules] = useState<{ returnTo: string | null } | null>(null);
  const [schedulesView, setSchedulesView] = useState<SchedulesView>(INITIAL_SCHEDULES_VIEW);
  const runBack = useRef<SchedulesView | null>(null);
  /** The Settings page (design round 0.11.0), in place of the conversation like the overview panel. */
  const [settings, setSettings] = useState<{ returnTo: string | null } | null>(null);
  /**
   * Any selection (list, search hit, notification, /cc, a new session) shows a conversation: the panel closes. With
   * two conversations side by side it replaces the active one; the other one becomes the active half instead.
   */
  const select = useCallback(
    (id: string | null) => {
      setOverview(null);
      setSchedules(null);
      setSettings(null);
      setFocusRequest(null);
      runBack.current = null;
      if (id === null) {
        parked.current = null;
        setBeside(null);
        selectSession(null);
      } else if (id === besideNow.current) activate(id);
      else showChats(id);
    },
    [selectSession, setBeside, activate, showChats],
  );
  const openOverview = () => {
    overviewButton.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSchedules(null);
    setSettings(null);
    setOverview({ returnTo: settings?.returnTo ?? selectedId });
    hideChats();
  };
  const openSchedules = (view: SchedulesView = INITIAL_SCHEDULES_VIEW) => {
    setOverview(null);
    setSettings(null);
    setSchedulesView(view);
    setSchedules({ returnTo: schedules?.returnTo ?? overview?.returnTo ?? settings?.returnTo ?? selectedId });
    hideChats();
  };
  const closeSchedules = () => {
    const back = schedules?.returnTo;
    setSchedules(null);
    showChats(back && data.connected.some((s) => s.sessionId === back && !s.scheduleId) ? back : null);
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="schedules-button"]')?.focus(), 0);
  };
  const openSettings = () => {
    setOverview(null);
    setSchedules(null);
    setSettings({ returnTo: overview?.returnTo ?? schedules?.returnTo ?? selectedId });
    hideChats();
  };
  const closeSettings = () => {
    const back = settings?.returnTo;
    setSettings(null);
    showChats(back && data.connected.some((s) => s.sessionId === back && !s.scheduleId) ? back : null);
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="settings-button"]')?.focus(), 0);
  };
  /** A run's conversation, from the Schedules page: its Back returns to the page it was opened from. */
  const openRun = (sid: string) => {
    const view = schedulesView;
    setSchedules(null);
    setOverview(null);
    setSettings(null);
    setFocusRequest(null);
    hideChats();
    selectSession(sid);
    runBack.current = view;
  };
  const closeOverview = () => {
    const back = overview?.returnTo;
    setOverview(null);
    showChats(back && data.connected.some((s) => s.sessionId === back) ? back : null);
    // Back to the button that opened the panel (the list footer), once it shows again.
    const btn = overviewButton.current;
    setTimeout(() => {
      const target = btn?.isConnected && btn.offsetParent !== null ? btn : document.querySelector<HTMLElement>('[data-testid="overview-button"]');
      target?.focus();
    }, 0);
  };
  const openFromOverview = (sid: string, kind: 'reply' | 'view') => {
    select(sid);
    setFocusRequest({ sid, kind, n: Date.now() });
  };
  // "What's new" (backlog idea 23): the card after an update, and the notes in a side panel of their own.
  const whatsNew = useWhatsNew(data.hubVersion);
  const [changelog, setChangelog] = useState<Extract<PanelItem, { kind: 'changelog' }> | null>(null);
  const openWhatsNew = () => {
    const range = whatsNew.open();
    if (range) setChangelog({ kind: 'changelog', ...range });
  };
  const openHistory = () => {
    // The whole history includes the new notes: the card has done its job.
    whatsNew.dismiss();
    if (data.hubVersion) setChangelog({ kind: 'changelog', from: null, to: data.hubVersion });
  };
  // The new version notice (spec 2026-12-10-new-version-notice): the footer card (hidden per version, and behind
  // "Updated to X") and the ⚙ line share one update.
  const refreshList = live.refresh;
  const updateHub = useCallback(async () => {
    const r = await api.updateHubPlugin();
    await refreshList();
    return r;
  }, [refreshList]);
  const newVersion = useNewVersionNotice(data.newVersion, updateHub);
  // Run sessions of scheduled tasks show only under Schedules (spec 2026-12-12-scheduled-tasks).
  const listed = useMemo(() => data.connected.filter((s) => !s.scheduleId), [data.connected]);
  const listedOthers = useMemo(() => data.others.filter((o) => !o.scheduleId), [data.others]);
  const waiting = useMemo(() => waitingCount(listed, listedOthers), [listed, listedOthers]);
  const sched = useSchedules(schedules !== null);
  const scheduleAttention = attentionCount(sched.data);
  useScheduleNotifications(sched.data, t, (s, r) => (r.sessionId ? openRun(r.sessionId) : openSchedules({ kind: 'detail', id: s.id })));
  // B: the missed runs, asked once per page load when the first list shows some ("Decide later" keeps the banner).
  const [missedAsked, setMissedAsked] = useState(false);
  const missed = useMemo(() => missedRuns(sched.data), [sched.data]);
  useEffect(() => {
    if (sched.data && !missedAsked && missed.length === 0) setMissedAsked(true);
  }, [sched.data, missed.length, missedAsked]);
  const [windowsNotice, setWindowsNotice] = useState(false);
  // Each half has its own, kept while its conversation shows.
  const { editQueued, cancelQueued, resendQueued, restoreQueued, sendQueuedNow } = live;
  const panelOf = usePerSession([selectedId, besideId], (sid) => panelFor(sid, windowsHub), [windowsHub]);
  const queueOf = usePerSession([selectedId, besideId], (sid) => queueFor(sid, live), [editQueued, cancelQueued, resendQueued, restoreQueued, sendQueuedNow]);
  const selected = data.connected.find((s) => s.sessionId === selectedId);
  const beside = besideId ? data.connected.find((s) => s.sessionId === besideId) : undefined;
  /**
   * Resumes asked from this tab, until they end. One that Claude Code turned into a copy (the session then shows
   * `continuedAs`) opens the copy, if the old conversation is still the one shown; opening the old one later
   * keeps it open (its full history is there).
   */
  const resumedFrom = useRef(new Set<string>());
  useEffect(() => {
    for (const sid of [...resumedFrom.current]) {
      const s = data.connected.find((x) => x.sessionId === sid);
      if (!s || s.state !== 'disconnected' || s.resumeError) {
        resumedFrom.current.delete(sid);
        continue;
      }
      const to = s.continuedAs;
      if (!to || !data.connected.some((x) => x.sessionId === to)) continue;
      resumedFrom.current.delete(sid);
      if (selectedId === sid) select(to);
      else if (besideId === sid && to !== selectedId) setBeside(to);
    }
  }, [data.connected, selectedId, besideId, select, setBeside]);
  useAppWindow(select);
  useSystemNotifications(listed, select);
  useWindowSize();
  const [newOpen, setNewOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  /** A message picked in the list search: its conversation opens with the search bar on that text. */
  const [hitSearch, setHitSearch] = useState<{ sid: string; q: string; n: number } | null>(null);
  // A hit opens the bar once: leaving its conversation forgets it, so coming back does not reopen the search.
  useEffect(() => {
    setHitSearch((h) => (h && h.sid !== selectedId && h.sid !== besideId ? null : h));
  }, [selectedId, besideId]);
  /** The short id of a session started from the app: selected as soon as it connects. */
  const [startedBg, setStartedBg] = useState<string | null>(null);
  useEffect(() => {
    if (!startedBg) return;
    const s = data.connected.find((x) => x.bgId === startedBg && x.state !== 'disconnected');
    if (s) {
      select(s.sessionId);
      setStartedBg(null);
    }
  }, [startedBg, data.connected, select]);

  // Side by side: two halves need the room of two (MIN_HALF each) beside the list; a narrower window shows the
  // active one with a switch to the other.
  const viewport = useViewportWidth();
  const areaWidth = mainWidth(viewport, collapsed);
  const wide = fitsTwo(areaWidth);
  useEffect(() => setBesideShown(wide), [wide, setBesideShown]);
  const split = Boolean(selected && beside);
  const sideBySide = split && wide;
  const [ratio, setRatio] = useState(readRatio);
  const area = useRef<HTMLDivElement>(null);
  /** The conversation being dragged from the list (drop targets show meanwhile). */
  const [dragging, setDragging] = useState<string | null>(null);
  const onDragSession = useCallback((sid: string | null) => {
    // Next tick: a change of the page while the browser starts the drag may cancel it.
    setTimeout(() => setDragging(sid), 0);
  }, []);
  useEffect(() => {
    if (!dragging) return;
    // A drag that ends anywhere (or whose row went away meanwhile) takes the targets down.
    const end = () => setDragging(null);
    document.addEventListener('dragend', end);
    document.addEventListener('drop', end);
    return () => {
      document.removeEventListener('dragend', end);
      document.removeEventListener('drop', end);
    };
  }, [dragging]);
  /** Opens `sid` beside the open conversation, as the active half; it replaces the other half if there are two. */
  const openBeside = (sid: string) => {
    setDragging(null);
    const cur = selectedId;
    if (!cur || sid === cur) return;
    if (sid === besideId) return activate(sid);
    // The open conversation keeps its place (left when it is alone); the new one takes the other side.
    const curLeft = besideId ? !besideLeft : true;
    setFocusRequest(null);
    setBeside(cur);
    setBesideLeft(curLeft);
    selectSession(sid);
  };
  /** A conversation dropped on a half (two shown) takes that half, as the active one. */
  const dropOn = (target: string, sid: string) => {
    setDragging(null);
    if (sid === selectedId || sid === besideId) return;
    if (target === selectedId) return select(sid);
    setBeside(sid);
    swapBeside();
    setBesideLeft((l) => !l);
  };
  /** Closes the half showing `sid`: the other one stays, alone, with the focus. */
  const closeSide = (sid: string) => {
    const other = sid === selectedId ? besideId : selectedId;
    if (!other) return;
    setBeside(null);
    if (sid === selectedId) selectSession(other);
    setFocusRequest({ sid: other, kind: 'view', n: Date.now() });
  };
  // The split is remembered: restored once the first list shows both (one gone: back to the other alone).
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || data.connected.length === 0) return;
    restored.current = true;
    const stored = readSplit();
    if (!stored) return;
    const [act, other] = stored.active === 'left' ? [stored.left, stored.right] : [stored.right, stored.left];
    const has = (sid: string) => data.connected.some((s) => s.sessionId === sid && !s.scheduleId);
    const sel = selectedId;
    // Something else was asked for already (/cc for another conversation): that one shows, alone.
    if (sel && sel !== act && sel !== other) return;
    if (has(act) && has(other)) {
      const front = sel ?? act;
      const back = front === act ? other : act;
      setBeside(back);
      setBesideLeft(back === stored.left);
      selectSession(front);
    } else {
      saveSplit(null);
      const rest = has(act) ? act : has(other) ? other : null;
      if (!sel && rest) selectSession(rest);
    }
  }, [data.connected, selectedId, setBeside, selectSession]);
  useEffect(() => {
    if (!restored.current) return;
    if (selectedId && besideId) {
      const [left, right] = besideLeft ? [besideId, selectedId] : [selectedId, besideId];
      saveSplit({ left, right, active: besideLeft ? 'right' : 'left' });
    } else if (!parked.current) saveSplit(null);
  }, [selectedId, besideId, besideLeft]);

  const pendingId = selected?.pendingQuestion?.toolUseId;
  useEffect(() => {
    // `/cc answers on|off` is typed in the terminal, so re-read the setting whenever a question shows up.
    api
      .getConfig()
      .then((c) => {
        setAnswersFromApp(Boolean(c.answersFromApp));
        setTerminalAvailable(c.terminal === true);
        setWindowsHub(c.platform === 'win32');
      })
      .catch(() => {});
  }, [pendingId, selectedId]);

  /** The conversation `s` in its half (or alone): the same view and actions for either half. */
  const renderChat = (s: SessionView, active: boolean) => (
    <ChatView
      key={hitSearch?.sid === s.sessionId ? `${s.sessionId}:${hitSearch.n}` : s.sessionId}
      initialSearch={hitSearch?.sid === s.sessionId ? hitSearch.q : undefined}
      session={s}
      usage={data.usage}
      hubVersion={data.hubVersion}
      events={eventsById[s.sessionId] ?? NO_EVENTS}
      pending={pending[s.sessionId] ?? NO_PENDING}
      loading={Boolean(loadingIds[s.sessionId])}
      loadFailed={Boolean(loadFailed[s.sessionId])}
      onReload={() => reload(s.sessionId)}
      onSend={(text, opts) => send(s.sessionId, text, opts)}
      onUpload={(file) => api.uploadAttachment(s.sessionId, file)}
      onRetry={(id) => void retry(s.sessionId, id)}
      onQueue={queueOf(s.sessionId)}
      answersFromApp={answersFromApp}
      terminalAvailable={terminalAvailable}
      onAnswer={(id, answers) => api.answerQuestion(s.sessionId, id, answers)}
      onRelease={(id) => api.releaseQuestion(s.sessionId, id)}
      onRename={(name) => api.renameSession(s.sessionId, name)}
      onRemove={() => live.remove(s.sessionId)}
      onPin={async (pinned) => {
        await api.pinSession(s.sessionId, pinned);
        await live.refresh();
      }}
      onDisconnect={async () => {
        await api.disconnectSession(s.sessionId);
        await live.refresh();
      }}
      onSetBackground={(bg) => api.setBackground(s.sessionId, bg)}
      onUploadBackground={(file) => api.uploadBackgroundImage(s.sessionId, file)}
      onLoadBackgroundImage={() => api.getBackgroundImage(s.sessionId)}
      onResume={async () => {
        const sid = s.sessionId;
        resumedFrom.current.add(sid);
        try {
          await api.resumeSession(sid);
        } catch (e) {
          resumedFrom.current.delete(sid);
          throw e;
        }
        await live.refresh();
      }}
      onOpenSession={select}
      nameOf={(sid) => data.connected.find((s) => s.sessionId === sid)?.name}
      onCommand={windowsHub ? undefined : (text) => api.sendCommand(s.sessionId, text)}
      onSwitchMode={windowsHub ? undefined : async (mode, ticket) => {
        const sid = s.sessionId;
        try {
          return ticket ? await api.terminalSwitchMode(sid, ticket, mode) : await api.switchPermissionMode(sid, mode);
        } finally {
          // The hub stored the mode it read on screen, on success and on failure alike.
          void live.refresh();
        }
      }}
      onOpenTerminal={() => api.openTerminal(s.sessionId)}
      onUpdatePlugin={async () => {
        const r = await api.updatePlugin(s.sessionId);
        await live.refresh();
        return r;
      }}
      onStop={async () => {
        await api.stopSession(s.sessionId);
        await live.refresh();
      }}
      onRespawn={async () => {
        await api.respawnSession(s.sessionId);
        await live.refresh();
      }}
      onRmBackground={() => live.remove(s.sessionId, api.rmSession)}
      onExport={async (format, name) => {
        // The whole conversation, fresh from the hub; what the app holds when the hub does not answer.
        const all = await api.getEvents(s.sessionId).catch(() => eventsById[s.sessionId] ?? []);
        exportConversation(format, { ...s, name }, all, lang);
      }}
      panel={panelOf(s.sessionId)}
      sides={api.sideApi(s.sessionId)}
      focusRequest={focusRequest?.sid === s.sessionId ? focusRequest : undefined}
      active={active}
      onCloseSide={split ? () => closeSide(s.sessionId) : undefined}
      onBack={() => {
        const back = s.scheduleId ? runBack.current : null;
        if (back) openSchedules(back);
        else select(null);
      }}
    />
  );
  /** One half (or the only conversation): a click or the focus in the other half makes that one the active half. */
  const renderHalf = (s: SessionView, place: 'left' | 'right' | 'only') => {
    const active = s.sessionId === selectedId;
    return (
      <div
        key={s.sessionId}
        data-half={place}
        data-active={split ? String(active) : undefined}
        onPointerDownCapture={active ? undefined : () => activate(s.sessionId)}
        onFocusCapture={active ? undefined : () => activate(s.sessionId)}
        className="relative flex min-h-0 min-w-0 flex-col"
        style={place === 'left' ? { flex: `0 0 ${clampRatio(ratio, areaWidth) * 100}%` } : { flex: '1 1 0%' }}
      >
        {renderChat(s, active)}
        {/* The active half: a thin accent frame over it, above the header and the background. */}
        {sideBySide && active && (
          <div aria-hidden="true" data-testid="active-frame" className="pointer-events-none absolute inset-0 z-[1] ring-2 ring-inset ring-accent/55" />
        )}
        {sideBySide && dragging && dragging !== selectedId && dragging !== besideId && (
          <DropZone kind="here" onDrop={(sid) => dropOn(s.sessionId, sid)} className="inset-0" />
        )}
      </div>
    );
  };
  /**
   * The conversation area: one conversation, or two side by side with the divider (only the active one when narrow,
   * with a switch above). The halves are keyed children of one box, so a conversation keeps its state when the
   * other one opens or closes beside it.
   */
  const renderChats = (one: SessionView) => {
    const pair = split && beside ? (besideLeft ? [beside, one] : [one, beside]) : [one];
    const children = sideBySide
      ? [renderHalf(pair[0], 'left'), <SplitDivider key="divider" ratio={clampRatio(ratio, areaWidth)} area={area} width={areaWidth} onRatio={setRatio} onCommit={saveRatio} />, renderHalf(pair[1], 'right')]
      : [renderHalf(one, 'only')];
    if (!sideBySide && dragging && dragging !== one.sessionId) {
      children.push(<DropZone key="drop" kind="beside" onDrop={openBeside} className="inset-y-0 right-0 w-[45%] min-w-[180px]" />);
    }
    return (
      <>
        {split && !sideBySide && (
          <div data-testid="split-switch" role="group" aria-label={t('ui.split.switchLabel')} className="flex items-center gap-1 border-b border-line bg-surface px-2 py-1.5">
            {pair.map((s) => {
              const shown = s.sessionId === one.sessionId;
              return (
                <button
                  key={s.sessionId}
                  type="button"
                  aria-pressed={shown}
                  aria-label={shown ? s.name : t('ui.split.showOther', { name: s.name })}
                  title={shown ? undefined : t('ui.split.showOther', { name: s.name })}
                  onClick={shown ? undefined : () => activate(s.sessionId)}
                  className="flex h-9 min-w-0 flex-1 items-center justify-center gap-2 rounded-[10px] px-3 text-[13px] text-muted hover:bg-field aria-pressed:bg-selected aria-pressed:font-semibold aria-pressed:text-ink"
                >
                  <span className="truncate">{s.name}</span>
                  {!shown && (unread.counts[s.sessionId] ?? 0) > 0 && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-accent" />}
                </button>
              );
            })}
          </div>
        )}
        <div ref={area} data-testid={sideBySide ? 'split' : undefined} className="relative flex min-h-0 min-w-0 flex-1">
          {children}
        </div>
      </>
    );
  };

  return (
    <div className="flex h-full">
      <SceneSettingsHost />
      {!missedAsked && missed.length > 0 && (
        <MissedDialog
          items={missed}
          onDecide={async (item, action) => {
            try {
              await api.decideMissed(item.schedule.id, item.run.id, action);
            } catch (e) {
              // Already answered (a manual run covered it, or another tab): drop it from the dialog, no error.
              if (!isNotMissed(e)) throw e;
            }
            await sched.refresh();
          }}
          onLater={() => setMissedAsked(true)}
        />
      )}
      {windowsNotice && (
        <WindowsNotice
          onClose={(dontShow) => {
            if (dontShow) saveWindowsNoticeSeen();
            setWindowsNotice(false);
          }}
        />
      )}
      {cleanupOpen && (
        <StoppedSessionsDialog
          load={api.listStoppedBackground}
          remove={async (bgId) => {
            await api.rmStoppedBackground(bgId);
            await live.refresh();
          }}
          onClose={() => setCleanupOpen(false)}
        />
      )}
      {newOpen && (
        <NewSessionDialog
          loadFolders={api.listFolders}
          browse={api.browseFolders}
          loadTemplates={api.listTemplates}
          onStart={async (input) => {
            const r = await api.newSession(input);
            if (r.bgId) setStartedBg(r.bgId);
            await live.refresh();
          }}
          onClose={() => setNewOpen(false)}
        />
      )}
      <aside
        className={`h-full w-full shrink-0 border-r border-line md:block ${
          collapsed ? 'md:w-[72px]' : 'md:w-[360px]'
        } ${
          selectedId || overview || schedules || settings ? 'hidden' : 'block'
        }`}
      >
        <SessionList
          connected={listed}
          terminalAvailable={terminalAvailable}
          others={listedOthers}
          usage={data.usage}
          unread={unread.counts}
          selectedId={selectedId}
          besideId={besideId}
          onSelect={select}
          onOpenBeside={openBeside}
          onDragSession={onDragSession}
          error={error}
          claudeMissing={data.claudeMissing === true}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onNewSession={() => setNewOpen(true)}
          onSearch={api.searchAll}
          onOpenHit={(hit, q) => {
            setHitSearch((h) => ({ sid: hit.sessionId, q, n: (h?.n ?? 0) + 1 }));
            select(hit.sessionId);
          }}
          onOverview={() => (overview ? closeOverview() : openOverview())}
          overviewOpen={overview !== null}
          waitingCount={waiting}
          onSchedules={() => {
            if (schedules) return closeSchedules();
            if (sched.data?.experimental && !windowsNoticeSeen()) setWindowsNotice(true);
            openSchedules();
          }}
          schedulesOpen={schedules !== null}
          schedulesCount={scheduleAttention}
          whatsNew={newVersion.footer(whatsNew.card && <WhatsNewCard version={whatsNew.card.version} onOpen={openWhatsNew} onDismiss={whatsNew.dismiss} />)}
          onSettings={() => (settings ? closeSettings() : openSettings())}
          settingsOpen={settings !== null}
        />
      </aside>
      <main className={`min-w-0 flex-1 flex-col ${selectedId || overview || schedules || settings ? 'flex' : 'hidden md:flex'}`}>
        {settings ? (
          <SettingsPage
            onLanguage={onLanguage}
            onClose={closeSettings}
            plugin={PLUGIN_SOURCE}
            version={data.hubVersion}
            onCleanup={() => setCleanupOpen(true)}
            onWhatsNew={data.hubVersion ? openHistory : undefined}
            update={newVersion.menu}
          />
        ) : schedules ? (
          <SchedulesPanel
            data={sched.data}
            failed={sched.failed}
            view={schedulesView}
            onView={setSchedulesView}
            onClose={closeSchedules}
            onOpenRun={openRun}
            actions={SCHEDULE_ACTIONS}
            refresh={sched.refresh}
            askDraft={(messages, draft) => api.draftSchedule(messages, draft)}
          />
        ) : overview ? (
          <OverviewPanel
            connected={listed}
            others={listedOthers}
            unread={unread.counts}
            view={overviewView}
            onView={setOverviewView}
            onOpen={(sid) => openFromOverview(sid, 'view')}
            onReply={(sid) => openFromOverview(sid, 'reply')}
            onClose={closeOverview}
            onConnect={
              windowsHub
                ? undefined
                : async (bgId) => {
                    await api.connectBackground(bgId);
                    await live.refresh();
                  }
            }
            onResume={async (bgId) => {
              await api.respawnBackground(bgId);
              await live.refresh();
            }}
          />
        ) : selected ? (
          renderChats(selected)
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
            <h2 className="font-display text-lg font-semibold">{t('ui.selectConversation')}</h2>
            <p className="text-sm text-muted">{t('ui.selectConversationHint')}</p>
          </div>
        )}
      </main>
      {changelog && (
        <SidePanel
          stack={[changelog]}
          api={NO_FILES}
          onBack={() => setChangelog(null)}
          onClose={() => setChangelog(null)}
          renderOther={(item) =>
            item.kind === 'changelog' ? <ChangelogView key={`${item.from}:${item.to}`} load={api.getChangelog} from={item.from} to={item.to} /> : null
          }
        />
      )}
    </div>
  );
}

export function App() {
  const [lang, setLang] = useState<Language>('en');
  // null while a #pair= code is being traded for the token: nothing authenticated runs until it settles.
  const [token, setToken] = useState<boolean | null>(() => (api.isPairing() ? null : api.hasToken()));

  /** True once this page has run with a token: losing it then means the hub went away, not a bad link. */
  const hadToken = useRef(false);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (token) hadToken.current = true;
  }, [token]);
  useEffect(
    () =>
      api.onAuthLost(() => {
        if (hadToken.current) setEnded(true);
        setToken(false);
      }),
    [],
  );
  // The window /cc (or the launcher) opened closes itself when its hub stops; a tab cannot, so it says so.
  useEffect(
    () =>
      api.onHubStopped(() => {
        setEnded(true);
        if (api.openedByPair()) {
          try {
            window.close();
          } catch {
            /* not allowed: the screen says it can be closed */
          }
        }
      }),
    [],
  );

  useEffect(() => {
    if (token !== null) return;
    let live = true;
    void api.ready().then((ok) => {
      if (live) setToken(ok);
    });
    return () => {
      live = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    api
      .getConfig()
      .then((c) => setLang(c.language))
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const changeLanguage = (l: Language) => {
    setLang(l);
    api.setConfig({ language: l }).catch(() => {});
  };

  return (
    <LangProvider lang={lang}>{token === null ? null : token ? <Shell onLanguage={changeLanguage} /> : ended ? <Ended /> : <NoToken />}</LangProvider>
  );
}
