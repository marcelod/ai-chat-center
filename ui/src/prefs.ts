import { useSyncExternalStore } from 'react';

// On/off choices kept per browser in localStorage like the theme; storage failures only mean the choice
// lasts until the page reloads.
function booleanPref(key: string) {
  let memory: boolean | null = null; // set only when storage failed to save
  const listeners = new Set<() => void>();
  const read = (): boolean => {
    if (memory !== null) return memory;
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  };
  const save = (on: boolean): void => {
    try {
      localStorage.setItem(key, on ? '1' : '0');
      memory = null;
    } catch {
      memory = on; // storage unavailable: the choice lasts until the page reloads
    }
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };
  /** The current choice; re-renders when it changes. */
  const use = (): boolean => useSyncExternalStore(subscribe, read);
  return { read, save, use };
}

// "Show file changes": whether Edit/MultiEdit/Write actions offer their diff. Off by default.
const showDiffs = booleanPref('acc.showDiffs');
export const readShowDiffs = showDiffs.read;
export const saveShowDiffs = showDiffs.save;
export const useShowDiffs = showDiffs.use;

// "System notifications": off by default. The key predates 0.6.7 (per-reply notifications), so a choice made
// then still holds. Whether a notification can show also depends on the browser permission (see notify.ts).
const systemNotifications = booleanPref('acc.notify');
export const readSystemNotifications = systemNotifications.read;
export const saveSystemNotifications = systemNotifications.save;
export const useSystemNotificationsPref = systemNotifications.use;

// "Group by project": the session list grouped by git project (specs 2026-11-27-group-by-project, 2026-12-09-group-by-git-project). Off by default.
const groupByProject = booleanPref('acc.groupByProject');
export const readGroupByProject = groupByProject.read;
export const saveGroupByProject = groupByProject.save;
export const useGroupByProject = groupByProject.use;

// "Group by project" in the overview panel (spec 2026-12-02-overview-panel): on by default, so the stored key is
// the opposite choice. Separate from the list's "Group by project".
const overviewFlat = booleanPref('acc.overviewFlat');
export const saveOverviewFlat = overviewFlat.save;
export const useOverviewFlat = overviewFlat.use;

// "Wrap lines" in the side panel's code view (spec 2026-11-27-side-panel-leftovers). Off by default.
const codeWrap = booleanPref('acc.codeWrap');
export const saveCodeWrap = codeWrap.save;
export const useCodeWrap = codeWrap.use;

// "Ask before resuming with a cold cache" (Settings → Sessions, backlog 2026-12-17): off by default, so Resume of
// an ended conversation whose prompt cache went cold goes straight on and shows the cost as a line next to it; on,
// the ColdCacheDialog asks first (the 0.9.14 behaviour).
const askColdResume = booleanPref('acc.askColdResume');
export const readAskColdResume = askColdResume.read;
export const saveAskColdResume = askColdResume.save;
export const useAskColdResume = askColdResume.use;

// Folders whose group is closed in the session list; groups are open unless listed here.
const CLOSED_GROUPS = 'acc.closedGroups';
let closedMemory: string[] | null = null; // set only when storage failed to save
let closedCache: { raw: string | null; list: string[] } | null = null;
const closedListeners = new Set<() => void>();
function readClosedGroups(): string[] {
  if (closedMemory) return closedMemory;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CLOSED_GROUPS);
  } catch {
    /* storage unavailable: all open */
  }
  // The same array while the stored text is unchanged, as useSyncExternalStore requires.
  if (closedCache && closedCache.raw === raw) return closedCache.list;
  let list: string[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) list = parsed.filter((k): k is string => typeof k === 'string');
  } catch {
    /* corrupt entry: all open */
  }
  closedCache = { raw, list };
  return list;
}
function subscribeClosedGroups(l: () => void) {
  closedListeners.add(l);
  return () => void closedListeners.delete(l);
}
/** Opens or closes the group of a folder, remembering the choice. */
export function toggleClosedGroup(key: string): void {
  const now = readClosedGroups();
  const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
  try {
    localStorage.setItem(CLOSED_GROUPS, JSON.stringify(next));
    closedMemory = null;
  } catch {
    closedMemory = next; // storage unavailable: the choice lasts until the page reloads
  }
  closedListeners.forEach((l) => l());
}
/** The folders whose group is closed; re-renders when it changes. */
export function useClosedGroups(): string[] {
  return useSyncExternalStore(subscribeClosedGroups, readClosedGroups);
}

// Terminal mode (spec 2026-12-03-terminal-mode): the conversations shown as a terminal, per browser. A list of
// session ids, newest last, at most MAX_TERMINAL_MODE kept.
const TERMINAL_MODE_KEY = 'acc.terminalMode';
const MAX_TERMINAL_MODE = 200;
let terminalMemory: string | null = null;
const terminalListeners = new Set<() => void>();
function readTerminalRaw(): string {
  if (terminalMemory !== null) return terminalMemory;
  try {
    return localStorage.getItem(TERMINAL_MODE_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}
function terminalIds(raw: string): string[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function readTerminalMode(sid: string): boolean {
  return terminalIds(readTerminalRaw()).includes(sid);
}
export function saveTerminalMode(sid: string, on: boolean): void {
  const ids = terminalIds(readTerminalRaw()).filter((x) => x !== sid);
  if (on) ids.push(sid);
  const raw = JSON.stringify(ids.slice(-MAX_TERMINAL_MODE));
  try {
    localStorage.setItem(TERMINAL_MODE_KEY, raw);
    terminalMemory = null;
  } catch {
    terminalMemory = raw;
  }
  terminalListeners.forEach((l) => l());
}
const subscribeTerminal = (l: () => void) => {
  terminalListeners.add(l);
  return () => void terminalListeners.delete(l);
};
/** Whether the conversation is in terminal mode, and the setter; re-renders when it changes. */
export function useTerminalMode(sid: string): [boolean, (on: boolean) => void] {
  const raw = useSyncExternalStore(subscribeTerminal, readTerminalRaw);
  return [terminalIds(raw).includes(sid), (on: boolean) => saveTerminalMode(sid, on)];
}
/** Every conversation in terminal mode (for the session list). */
export function useTerminalModeIds(): string[] {
  const raw = useSyncExternalStore(subscribeTerminal, readTerminalRaw);
  return terminalIds(raw);
}

// The start template last chosen in the "+" dialog (backlog idea 32), as `<kind>:<name>`; '' for None. Offered
// again only when the chosen folder still lists it.
const LAST_TEMPLATE_KEY = 'acc.lastTemplate';
let lastTemplateMemory: string | null = null;
export function readLastTemplate(): string {
  if (lastTemplateMemory !== null) return lastTemplateMemory;
  try {
    return localStorage.getItem(LAST_TEMPLATE_KEY) ?? '';
  } catch {
    return '';
  }
}
export function saveLastTemplate(value: string): void {
  try {
    localStorage.setItem(LAST_TEMPLATE_KEY, value);
    lastTemplateMemory = null;
  } catch {
    lastTemplateMemory = value; // storage unavailable: the choice lasts until the page reloads
  }
}

// Favorite and hidden start templates of the "+" dialog (backlog idea 34), as `<kind>:<name>` like the last one
// chosen. Ones not offered now are kept: they may belong to another folder, or to a plugin turned off for a while.
// At most MAX_MARKED of each, the newest win.
const TEMPLATE_MARKS_KEY = 'acc.templateMarks';
const MAX_MARKED = 500;
export type TemplateMark = 'favorite' | 'hidden';
export type TemplateMarks = { favorite: string[]; hidden: string[] };
let marksMemory: string | null = null; // set only when storage failed to save
let marksCache: { raw: string; marks: TemplateMarks } | null = null;
const marksListeners = new Set<() => void>();
function readTemplateMarks(): TemplateMarks {
  let raw = marksMemory ?? '';
  if (marksMemory === null) {
    try {
      raw = localStorage.getItem(TEMPLATE_MARKS_KEY) ?? '';
    } catch {
      /* storage unavailable: none marked */
    }
  }
  // The same object while the stored text is unchanged, as useSyncExternalStore requires.
  if (marksCache && marksCache.raw === raw) return marksCache.marks;
  let v: { favorite?: unknown; hidden?: unknown } | null | undefined;
  try {
    v = raw ? (JSON.parse(raw) as { favorite?: unknown; hidden?: unknown } | null) : null;
  } catch {
    /* corrupt entry: none marked */
  }
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string') : []);
  const marks = { favorite: list(v?.favorite), hidden: list(v?.hidden) };
  marksCache = { raw, marks };
  return marks;
}
/** Marks a template or, when it already has that mark, unmarks it. One mark at a time: a favorite is not hidden. */
export function toggleTemplateMark(key: string, mark: TemplateMark): void {
  const now = readTemplateMarks();
  const on = !now[mark].includes(key);
  const next = { favorite: now.favorite.filter((k) => k !== key), hidden: now.hidden.filter((k) => k !== key) };
  if (on) next[mark] = [...next[mark], key].slice(-MAX_MARKED);
  const raw = JSON.stringify(next);
  try {
    localStorage.setItem(TEMPLATE_MARKS_KEY, raw);
    marksMemory = null;
  } catch {
    marksMemory = raw; // storage unavailable: the choice lasts until the page reloads
  }
  marksListeners.forEach((l) => l());
}
const subscribeMarks = (l: () => void) => {
  marksListeners.add(l);
  return () => void marksListeners.delete(l);
};
/** The marked templates; re-renders when they change. */
export function useTemplateMarks(): TemplateMarks {
  return useSyncExternalStore(subscribeMarks, readTemplateMarks);
}
