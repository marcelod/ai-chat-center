import { useState, type MouseEvent } from 'react';

/** How long after a dialog opens a press on its backdrop is taken for the click that opened it, not a dismissal. */
export const BACKDROP_GRACE_MS = 800;

/**
 * The backdrop's onMouseDown of a modal dialog: a press on the backdrop itself (not on the panel) closes it, except
 * right after it opened. The control that opens a dialog sits outside its panel, so the second press of a double
 * click (or a repeated click on an app that answered slowly) lands on the backdrop and would close the dialog in
 * the same instant, with nothing seen and nothing done (backlog: cold-cache Resume did nothing, 0.9.15).
 */
export function useBackdropClose(onClose: () => void, enabled = true, now: () => number = () => performance.now()) {
  const [openedAt] = useState(now);
  return (e: MouseEvent<HTMLElement>) => {
    if (!enabled || e.target !== e.currentTarget) return;
    if (e.detail > 1 || now() - openedAt < BACKDROP_GRACE_MS) return;
    onClose();
  };
}
