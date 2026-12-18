import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { useT } from '../i18n';
import { MoreIcon } from './icons';

type Props = {
  /** Opens the title's rename input (absent: no Rename item). */
  onRename?: () => void;
  /** Removes the session from the app (absent: no Remove item). Rejects when the hub refused. */
  onRemove?: () => Promise<void>;
  /** Pins or unpins the conversation (absent: no Pin item). Rejects when the hub refused. */
  onPin?: (pinned: boolean) => Promise<void>;
  pinned?: boolean;
  /** Disconnects the session from the app, keeping it listed (absent: no Disconnect item). Rejects when the hub refused. */
  onDisconnect?: () => Promise<void>;
  /** Opens the background picker (absent: no Background item). */
  onBackground?: () => void;
  /** Resumes the ended session in the background (absent: no Resume item). Rejects when the hub refused. */
  onResume?: () => Promise<void>;
  /** Opens the system terminal on the background session (absent: no item). Errors are shown by the caller. */
  onOpenTerminal?: () => void;
  /** `claude stop` on the running background session, after a confirmation (absent: no item). */
  onStop?: () => Promise<void>;
  /** `claude respawn` on the background session (absent: no item). */
  onRespawn?: () => Promise<void>;
  /** `claude rm` on the background session, after a confirmation; also takes it out of the app (absent: no item). */
  onRmBackground?: () => Promise<void>;
  /** Shows the session's terminal screen in the side panel (background sessions). */
  onScreen?: () => void;
  /** Shows the session folder as a tree in the side panel (absent: no Files item). */
  onFiles?: () => void;
  /** Exports the whole conversation as Markdown or PDF (absent: no Export item). Rejects when it failed. */
  onExport?: (format: 'md' | 'pdf') => Promise<void>;
};

type Confirmable = 'disconnect' | 'remove' | 'stop' | 'rm';

/**
 * The ⋮ menu of a conversation (spec 2026-11-24-chat-menu-remove). Escape closes it and returns focus to
 * the button, a click outside closes it, arrow keys move between items. "Remove from app" asks to confirm
 * in place (a second click), never with window.confirm.
 */
export const ChatMenu = forwardRef<HTMLButtonElement, Props>(function ChatMenu(
  { onRename, onRemove, onPin, pinned = false, onDisconnect, onBackground, onResume, onOpenTerminal, onStop, onRespawn, onRmBackground, onScreen, onFiles, onExport },
  button,
) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<Confirmable | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const firstFormat = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const ownButton = useRef<HTMLButtonElement | null>(null);

  const setButton = (el: HTMLButtonElement | null) => {
    ownButton.current = el;
    if (typeof button === 'function') button(el);
    else if (button) button.current = el;
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    setConfirming(null);
    setFailed(null);
    setExporting(false);
    if (refocus) ownButton.current?.focus();
  };

  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useLayoutEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (exporting) firstFormat.current?.focus();
  }, [exporting]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close(false);
    };
    // On the document, so Escape closes the menu wherever the focus is (a click on its padding, say).
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close(true);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!onRename && !onRemove && !onPin && !onDisconnect && !onBackground && !onResume && !onOpenTerminal && !onStop && !onRespawn && !onRmBackground && !onScreen && !onFiles && !onExport) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const list = items();
    if (list.length === 0) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    list[next].focus();
  };

  // Disconnect, Remove, Stop and Remove from Claude Code ask for a second click in place; a refusal is said in the menu.
  const confirmed = async (which: Confirmable, act: (() => Promise<void>) | undefined, failKey: string, e: ReactMouseEvent) => {
    if (!act || busy) return;
    if (confirming !== which) {
      setConfirming(which);
      setFailed(null);
      return;
    }
    // The second press of a double click is not a confirmation: these remove or stop things.
    if (e.detail > 1) return;
    setBusy(true);
    try {
      await act();
      setOpen(false);
      setConfirming(null);
    } catch {
      // A plain message: claude's own words stay in the hub log (they may hold paths).
      setFailed(t(failKey));
    } finally {
      setBusy(false);
    }
  };

  const respawn = async () => {
    if (!onRespawn || busy) return;
    setBusy(true);
    try {
      await onRespawn();
      close(false);
    } catch {
      setFailed(t('ui.chatMenu.respawnFailed'));
    } finally {
      setBusy(false);
    }
  };

  const pin = async () => {
    if (!onPin || busy) return;
    setBusy(true);
    try {
      await onPin(!pinned);
      close(false);
    } catch {
      setFailed(t('ui.chatMenu.pinFailed'));
    } finally {
      setBusy(false);
    }
  };

  const resume = async () => {
    if (!onResume || busy) return;
    setBusy(true);
    try {
      await onResume();
      close(false);
    } catch (e) {
      const code = (e as { code?: unknown } | null)?.code;
      setFailed(
        t(
          code === 'copy-running'
            ? 'ui.chat.resume.copyRunning'
            : code === 'folder-missing'
              ? 'ui.chat.resume.folderGone'
              : code === 'claude-missing'
                ? 'ui.claudeMissing'
                : 'ui.chat.resume.error',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const exportAs = async (format: 'md' | 'pdf') => {
    if (!onExport || busy) return;
    setBusy(true);
    try {
      await onExport(format);
      close(false);
    } catch {
      setFailed(t('ui.export.failed'));
    } finally {
      setBusy(false);
    }
  };

  const itemCls = 'flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm hover:bg-field focus:bg-field focus:outline-none';

  return (
    <div className="relative shrink-0" ref={root}>
      <button
        type="button"
        ref={setButton}
        aria-label={t('ui.chatMenu.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : setOpen(true))}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-muted hover:bg-field"
      >
        <MoreIcon width={18} height={18} />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label={t('ui.chatMenu.label')}
          onKeyDown={onKeyDown}
          className="absolute left-0 top-12 z-10 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-lg"
        >
          {onResume && (
            <button type="button" role="menuitem" tabIndex={-1} aria-disabled={busy || undefined} className={itemCls} onClick={() => void resume()}>
              {t('ui.chatMenu.resume')}
            </button>
          )}
          {onOpenTerminal && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={itemCls}
              onClick={() => {
                close(false);
                onOpenTerminal();
              }}
            >
              {t('ui.chatMenu.openTerminal')}
            </button>
          )}
          {onScreen && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={itemCls}
              onClick={() => {
                close(false);
                onScreen();
              }}
            >
              {t('ui.panel.screen')}
            </button>
          )}
          {onFiles && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={itemCls}
              onClick={() => {
                close(false);
                onFiles();
              }}
            >
              {t('ui.files.title')}
            </button>
          )}
          {onRename && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={itemCls}
              onClick={() => {
                close(false);
                onRename();
              }}
            >
              {t('ui.chatMenu.rename')}
            </button>
          )}
          {onBackground && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-haspopup="dialog"
              className={itemCls}
              onClick={() => {
                close(false);
                onBackground();
              }}
            >
              {t('ui.background.menu')}
            </button>
          )}
          {onExport && (
            <>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-haspopup="menu"
                aria-expanded={exporting}
                className={itemCls}
                onClick={() => setExporting((v) => !v)}
              >
                {t('ui.export.menu')}
              </button>
              {exporting &&
                (['md', 'pdf'] as const).map((f) => (
                  <button
                    key={f}
                    ref={f === 'md' ? firstFormat : undefined}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    aria-disabled={busy || undefined}
                    className={`${itemCls} pl-7`}
                    onClick={() => void exportAs(f)}
                  >
                    {t(f === 'md' ? 'ui.export.markdown' : 'ui.export.pdf')}
                  </button>
                ))}
            </>
          )}
          {onPin && (
            <button type="button" role="menuitem" tabIndex={-1} aria-disabled={busy || undefined} className={itemCls} onClick={() => void pin()}>
              {t(pinned ? 'ui.chatMenu.unpin' : 'ui.chatMenu.pin')}
            </button>
          )}
          {onDisconnect && (
            <ConfirmItem
              className={`${itemCls} ${confirming === 'disconnect' ? 'font-semibold text-waiting-text' : ''}`}
              confirming={confirming === 'disconnect'}
              busy={busy}
              label="ui.chatMenu.disconnect"
              confirmLabel="ui.chatMenu.confirmDisconnect"
              onClick={(e) => void confirmed('disconnect', onDisconnect, 'ui.chatMenu.disconnectFailed', e)}
            />
          )}
          {onRespawn && (
            <button type="button" role="menuitem" tabIndex={-1} aria-disabled={busy || undefined} className={itemCls} onClick={() => void respawn()}>
              {t('ui.chatMenu.respawn')}
            </button>
          )}
          {onStop && (
            <ConfirmItem
              className={`${itemCls} ${confirming === 'stop' ? 'font-semibold text-waiting-text' : ''}`}
              confirming={confirming === 'stop'}
              busy={busy}
              label="ui.chatMenu.stop"
              confirmLabel="ui.chatMenu.confirmStop"
              onClick={(e) => void confirmed('stop', onStop, 'ui.chatMenu.stopFailed', e)}
            />
          )}
          {onRmBackground && (
            <ConfirmItem
              className={`${itemCls} ${confirming === 'rm' ? 'font-semibold text-waiting-text' : ''}`}
              confirming={confirming === 'rm'}
              busy={busy}
              label="ui.chatMenu.rm"
              confirmLabel="ui.chatMenu.confirmRm"
              onClick={(e) => void confirmed('rm', onRmBackground, 'ui.chatMenu.rmFailed', e)}
            />
          )}
          {onRemove && (
            <ConfirmItem
              className={`${itemCls} ${confirming === 'remove' ? 'font-semibold text-waiting-text' : ''}`}
              confirming={confirming === 'remove'}
              busy={busy}
              label="ui.chatMenu.remove"
              confirmLabel="ui.chatMenu.confirmRemove"
              onClick={(e) => void confirmed('remove', onRemove, 'ui.chatMenu.removeFailed', e)}
            />
          )}
          {failed && (
            <p role="alert" className="break-words px-3 py-1 text-xs text-waiting-text">
              {failed}
            </p>
          )}
        </div>
      )}
    </div>
  );
});

function ConfirmItem({ confirming, busy, className, label, confirmLabel, onClick }: { confirming: boolean; busy: boolean; className: string; label: string; confirmLabel: string; onClick: (e: ReactMouseEvent) => void }) {
  const t = useT();
  const self = useRef<HTMLButtonElement>(null);
  // The label changes under the user's focus: keep focus on it so a second Enter confirms.
  useLayoutEffect(() => {
    if (confirming) self.current?.focus();
  }, [confirming]);
  return (
    <button ref={self} type="button" role="menuitem" tabIndex={-1} aria-disabled={busy || undefined} className={className} onClick={onClick}>
      {t(confirming ? confirmLabel : label)}
    </button>
  );
}
