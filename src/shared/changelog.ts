// "What's new" (backlog idea 23): the CHANGELOG.md entries, shared by the hub (which serves them) and the app
// (which shows the ones after the last version seen).
import { compareVersions } from './version.js';

/** One `## <version>` section of CHANGELOG.md; `body` is its Markdown. */
export type ChangelogEntry = { version: string; body: string };

/** The entries of a CHANGELOG.md, in file order. Text before the first `## ` heading is left out. */
export function parseChangelog(text: string): ChangelogEntry[] {
  const out: ChangelogEntry[] = [];
  let cur: { version: string; lines: string[] } | null = null;
  const flush = () => {
    if (cur) out.push({ version: cur.version, body: cur.lines.join('\n').trim() });
  };
  for (const line of text.split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      flush();
      cur = { version: h[1], lines: [] };
    } else if (cur) cur.lines.push(line);
  }
  flush();
  return out;
}

/**
 * The entries after `from` (exclusive; null: from the start) up to `to` (inclusive), newest first. Compared as
 * versions (0.8.10 > 0.8.9); a heading that is not a version is never in a range.
 */
export function entriesBetween(entries: ChangelogEntry[], from: string | null, to: string): ChangelogEntry[] {
  return entries
    .filter((e) => compareVersions(e.version, to) <= 0 && (from === null || compareVersions(e.version, from) > 0))
    .sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * What the app does with the version it runs and the last one it saw:
 * - nothing stored, or an unreadable stored value: a fresh install, store the version and show nothing;
 * - a newer version: show the card, with the entries after `from`;
 * - the same or an older version, or one that cannot be read (or none yet): nothing.
 */
export function whatsNewDecision(
  seen: string | null,
  current: string | undefined,
): { show: false; store: boolean } | { show: true; store: false; from: string } {
  if (!current || Number.isNaN(compareVersions(current, current))) return { show: false, store: false };
  if (seen === null || Number.isNaN(compareVersions(seen, current))) return { show: false, store: true };
  return compareVersions(current, seen) > 0 ? { show: true, store: false, from: seen } : { show: false, store: false };
}
