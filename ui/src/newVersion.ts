// The new version notice (spec 2026-12-10-new-version-notice): the footer card hides for the version its × was
// pressed on, kept in this browser; a newer version shows it again.
import { useCallback, useState } from 'react';
import type { NewVersion } from '@shared/types';
import { compareVersions } from '@shared/version';

export const DISMISSED_UPDATE_KEY = 'acc.dismissedUpdate';

function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISSED_UPDATE_KEY);
  } catch {
    return null;
  }
}

/** The card to show for the hub's `newVersion` (null: none, or hidden for that version) and its ×. */
export function useNewVersionCard(newVersion: NewVersion | undefined) {
  const [dismissed, setDismissed] = useState<string | null>(readDismissed);
  // An unreadable stored value compares as NaN: the card shows.
  const hidden = !!newVersion && dismissed !== null && compareVersions(dismissed, newVersion.version) >= 0;
  const version = newVersion?.version;
  const dismiss = useCallback(() => {
    if (!version) return;
    try {
      localStorage.setItem(DISMISSED_UPDATE_KEY, version);
    } catch {
      /* not stored: hidden until the page reloads */
    }
    setDismissed(version);
  }, [version]);
  return { card: newVersion && !hidden ? newVersion : null, dismiss };
}
