import { useId, useRef, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useT } from '../i18n';
import { CloseIcon } from './icons';
import { useBackdropClose } from './useBackdropClose';
import { useDialogKeys } from './useDialogKeys';

/**
 * The one dialog of the app (design round 0.11.0, spec 2026-12-14-design-round, P5): a title of 18 px with an
 * optional subtitle and a × in the corner, a body, and a footer with a top line and 40 px buttons (secondary with a
 * border on the left, primary on the right, red only to delete). Escape closes, Tab stays inside, a click on the
 * backdrop closes (not a drag that ends there, nor the second click of a double click).
 */

export const btnPrimary = 'min-h-10 rounded-[10px] bg-accent px-4 text-sm font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-40';
export const btnSecondary = 'min-h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-field disabled:opacity-50';
export const btnDanger = 'min-h-10 rounded-[10px] bg-danger px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50';

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  /** The buttons, right-aligned under a line. */
  footer?: ReactNode;
  onClose: () => void;
  /** False while busy: Escape, the backdrop and × do nothing. */
  closable?: boolean;
  /** A click on the backdrop closes (off for a question that must be answered with its buttons). */
  backdropCloses?: boolean;
  /** The label of the × (default "Close"). */
  closeLabel?: string;
  testId?: string;
  role?: 'dialog' | 'alertdialog';
  /** The panel as a form: Enter in a field submits. */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  busy?: boolean;
  /** The panel, for a dialog that moves the focus itself. */
  boxRef?: RefObject<HTMLElement | null>;
  /** The id of the body text that describes the dialog. */
  describedBy?: string;
  /** Narrower than the default 448 px. */
  width?: 'md' | 'sm';
  /** A light backdrop, to see what is behind (the scene stage preview). */
  faint?: boolean;
};

export function Dialog({
  title,
  subtitle,
  children,
  footer,
  onClose,
  closable = true,
  backdropCloses = true,
  closeLabel,
  testId,
  role = 'dialog',
  onSubmit,
  busy,
  boxRef,
  describedBy,
  width = 'md',
  faint = false,
}: Props) {
  const t = useT();
  const titleId = useId();
  const subId = useId();
  const own = useRef<HTMLElement | null>(null);
  const box = boxRef ?? own;
  useDialogKeys(box, () => {
    if (closable) onClose();
  });
  const backdropDown = useBackdropClose(onClose, closable && backdropCloses);
  const panelCls = `flex max-h-full w-full ${width === 'sm' ? 'max-w-sm' : 'max-w-md'} flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-lg`;
  const inner = (
    <>
      <div className="flex items-start gap-2 pl-5 pr-3 pt-3">
        <div className="min-w-0 flex-1 pt-2">
          <h3 id={titleId} className="flex items-center gap-2 text-lg font-semibold leading-snug">
            {title}
          </h3>
          {subtitle && (
            <p id={subId} className="mt-1 text-[13px] leading-relaxed text-muted">
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          data-dialog-close
          aria-label={closeLabel ?? t('ui.dialog.close')}
          title={closeLabel ?? t('ui.dialog.close')}
          onClick={onClose}
          disabled={!closable}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field disabled:opacity-40"
        >
          <CloseIcon width={18} height={18} />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto px-5 pb-4 pt-3">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
    </>
  );
  const common = {
    role,
    'aria-modal': true,
    'aria-labelledby': titleId,
    'aria-describedby': describedBy ?? (subtitle ? subId : undefined),
    'aria-busy': busy || undefined,
    'data-testid': testId,
    className: panelCls,
  } as const;
  return (
    <div className={`fixed inset-0 z-30 flex items-center justify-center p-4 transition-colors ${faint ? 'bg-black/5' : 'bg-black/40'}`} onMouseDown={backdropDown}>
      {onSubmit ? (
        <form {...common} ref={box as RefObject<HTMLFormElement>} onSubmit={onSubmit}>
          {inner}
        </form>
      ) : (
        <div {...common} ref={box as RefObject<HTMLDivElement>}>
          {inner}
        </div>
      )}
    </div>
  );
}
