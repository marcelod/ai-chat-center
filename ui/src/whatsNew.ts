// "What's new" after an update (backlog idea 23): the last hub version this browser saw, in localStorage.
import { useCallback, useEffect, useState } from 'react';
import { whatsNewDecision } from '@shared/changelog';

export const LAST_SEEN_VERSION_KEY = 'acc.lastSeenVersion';

function readSeen(): string | null {
  try {
    return localStorage.getItem(LAST_SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

/** Stores the version seen; false when storage fails (then no card shows, so it never nags). */
function writeSeen(v: string): boolean {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, v);
    return true;
  } catch {
    return false;
  }
}

export type WhatsNewCardState = { version: string; from: string };

/**
 * The card to show for the hub version (none while it is unknown), and the two ways it goes away: `open` (returns
 * the range of notes to show) and `dismiss`. Both store the version as seen. Follows the version live, so a hub
 * updated while the page is open shows the card without a reload.
 */
export function useWhatsNew(hubVersion: string | undefined) {
  const [card, setCard] = useState<WhatsNewCardState | null>(null);
  useEffect(() => {
    const d = whatsNewDecision(readSeen(), hubVersion);
    if (d.show && hubVersion) {
      setCard({ version: hubVersion, from: d.from });
      return;
    }
    if (d.store && hubVersion) writeSeen(hubVersion);
    setCard(null);
  }, [hubVersion]);

  const dismiss = useCallback(() => {
    if (card) writeSeen(card.version);
    setCard(null);
  }, [card]);

  const open = useCallback((): { from: string; to: string } | null => {
    if (!card) return null;
    writeSeen(card.version);
    setCard(null);
    return { from: card.from, to: card.version };
  }, [card]);

  return { card, open, dismiss };
}
