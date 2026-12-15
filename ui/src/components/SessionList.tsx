import { useEffect, useState, type ReactNode } from 'react';
import type { SearchHit } from '@shared/search';
import { MIN_QUERY } from '@shared/search';
import type { LiveSession, OtherSession, SessionView, Usage } from '@shared/types';
import { formatTime, initials, previewText } from '../format';
import { useLang, useT, type T } from '../i18n';
import { Logo } from './Logo';
import { avatarStyle } from './backgrounds';
import { AlarmIcon, ChevronIcon, GridIcon, PanelIcon, PinIcon, SearchIcon, WarningIcon } from './icons';
import { SettingsMenu, type HubUpdate } from './SettingsMenu';
import { UsageMeter } from './UsageMeter';
import type { Language } from '../api';
import { groupActivity, groupByProject, placeLabel, type SessionGroup } from '../groups';
import { toggleClosedGroup, useClosedGroups, useGroupByProject, useTerminalModeIds } from '../prefs';

type Props = {
  /** Terminal mode is available: a conversation in it says so instead of its last message. */
  terminalAvailable?: boolean;
  connected: SessionView[];
  others: OtherSession[];
  /** The account's rate-limit usage, when `/cc usage on` records it. */
  usage?: Usage;
  /** Version of the hub, shown in the settings menu. */
  hubVersion?: string;
  unread: Record<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onLanguage: (l: Language) => void;
  error?: boolean;
  /** The hub cannot find the `claude` command (SessionsResponse.claudeMissing). */
  claudeMissing?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Opens the new session dialog (spec 2026-11-25-app-batch). */
  onNewSession?: () => void;
  /** Opens the cleanup of stopped background sessions (spec 2026-11-26-stop-respawn-rm). */
  onCleanup?: () => void;
  /** Searches the messages of every conversation (same spec); without it the box filters names only. */
  /** The signal aborts the request when the query changes (spec 2026-12-01-perf-search). */
  onSearch?: (q: string, signal?: AbortSignal) => Promise<SearchHit[]>;
  onOpenHit?: (hit: SearchHit, q: string) => void;
  /** Opens or closes the overview panel (spec 2026-12-02-overview-panel); absent: no button. */
  onOverview?: () => void;
  overviewOpen?: boolean;
  /** Sessions waiting for the author (the panel's "Waiting for you" count), shown on the button. */
  waitingCount?: number;
  /** Opens or closes the Schedules page (spec 2026-12-12-scheduled-tasks); absent: no button. */
  onSchedules?: () => void;
  schedulesOpen?: boolean;
  /** Schedules that need the author (failed, waiting, a missed run to decide), shown on the button. */
  schedulesCount?: number;
  /** The "What's new" card, above the footer (hidden in the collapsed list). */
  whatsNew?: ReactNode;
  /** Opens the whole changelog (the link in the settings menu). */
  onWhatsNew?: () => void;
  /** A newer version than the one installed, for the settings menu line (spec 2026-12-10-new-version-notice). */
  hubUpdate?: HubUpdate;
};

/** Pause after the last key before searching the messages. */
export const SEARCH_DEBOUNCE_MS = 300;

/** "1 subagent working" / "{n} subagents working". */
const agentsWorking = (t: T, n: number) => (n === 1 ? t('ui.panel.agentsWorkingOne') : t('ui.panel.agentsWorking', { n }));

const dotColor: Record<SessionView['state'], string> = {
  busy: 'bg-busy',
  idle: 'bg-idle',
  waiting: 'bg-waiting',
  disconnected: 'bg-disconnected',
};

type GroupItem = { group: SessionGroup; open: boolean };

/** Pinned rows, then each group's header followed by its rows when open. */
function groupedItems(sessions: SessionView[], closed: string[]): (SessionView | GroupItem)[] {
  const { pinned, groups } = groupByProject(sessions);
  const out: (SessionView | GroupItem)[] = [...pinned];
  for (const group of groups) {
    const open = !closed.includes(group.key);
    out.push({ group, open });
    if (open) out.push(...group.sessions);
  }
  return out;
}

function GroupHeader({ item: { group, open }, unread }: { item: GroupItem; unread: Record<string, number> }) {
  const t = useT();
  const act = groupActivity(group, unread);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        data-group={group.key}
        title={group.path}
        onClick={() => toggleClosedGroup(group.key)}
        className="flex min-h-11 w-full items-center gap-2 px-4 text-left text-sm font-semibold text-muted hover:bg-field"
      >
        <ChevronIcon width={16} height={16} className={`shrink-0 ${open ? 'rotate-90' : ''}`} />
        <span className="min-w-0 flex-1 truncate">
          {group.name} <span className="font-normal">({group.sessions.length})</span>
        </span>
        {!open && act.busy && (
          <>
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-busy" />
            <span className="sr-only">, {t('ui.group.busy')}</span>
          </>
        )}
        {!open && act.agents > 0 && (
          <>
            <span
              aria-hidden="true"
              title={agentsWorking(t, act.agents)}
              className="flex h-5 shrink-0 items-center gap-1 rounded-full border border-busy px-1.5 text-[11px] font-semibold text-busy-text"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-busy" />
              {act.agents}
            </span>
            <span className="sr-only">, {agentsWorking(t, act.agents)}</span>
          </>
        )}
        {!open && act.unread > 0 && (
          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-contrast">
            <span aria-hidden="true">{act.unread > 99 ? '99+' : act.unread}</span>
            <span className="sr-only">, {t('ui.unread', { n: act.unread })}</span>
          </span>
        )}
      </button>
    </li>
  );
}

/** The footer's grid button: opens the overview panel; the orange count is how many sessions wait (hidden at 0). */
function OverviewButton({ open, count, collapsed, onClick }: { open: boolean; count: number; collapsed: boolean; onClick: () => void }) {
  const t = useT();
  const label = count > 0 ? t('ui.overview.openWaiting', { n: count }) : t('ui.overview.open');
  return (
    <button
      type="button"
      data-testid="overview-button"
      aria-label={label}
      aria-pressed={open}
      title={t('ui.overview.open')}
      onClick={onClick}
      className={`relative my-2 flex h-10 w-11 shrink-0 items-center justify-center rounded-[10px] ${collapsed ? '' : 'ml-3'} ${
        open ? 'bg-selected text-accent ring-2 ring-inset ring-accent' : 'text-muted hover:bg-field'
      }`}
    >
      <GridIcon width={18} height={18} />
      {count > 0 && (
        <span
          aria-hidden="true"
          data-testid="overview-count"
          className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-waiting px-1 text-[10.5px] font-bold text-accent-contrast ring-2 ring-surface"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}

/** The footer's alarm clock: opens the Schedules page; the red count is how many schedules need the author. */
function SchedulesButton({ open, count, collapsed, onClick }: { open: boolean; count: number; collapsed: boolean; onClick: () => void }) {
  const t = useT();
  const label = count > 0 ? t('ui.schedules.openAttention', { n: count }) : t('ui.schedules.open');
  return (
    <button
      type="button"
      data-testid="schedules-button"
      aria-label={label}
      aria-pressed={open}
      title={t('ui.schedules.open')}
      onClick={onClick}
      className={`relative my-2 flex h-10 w-11 shrink-0 items-center justify-center rounded-[10px] ${collapsed ? '' : 'ml-1'} ${
        open ? 'bg-selected text-accent ring-2 ring-inset ring-accent' : 'text-muted hover:bg-field'
      }`}
    >
      <AlarmIcon width={18} height={18} />
      {count > 0 && (
        <span
          aria-hidden="true"
          data-testid="schedules-count"
          className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10.5px] font-bold text-white ring-2 ring-surface"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}

export function SessionList({ connected, others: allOthers, usage, hubVersion, unread, selectedId, onSelect, onLanguage, error, claudeMissing = false, collapsed = false, onToggleCollapsed, onNewSession, onCleanup, onSearch, onOpenHit, onOverview, overviewOpen = false, waitingCount = 0, onSchedules, schedulesOpen = false, schedulesCount = 0, terminalAvailable = false, whatsNew, onWhatsNew, hubUpdate }: Props) {
  const t = useT();
  const terminalIds = useTerminalModeIds();
  // The hub also lists background sessions not connected (for the overview panel); this section keeps the
  // interactive ones, whose hint ("/cc in the terminal") fits them.
  const others = allOthers.filter((o): o is LiveSession => o.kind === 'interactive' && !('stopped' in o));
  const lang = useLang();
  const [query, setQuery] = useState('');
  const [showOthers, setShowOthers] = useState(false);
  const q = query.trim().toLowerCase();
  const found = q && !collapsed
    ? connected.filter((s) => s.name.toLowerCase().includes(q) || s.cwd.toLowerCase().includes(q))
    : connected;
  const [hits, setHits] = useState<{ q: string; list: SearchHit[] } | null>(null);
  const deep = q.length >= MIN_QUERY && !collapsed && onSearch ? query.trim() : '';
  useEffect(() => {
    if (!deep || !onSearch) {
      setHits(null);
      return;
    }
    // Wait for a pause in typing, and cancel the request of an older query: its answer never replaces a newer one.
    let live = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      onSearch(deep, ctrl.signal)
        .then((list) => live && setHits({ q: deep, list }))
        .catch(() => live && setHits({ q: deep, list: [] }));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [deep, onSearch]);
  const shownHits = hits && hits.q === deep ? hits.list : [];
  // Pinned first; the hub's order holds inside each group.
  const rows = [...found.filter((s) => s.pinned), ...found.filter((s) => !s.pinned)];
  // Group by project (spec 2026-11-27-group-by-project): not while searching nor in the icon-only list.
  const groupOn = useGroupByProject();
  const closedGroups = useClosedGroups();
  const grouped = groupOn && !q && !collapsed;
  const items: (SessionView | GroupItem)[] = grouped ? groupedItems(found, closedGroups) : rows;

  return (
    <div className="flex h-full flex-col bg-surface">
      <header className={`flex items-center gap-2 pb-2 pt-4 ${collapsed ? 'justify-center px-2' : 'px-4'}`}>
        {!collapsed && (
          <>
            <Logo size={32} />
            <h1 className="min-w-0 flex-1 truncate whitespace-nowrap font-display text-lg font-semibold">{t('ui.title')}</h1>
            {onNewSession && (
              <button
                type="button"
                onClick={onNewSession}
                aria-label={t('ui.newSession.open')}
                title={t('ui.newSession.open')}
                className="flex h-11 w-10 shrink-0 items-center justify-center rounded-[10px] text-2xl leading-none text-muted hover:bg-field"
              >
                <span aria-hidden="true">+</span>
              </button>
            )}
            <SettingsMenu onLanguage={onLanguage} usageHint={!usage?.fiveHour} version={hubVersion} onCleanup={onCleanup} onWhatsNew={onWhatsNew} update={hubUpdate} />
          </>
        )}
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? t('ui.expandList') : t('ui.collapseList')}
            title={collapsed ? t('ui.expandList') : t('ui.collapseList')}
            className="hidden h-11 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:flex"
          >
            <PanelIcon width={20} height={20} className={collapsed ? 'rotate-180' : ''} />
          </button>
        )}
      </header>

      {!collapsed && (
        <div className="px-4 py-2">
          <div className="flex h-11 items-center gap-2 rounded-[10px] bg-field px-3 text-muted focus-within:ring-2 focus-within:ring-accent">
            <SearchIcon width={18} height={18} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('ui.search')}
              aria-label={t('ui.search')}
              className="h-full flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
            />
          </div>
        </div>
      )}

      {error && !collapsed && <p className="px-4 py-1 text-xs text-waiting-text">{t('ui.loadError')}</p>}
      {claudeMissing && !error && !collapsed && (
        <p role="alert" data-testid="claude-missing" className="mx-3 my-1 rounded-lg border border-banner-border bg-banner-bg px-3 py-2 text-xs text-waiting-text">
          {t('ui.claudeMissing')}
        </p>
      )}

      <ul className="flex-1 overflow-y-auto">
        {items.map((item) => {
          if ('group' in item) return <GroupHeader key={`group:${item.group.key}`} item={item} unread={unread} />;
          const s = item;
          const selected = s.sessionId === selectedId;
          const n = unread[s.sessionId] ?? 0;
          // Inside a project group: the worktree or subfolder the conversation runs in (none at the root).
          const place = grouped && !s.pinned ? placeLabel(s) : null;
          const agents = s.state === 'disconnected' ? 0 : (s.agentsWorking ?? 0);
          return (
            <li key={s.sessionId}>
              <button
                type="button"
                data-session={s.sessionId}
                data-state={s.state}
                aria-current={selected || undefined}
                onClick={() => onSelect(s.sessionId)}
                title={collapsed ? s.name : undefined}
                className={`flex min-h-[64px] w-full items-center py-2 text-left ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-4'
                } ${
                  selected ? 'bg-selected' : 'hover:bg-field'
                }`}
              >
                <span
                  data-avatar
                  className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-avatar text-sm font-semibold text-avatar-text"
                  style={avatarStyle(s.background)}
                >
                  <span aria-hidden="true">{initials(s.name)}</span>
                  {/* What belongs to the session sits on the avatar: its state dot, or the count of subagents working in
                      its place; what is for the person (unread) stays on the right (design round 0.12.0). */}
                  {agents > 0 ? (
                    <span
                      aria-hidden="true"
                      data-agents
                      title={agentsWorking(t, agents)}
                      className="absolute -bottom-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-busy px-1 text-[10px] font-bold leading-none text-[#14161c]"
                    >
                      {agents > 99 ? '99+' : agents}
                    </span>
                  ) : (
                    <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface ${dotColor[s.state]}`} />
                  )}
                  {collapsed && <span className="sr-only">{s.name}. </span>}
                  {collapsed && n > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-contrast">
                      <span aria-hidden="true">{n > 99 ? '99+' : n}</span>
                      <span className="sr-only">{t('ui.unread', { n })}. </span>
                    </span>
                  )}
                  <span className="sr-only">
                    {s.waitingKind === 'question' ? t('ui.question.statusAria') : t(`ui.state.${s.state}`)}
                    {(s.agentsWorking ?? 0) > 0 && s.state !== 'disconnected' ? `, ${agentsWorking(t, s.agentsWorking!)}` : ''}
                  </span>
                </span>
                {!collapsed && (
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="flex-1 truncate text-[15px] font-bold">{s.name}</span>
                    {place && (
                      <span
                        data-place
                        title={s.cwd}
                        className="max-w-[40%] shrink truncate self-center rounded-md border border-line px-1.5 text-[11px] leading-[18px] text-muted"
                      >
                        {place}
                      </span>
                    )}
                    {s.pinned && (
                      <>
                        <PinIcon width={14} height={14} className="shrink-0 text-muted" />
                        <span className="sr-only">{t('ui.pinned')}</span>
                      </>
                    )}
                    {s.lastEvent && (
                      <time dateTime={s.lastEvent.ts} className={`shrink-0 text-xs ${n > 0 ? 'font-semibold text-accent' : 'text-muted'}`}>
                        {formatTime(s.lastEvent.ts, lang, t)}
                      </time>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    {s.state === 'waiting' && <WarningIcon data-waiting-icon width={14} height={14} className="-mr-1 shrink-0 text-waiting-text" />}
                    <span
                      className={`flex-1 truncate text-sm ${s.state === 'waiting' ? 'text-waiting-text' : 'text-muted'}`}
                    >
                      {terminalAvailable && s.bgId && s.state !== 'disconnected' && terminalIds.includes(s.sessionId) ? t('ui.terminal.inList') : previewText(s, t)}
                    </span>
                    {n > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-contrast">
                        <span aria-hidden="true">{n}</span>
                        <span className="sr-only">{t('ui.unread', { n })}</span>
                      </span>
                    )}
                  </span>
                </span>
                )}
              </button>
            </li>
          );
        })}
        {rows.length === 0 && shownHits.length === 0 && !collapsed && (
          <li className="px-4 py-6 text-sm text-muted">{q ? t('ui.noResults') : t('ui.empty')}</li>
        )}
        {shownHits.length > 0 && (
          <li>
            <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">{t('ui.searchMessages')}</p>
            <ul aria-label={t('ui.searchMessages')}>
              {shownHits.map((h) => (
                <li key={`${h.sessionId}:${h.eventId}`}>
                  <button
                    type="button"
                    data-hit={h.eventId}
                    onClick={() => onOpenHit?.(h, deep)}
                    className="flex w-full flex-col gap-0.5 px-4 py-2 text-left hover:bg-field"
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="flex-1 truncate text-sm font-semibold">{h.name}</span>
                      <time dateTime={h.ts} className="shrink-0 text-xs text-muted">{formatTime(h.ts, lang, t)}</time>
                    </span>
                    <span className="line-clamp-2 text-[13px] text-muted">
                      {h.kind === 'user' ? `${t('ui.searchYou')}: ` : ''}
                      {h.snippet}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        )}
      </ul>

      {others.length > 0 && !collapsed && (
        <section className="border-t border-line">
          <button
            type="button"
            aria-expanded={showOthers}
            onClick={() => setShowOthers((o) => !o)}
            className="flex min-h-11 w-full items-center gap-2 px-4 text-sm font-semibold text-muted"
          >
            <ChevronIcon width={16} height={16} className={showOthers ? 'rotate-90' : ''} />
            {t('ui.others', { n: others.length })}
          </button>
          {showOthers && (
            <div className="max-h-64 overflow-y-auto px-4 pb-3">
              <ul>
                {others.map((o) => (
                  <li key={o.sessionId} className="py-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        data-state={o.status}
                        className={`h-2 w-2 shrink-0 rounded-full ${dotColor[o.status]}`}
                      />
                      <span className="truncate text-sm font-semibold">{o.name}</span>
                      <span className="sr-only">{t(`ui.state.${o.status}`)}</span>
                    </div>
                    <div className="truncate font-mono text-xs text-muted">{o.cwd}</div>
                  </li>
                ))}
              </ul>
              <p className="mt-2 rounded-[10px] bg-field p-3 text-xs text-muted">{t('ui.othersHint')}</p>
            </div>
          )}
        </section>
      )}

      {!collapsed && whatsNew}
      {onOverview || onSchedules ? (
        <div className={`flex border-t border-line ${collapsed ? 'flex-col items-center' : 'items-center gap-1'}`}>
          {onOverview && <OverviewButton open={overviewOpen} count={waitingCount} collapsed={collapsed} onClick={onOverview} />}
          {onSchedules && <SchedulesButton open={schedulesOpen} count={schedulesCount} collapsed={collapsed} onClick={onSchedules} />}
          <UsageMeter usage={usage} collapsed={collapsed} embedded />
        </div>
      ) : (
        <UsageMeter usage={usage} collapsed={collapsed} />
      )}
    </div>
  );
}
