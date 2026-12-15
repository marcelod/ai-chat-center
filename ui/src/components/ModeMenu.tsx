import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useT } from '../i18n';
import { isKnownMode, type PermissionTarget } from '@shared/permissionModes';
import { CHIP } from './chip';
import { ChevronDownIcon, ShieldIcon } from './icons';

// The permission mode chip and its menu (spec 2026-12-15-permission-mode). The chip shows the session's mode; it
// opens "Permission mode" with one row per mode, each explained in one line, the current one checked, and the
// ones that cannot be chosen now disabled with the reason. The hub switches with Shift+Tab and answers with the
// mode it read on screen, so the chip changes only to a mode the session is really in.

/** The rows, in Claude Desktop's order; 1 to 5 pick them while the menu is open. */
export const MODE_ROWS: PermissionTarget[] = ['auto', 'default', 'acceptEdits', 'plan', 'bypassPermissions'];

/** Why the whole menu cannot switch now (each row then shows it), or null. */
export type ModeBlock = 'window' | 'windows' | 'busy' | 'terminalOpen' | null;

const statusOf = (e: unknown) => (e as { status?: unknown } | null)?.status;
const codeOf = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** The name the app shows for a mode: Claude Desktop's names; a mode Claude Code adds later shows as it came. */
export function modeName(mode: string | undefined, t: ReturnType<typeof useT>): string {
  if (!mode) return t('ui.modeMenu.unknown');
  return isKnownMode(mode) ? t(`ui.modeMenu.names.${mode}`) : mode;
}

type Props = {
  /** The mode the session reported (hooks, or the hub after a switch). */
  mode?: string;
  /** Chat mode or terminal mode: Bypass permissions is switched only in terminal mode. */
  where: 'chat' | 'terminal';
  /** Switches and resolves to the mode read on screen; rejects with the hub's ApiError. Absent: shows only. */
  onSwitch?: (mode: PermissionTarget) => Promise<string>;
  block?: ModeBlock;
  /** Called with true while a switch runs (the app sends no message meanwhile), then false. */
  onSwitching?: (on: boolean) => void;
  /** Where the menu opens: up from the footer chip, down from the header chip. */
  placement?: 'up' | 'down';
  /** Only the icon on narrow widths (the header). */
  compact?: boolean;
};

export function ModeMenu({ mode, where, onSwitch, block = null, onSwitching, placement = 'up', compact = false }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The mode the hub just read, shown until the session reports it (or another one). */
  const [read, setRead] = useState<{ value: string; was?: string } | null>(null);
  /** Modes this session turned out not to have (409 mode-unavailable), until the page reloads. */
  const [missing, setMissing] = useState<Set<string>>(() => new Set());
  const [confirmBypass, setConfirmBypass] = useState(false);
  /**
   * The header chip sits left of the other tools: on a phone a menu anchored to its right edge would run off the
   * left of the screen, so it is shifted to stay inside the window. Still positioned against the chip's own box (not
   * `fixed`: the conversation is a size container, which would become its containing block). Its height is capped
   * by the room left in the window, and it scrolls inside, since the page itself does not scroll.
   */
  const [pos, setPos] = useState<CSSProperties | undefined>(undefined);
  const openMenu = () => {
    const at = box.current?.getBoundingClientRect();
    if (at) {
      const room = placement === 'up' ? at.top - 12 : window.innerHeight - at.bottom - 12;
      const next: CSSProperties = { maxHeight: Math.max(160, room) };
      if (placement === 'down') {
        const w = Math.min(304, window.innerWidth - 16);
        const left = Math.max(8, Math.min(at.right - w, window.innerWidth - w - 8));
        Object.assign(next, { left: left - at.left, right: 'auto', width: w });
      }
      setPos(next);
    } else setPos(undefined);
    setOpen(true);
  };
  const box = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const sending = useRef(false);

  useEffect(() => {
    setRead((r) => (r && r.was !== mode ? null : r));
  }, [mode]);
  const current = read?.value ?? mode;

  const close = (refocus = false) => {
    setOpen(false);
    setConfirmBypass(false);
    if (refocus) chip.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  /** Why no row can be chosen now: said once, under the menu's title. */
  const menuReason =
    block === 'window'
      ? t('ui.modeMenu.reason.window')
      : block === 'windows'
        ? t('ui.modeMenu.reason.windows')
        : block === 'terminalOpen'
          ? t('ui.modeMenu.reason.terminalOpen')
          : current === 'dontAsk'
            ? t('ui.modeMenu.reason.dontAsk')
            : block === 'busy'
              ? t(where === 'terminal' ? 'ui.modeMenu.reason.busyTerminal' : 'ui.modeMenu.reason.busy')
              : null;
  /** Why one row cannot be chosen: said in that row. */
  const rowReason = (m: PermissionTarget): string | null => {
    if (m === 'bypassPermissions' && where !== 'terminal') return t('ui.modeMenu.reason.terminalOnly');
    if (missing.has(m)) return t('ui.modeMenu.reason.unavailable');
    return null;
  };
  const blocked = (m: PermissionTarget) => Boolean(menuReason || rowReason(m));

  const run = async (m: PermissionTarget) => {
    if (!onSwitch || sending.current) return;
    sending.current = true;
    close(true);
    setSwitching(true);
    setError(null);
    onSwitching?.(true);
    const was = mode;
    try {
      const got = await onSwitch(m);
      setRead({ value: got, was });
    } catch (e) {
      const c = codeOf(e);
      if (c === 'mode-unavailable') setMissing((s) => new Set(s).add(m));
      const key =
        typeof c === 'string' && ['busy', 'mode-unavailable', 'not-at-prompt', 'terminal-open', 'bypass-terminal-only', 'not-background'].includes(c)
          ? c
          : statusOf(e) === 501
            ? 'windows'
            : 'failed';
      setError(t(`ui.modeMenu.error.${key}`));
      setRead(null);
    } finally {
      sending.current = false;
      setSwitching(false);
      onSwitching?.(false);
    }
  };
  const choose = (m: PermissionTarget) => {
    if (blocked(m)) return;
    if (m === current) return close(true);
    // The only confirmation (author's decision A): Bypass permissions, in its own row.
    if (m === 'bypassPermissions' && !confirmBypass) return setConfirmBypass(true);
    void run(m);
  };

  const label = switching ? t('ui.modeMenu.switching') : modeName(current, t);
  const canOpen = Boolean(onSwitch) || block !== null;
  const item = 'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-field aria-checked:bg-field disabled:cursor-not-allowed disabled:hover:bg-transparent';

  return (
    <span ref={box} data-testid="mode-menu" className="relative flex min-w-0 items-center gap-1.5">
      {error && (
        <span role="alert" className="min-w-0 truncate text-xs text-danger" title={error}>
          {error}
        </span>
      )}
      {canOpen ? (
        <button
          ref={chip}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-busy={switching || undefined}
          aria-label={`${t('ui.modeMenu.switch')}: ${label}`}
          title={t('ui.modeMenu.title')}
          disabled={switching}
          onClick={() => (open ? close() : openMenu())}
          className={`${CHIP} max-w-[12rem] text-ink hover:bg-field disabled:opacity-60 ${open ? 'border-accent' : 'border-line'}`}
        >
          {switching ? (
            <span aria-hidden="true" className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-muted border-t-transparent" />
          ) : (
            <ShieldIcon width={12} height={12} className="shrink-0" />
          )}
          <span className={`truncate ${compact ? 'hidden @2xl:inline' : ''}`}>{label}</span>
          <ChevronDownIcon width={12} height={12} className="shrink-0 text-muted" />
        </button>
      ) : (
        <span title={t('ui.modeMenu.title')} aria-label={`${t('ui.modeMenu.title')}: ${label}`} className={`${CHIP} max-w-[10rem] border-line text-muted`}>
          <ShieldIcon width={12} height={12} className="shrink-0" />
          <span className="truncate">{label}</span>
        </span>
      )}
      {open && (
        <div
          role="menu"
          aria-label={t('ui.modeMenu.title')}
          style={pos}
          className={`absolute right-0 z-30 w-[19rem] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1.5 shadow-lg ${placement === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              if (confirmBypass) setConfirmBypass(false);
              else close(true);
              return;
            }
            const n = Number(e.key);
            if (Number.isInteger(n) && n >= 1 && n <= MODE_ROWS.length) {
              e.preventDefault();
              choose(MODE_ROWS[n - 1]);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const items = [...(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
              const i = items.indexOf(document.activeElement as HTMLButtonElement);
              const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
              next?.focus();
            }
          }}
        >
          <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted">{t('ui.modeMenu.title')}</div>
          {menuReason && (
            <p data-testid="mode-menu-reason" className="mx-1 mb-1 rounded-lg bg-field px-2.5 py-1.5 text-xs leading-snug text-ink">
              {menuReason}
            </p>
          )}
          {current === 'dontAsk' && (
            <div role="menuitemradio" aria-checked="true" aria-disabled="true" className={`${item} cursor-default`}>
              <ModeRow name={modeName('dontAsk', t)} hint={t('ui.modeMenu.hints.dontAsk')} checked />
            </div>
          )}
          {MODE_ROWS.map((m, i) => {
            const reason = rowReason(m);
            const off = blocked(m);
            const checked = current === m;
            return (
              <div key={m}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  aria-disabled={off || undefined}
                  autoFocus={checked || (!isKnownMode(current) && i === 0)}
                  onClick={() => choose(m)}
                  className={`${item} ${off ? 'opacity-55' : ''}`}
                >
                  <ModeRow name={modeName(m, t)} hint={t(`ui.modeMenu.hints.${m}`)} reason={reason} checked={checked} shortcut={i + 1} />
                </button>
                {m === 'bypassPermissions' && confirmBypass && (
                  <div role="group" aria-label={modeName(m, t)} className="mx-2.5 mb-1.5 mt-0.5 flex flex-wrap items-center gap-2 rounded-lg border border-banner-border bg-banner-bg px-2.5 py-2 text-xs text-waiting-text">
                    <span className="w-full">{t('ui.modeMenu.confirmBypass')}</span>
                    <span className="flex-1" />
                    <button type="button" autoFocus onClick={() => void run('bypassPermissions')} className="h-8 rounded-lg bg-accent px-3 font-semibold text-accent-contrast">
                      {t('ui.modeMenu.confirm')}
                    </button>
                    <button type="button" onClick={() => setConfirmBypass(false)} className="h-8 rounded-lg border border-line bg-surface px-3 text-ink">
                      {t('ui.modeMenu.cancel')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </span>
  );
}

function ModeRow({ name, hint, reason, checked, shortcut }: { name: string; hint: string; reason?: string | null; checked: boolean; shortcut?: number }) {
  return (
    <>
      <span aria-hidden="true" className="mt-0.5 w-3.5 shrink-0 text-[13px] text-accent">
        {checked ? '✓' : ''}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13px] font-medium text-ink">{name}</span>
        <span className="text-xs leading-snug text-muted">{hint}</span>
        {reason && <span className="text-xs leading-snug text-muted italic">{reason}</span>}
      </span>
      {shortcut !== undefined && (
        <span aria-hidden="true" className="mt-0.5 shrink-0 text-[11px] text-muted">
          {shortcut}
        </span>
      )}
    </>
  );
}
