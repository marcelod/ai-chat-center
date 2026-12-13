import { SceneSettingsHost } from './components/SceneSettingsDialog';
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
import { attentionCount, missedRuns, saveWindowsNoticeSeen, useScheduleNotifications, useSchedules, windowsNoticeSeen } from './schedules';
import { PhoneRequestDialog, PhoneSettingsDialog, type PhoneActions } from './components/PhoneAccess';
import { PhoneOnboarding, realOnboardingDeps } from './components/PhoneOnboarding';
import { PhoneSettings } from './components/PhoneSettings';
import { PHONE_COMMANDS, registerWorker, sendOfflinePage, takeOpenSession, takePairCode } from './phone';
import type { PhoneRequest } from './api';
import { isPhone } from './phoneMode';

/** What ⚙ → Phone calls on the computer (spec 2026-12-13-phone-access). */
const PHONE_ACTIONS: PhoneActions = {
  load: () => api.getPhone(),
  pairCode: () => api.phonePairCode(),
  revoke: (id) => api.revokePhoneDevice(id),
  revokeAll: () => api.revokeAllPhoneDevices(),
  off: () => api.phoneOff(),
  reset: () => api.phoneReset(),
};

/** On a phone, the side panel has the subagents only: files and the session screen stay on the computer. */
function phonePanel(sid: string): PanelApi {
  const p = api.panelApi(sid);
  return { file: NO_FILES.file, ...(p.subagents ? { subagents: p.subagents } : {}), ...(p.subagentEvents ? { subagentEvents: p.subagentEvents } : {}) };
}

/**
 * The computer: the pairing requests of phones, asked as soon as the hub says one came (first pairing only, author
 * decision 4). Answered here whether or not ⚙ → Phone is open.
 */
function usePhoneRequests(enabled: boolean): { request: PhoneRequest | null; answer: (allow: boolean) => void } {
  const [requests, setRequests] = useState<PhoneRequest[]>([]);
  const load = useCallback(() => {
    api
      .getPhone()
      .then((s) => setRequests(Array.isArray(s?.requests) ? s.requests : []))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!enabled) return;
    load();
    const onPhone = () => load();
    window.addEventListener(api.PHONE_EVENT, onPhone);
    return () => window.removeEventListener(api.PHONE_EVENT, onPhone);
  }, [enabled, load]);
  const request = requests[0] ?? null;
  const answer = (allow: boolean) => {
    if (!request) return;
    setRequests((r) => r.filter((x) => x.id !== request.id));
    api.decidePhoneRequest(request.id, allow).then(load, load);
  };
  return { request, answer };
}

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
const NO_EVENTS: ChatEvent[] = [];
const NO_PENDING: PendingMessage[] = [];

function Shell({ onLanguage, phone = false }: { onLanguage: (l: Language) => void; phone?: boolean }) {
  const t = useT();
  const lang = useLang();
  const [phoneOpen, setPhoneOpen] = useState(false);
  const phoneRequests = usePhoneRequests(!phone);
  const [answersFromApp, setAnswersFromApp] = useState(false);
  const [terminalAvailable, setTerminalAvailable] = useState(false);
  // The hub runs on Windows: it cannot type commands into a session nor read its screen yet, so those are hidden.
  const [windowsHub, setWindowsHub] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsedList();
  const live = useLiveSessions();
  const { data, eventsById, pending, unread, selectedId, select: selectSession, send, retry, error, loading, loadFailed, reload } = live;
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
  /** Any selection (list, search hit, notification, /cc, a new session) shows a conversation: the panel closes. */
  const select = useCallback(
    (id: string | null) => {
      setOverview(null);
      setSchedules(null);
      setFocusRequest(null);
      runBack.current = null;
      selectSession(id);
    },
    [selectSession],
  );
  const openOverview = () => {
    overviewButton.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSchedules(null);
    setOverview({ returnTo: selectedId });
    selectSession(null);
  };
  const openSchedules = (view: SchedulesView = INITIAL_SCHEDULES_VIEW) => {
    setOverview(null);
    setSchedulesView(view);
    setSchedules({ returnTo: schedules?.returnTo ?? overview?.returnTo ?? selectedId });
    selectSession(null);
  };
  const closeSchedules = () => {
    const back = schedules?.returnTo;
    setSchedules(null);
    selectSession(back && data.connected.some((s) => s.sessionId === back && !s.scheduleId) ? back : null);
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="schedules-button"]')?.focus(), 0);
  };
  /** A run's conversation, from the Schedules page: its Back returns to the page it was opened from. */
  const openRun = (sid: string) => {
    const view = schedulesView;
    setSchedules(null);
    setOverview(null);
    setFocusRequest(null);
    selectSession(sid);
    runBack.current = view;
  };
  const closeOverview = () => {
    const back = overview?.returnTo;
    setOverview(null);
    selectSession(back && data.connected.some((s) => s.sessionId === back) ? back : null);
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
  const panel = useMemo(() => {
    if (phone) return selectedId ? phonePanel(selectedId) : undefined;
    const p = selectedId ? api.panelApi(selectedId) : undefined;
    if (!p || !windowsHub) return p;
    const { screen: _screen, ...rest } = p;
    return rest;
  }, [selectedId, windowsHub, phone]);
  const { editQueued, cancelQueued, resendQueued, restoreQueued, sendQueuedNow } = live;
  const queueActions = useMemo(
    () =>
      selectedId
        ? {
            edit: (id: string) => editQueued(selectedId, id),
            cancel: (id: string) => cancelQueued(selectedId, id),
            resend: (id: string, text: string, opts?: { now?: boolean }) => resendQueued(selectedId, id, text, opts),
            restore: (id: string) => restoreQueued(selectedId, id),
            now: (id: string) => sendQueuedNow(selectedId, id),
          }
        : undefined,
    [selectedId, editQueued, cancelQueued, resendQueued, restoreQueued, sendQueuedNow],
  );
  const selected = data.connected.find((s) => s.sessionId === selectedId);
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
    }
  }, [data.connected, selectedId, select]);
  useAppWindow(select);
  // A push notification tapped on the phone opens its session (at load, or through the service worker).
  useEffect(() => {
    if (!phone) return;
    const first = takeOpenSession();
    if (first) select(first);
    const onMessage = (e: MessageEvent) => {
      const sid = (e.data as { type?: unknown; sid?: unknown } | null)?.sid;
      if ((e.data as { type?: unknown })?.type === 'open' && typeof sid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(sid)) select(sid);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [phone, select]);
  useSystemNotifications(listed, select);
  useWindowSize();
  const [newOpen, setNewOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  /** A message picked in the list search: its conversation opens with the search bar on that text. */
  const [hitSearch, setHitSearch] = useState<{ sid: string; q: string; n: number } | null>(null);
  // A hit opens the bar once: leaving its conversation forgets it, so coming back does not reopen the search.
  useEffect(() => {
    setHitSearch((h) => (h && h.sid !== selectedId ? null : h));
  }, [selectedId]);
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

  return (
    <div className="flex h-full">
      <SceneSettingsHost />
      {phoneOpen && <PhoneSettingsDialog actions={PHONE_ACTIONS} windows={windowsHub} onClose={() => setPhoneOpen(false)} />}
      {phoneRequests.request && <PhoneRequestDialog request={phoneRequests.request} onAnswer={phoneRequests.answer} />}
      {!missedAsked && missed.length > 0 && (
        <MissedDialog
          items={missed}
          onDecide={async (item, action) => {
            await api.decideMissed(item.schedule.id, item.run.id, action);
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
          selectedId || overview || schedules ? 'hidden' : 'block'
        }`}
      >
        <SessionList
          connected={listed}
          terminalAvailable={terminalAvailable}
          others={listedOthers}
          usage={data.usage}
          hubVersion={data.hubVersion}
          unread={unread.counts}
          selectedId={selectedId}
          onSelect={select}
          onLanguage={onLanguage}
          error={error}
          claudeMissing={data.claudeMissing === true}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onNewSession={phone ? undefined : () => setNewOpen(true)}
          onCleanup={phone ? undefined : () => setCleanupOpen(true)}
          onSearch={api.searchAll}
          onOpenHit={(hit, q) => {
            setHitSearch((h) => ({ sid: hit.sessionId, q, n: (h?.n ?? 0) + 1 }));
            select(hit.sessionId);
          }}
          onOverview={() => (overview ? closeOverview() : openOverview())}
          overviewOpen={overview !== null}
          waitingCount={waiting}
          onSchedules={
            phone
              ? undefined
              : () => {
                  if (schedules) return closeSchedules();
                  if (sched.data?.experimental && !windowsNoticeSeen()) setWindowsNotice(true);
                  openSchedules();
                }
          }
          schedulesOpen={schedules !== null}
          schedulesCount={scheduleAttention}
          whatsNew={
            phone
              ? whatsNew.card && <WhatsNewCard version={whatsNew.card.version} onOpen={openWhatsNew} onDismiss={whatsNew.dismiss} />
              : newVersion.footer(whatsNew.card && <WhatsNewCard version={whatsNew.card.version} onOpen={openWhatsNew} onDismiss={whatsNew.dismiss} />)
          }
          hubUpdate={phone ? undefined : newVersion.menu}
          onPhone={phone ? undefined : () => setPhoneOpen(true)}
          phoneSettings={phone ? <PhoneSettings /> : undefined}
          onWhatsNew={data.hubVersion ? openHistory : undefined}
        />
      </aside>
      <main className={`min-w-0 flex-1 flex-col ${selectedId || overview || schedules ? 'flex' : 'hidden md:flex'}`}>
        {schedules ? (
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
              windowsHub || phone
                ? undefined
                : async (bgId) => {
                    await api.connectBackground(bgId);
                    await live.refresh();
                  }
            }
            onResume={
              phone
                ? undefined
                : async (bgId) => {
                    await api.respawnBackground(bgId);
                    await live.refresh();
                  }
            }
          />
        ) : selected ? (
          <ChatView
            key={hitSearch?.sid === selected.sessionId ? `${selected.sessionId}:${hitSearch.n}` : selected.sessionId}
            initialSearch={hitSearch?.sid === selected.sessionId ? hitSearch.q : undefined}
            session={selected}
            usage={data.usage}
            hubVersion={data.hubVersion}
            events={eventsById[selected.sessionId] ?? NO_EVENTS}
            pending={pending[selected.sessionId] ?? NO_PENDING}
            loading={loading}
            loadFailed={Boolean(loadFailed[selected.sessionId])}
            onReload={() => reload(selected.sessionId)}
            onSend={(text, opts) => send(selected.sessionId, text, opts)}
            onUpload={(file) => api.uploadAttachment(selected.sessionId, file)}
            onRetry={(id) => void retry(selected.sessionId, id)}
            onQueue={queueActions}
            answersFromApp={answersFromApp}
            terminalAvailable={terminalAvailable}
            onAnswer={(id, answers) => api.answerQuestion(selected.sessionId, id, answers)}
            onRelease={(id) => api.releaseQuestion(selected.sessionId, id)}
            onRename={(name) => api.renameSession(selected.sessionId, name)}
            onRemove={phone ? undefined : () => live.remove(selected.sessionId)}
            onPin={async (pinned) => {
              await api.pinSession(selected.sessionId, pinned);
              await live.refresh();
            }}
            onDisconnect={
              phone
                ? undefined
                : async () => {
                    await api.disconnectSession(selected.sessionId);
                    await live.refresh();
                  }
            }
            onSetBackground={(bg) => api.setBackground(selected.sessionId, bg)}
            onUploadBackground={(file) => api.uploadBackgroundImage(selected.sessionId, file)}
            onLoadBackgroundImage={() => api.getBackgroundImage(selected.sessionId)}
            onResume={
              phone
                ? undefined
                : async () => {
                    const sid = selected.sessionId;
                    resumedFrom.current.add(sid);
                    try {
                      await api.resumeSession(sid);
                    } catch (e) {
                      resumedFrom.current.delete(sid);
                      throw e;
                    }
                    await live.refresh();
                  }
            }
            onOpenSession={select}
            nameOf={(sid) => data.connected.find((s) => s.sessionId === sid)?.name}
            onCommand={windowsHub ? undefined : (text) => api.sendCommand(selected.sessionId, text)}
            phoneCommands={phone ? PHONE_COMMANDS : undefined}
            onOpenTerminal={phone ? undefined : () => api.openTerminal(selected.sessionId)}
            onUpdatePlugin={
              phone
                ? undefined
                : async () => {
                    const r = await api.updatePlugin(selected.sessionId);
                    await live.refresh();
                    return r;
                  }
            }
            onStop={async () => {
              await api.stopSession(selected.sessionId);
              await live.refresh();
            }}
            onRespawn={
              phone
                ? undefined
                : async () => {
                    await api.respawnSession(selected.sessionId);
                    await live.refresh();
                  }
            }
            onRmBackground={phone ? undefined : () => live.remove(selected.sessionId, api.rmSession)}
            onExport={async (format, name) => {
              // The whole conversation, fresh from the hub; what the app holds when the hub does not answer.
              const all = await api.getEvents(selected.sessionId).catch(() => eventsById[selected.sessionId] ?? []);
              exportConversation(format, { ...selected, name }, all, lang);
            }}
            panel={panel}
            focusRequest={focusRequest?.sid === selected.sessionId ? focusRequest : undefined}
            onBack={() => {
              const back = selected.scheduleId ? runBack.current : null;
              if (back) openSchedules(back);
              else select(null);
            }}
          />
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
  return isPhone() ? <PhoneApp /> : <ComputerApp />;
}

/** The phone's language before it is paired: the browser's (the computer's setting once paired). */
const browserLang = (): Language => (typeof navigator !== 'undefined' && /^pt/i.test(navigator.language) ? 'pt-BR' : 'en');

/** Hands the offline page to the service worker in the current language (the app's strings, spec 2026-12-13). */
function OfflinePage({ reg }: { reg: Promise<ServiceWorkerRegistration | null> }) {
  const t = useT();
  const lang = useLang();
  useEffect(() => {
    void reg.then((r) => sendOfflinePage(r, t('ui.phone.offline.title'), t('ui.phone.offline.body'), lang));
  }, [reg, t, lang]);
  return null;
}

function PhoneMessage({ title, body, reload = false }: { title: string; body: string; reload?: boolean }) {
  const t = useT();
  return (
    <main className="flex h-full items-center justify-center p-4">
      <div className="max-w-md rounded-2xl border border-line bg-surface p-6">
        <h1 className="font-display text-xl font-semibold">{t(title)}</h1>
        <p className="mt-2 text-sm text-muted">{t(body)}</p>
        {reload && (
          <button type="button" onClick={() => window.location.reload()} className="mt-4 min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast">
            {t('ui.phone.onboard.reload')}
          </button>
        )}
      </div>
    </main>
  );
}

/**
 * The app on a paired phone (spec 2026-12-13-phone-access): onboarding until the device is paired, then the same
 * app with what stays on the computer hidden.
 */
function PhoneApp() {
  const [lang, setLang] = useState<Language>(browserLang);
  const [pairCode] = useState(() => takePairCode());
  const [state, setState] = useState<'checking' | 'paired' | 'unpaired' | 'down' | 'ended'>('checking');
  const [reg] = useState(() => registerWorker());
  useEffect(() => {
    // A code from the QR goes through the onboarding even on a paired phone: pairing again renews its access.
    void api.checkPhone().then((r) => setState(r === 'paired' && !pairCode ? 'paired' : r === 'unreachable' ? 'down' : 'unpaired'));
  }, [pairCode]);
  useEffect(() => api.onAuthLost(() => setState((s) => (s === 'paired' ? 'unpaired' : s))), []);
  useEffect(() => api.onHubStopped(() => setState('ended')), []);
  useEffect(() => {
    if (state !== 'paired') return;
    api
      .getConfig()
      .then((c) => setLang(c.language))
      .catch(() => {});
  }, [state]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const deps = useMemo(() => realOnboardingDeps(async () => (await reg) !== null), [reg]);
  return (
    <LangProvider lang={lang}>
      <OfflinePage reg={reg} />
      {state === 'paired' ? (
        <Shell onLanguage={setLang} phone />
      ) : state === 'unpaired' ? (
        <PhoneOnboarding pairCode={pairCode} deps={deps} onPaired={() => window.location.replace('/')} />
      ) : state === 'down' ? (
        <PhoneMessage title="ui.phone.offline.title" body="ui.phone.onboard.down" reload />
      ) : state === 'ended' ? (
        <PhoneMessage title="ui.phone.ended.title" body="ui.phone.ended.body" reload />
      ) : null}
    </LangProvider>
  );
}

function ComputerApp() {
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
