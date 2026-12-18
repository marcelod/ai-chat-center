import { useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useT } from '../i18n';
import { carriesSession, clampRatio, ratioBounds, SESSION_MIME } from '../split';

/** Arrow keys move the divider by this share of the width (Shift: by SHIFT_STEP). */
export const STEP = 0.02;
const SHIFT_STEP = 0.1;

/**
 * The line between the two conversations. Dragging it (or the arrow keys, Home and End once focused) moves it;
 * a double click puts it back in the middle. `onRatio` gets every move, `onCommit` the place it was left at.
 */
export function SplitDivider({
  ratio,
  area,
  width,
  onRatio,
  onCommit,
}: {
  ratio: number;
  /** The box both halves sit in: the pointer's place is measured against it. */
  area: RefObject<HTMLElement | null>;
  /** The width of that box, for the bounds. */
  width: number;
  onRatio: (r: number) => void;
  onCommit: (r: number) => void;
}) {
  const t = useT();
  const [dragging, setDragging] = useState(false);
  const last = useRef(ratio);
  last.current = ratio;
  const { min, max } = ratioBounds(width);
  const at = (clientX: number) => {
    const box = area.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return last.current;
    return clampRatio((clientX - box.left) / box.width, box.width);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) onRatio(at(e.clientX));
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    onCommit(last.current);
  };
  const set = (r: number) => {
    const next = clampRatio(r, width);
    onRatio(next);
    onCommit(next);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? SHIFT_STEP : STEP;
    if (e.key === 'ArrowLeft') set(ratio - step);
    else if (e.key === 'ArrowRight') set(ratio + step);
    else if (e.key === 'Home') set(min);
    else if (e.key === 'End') set(max);
    else if (e.key === 'Enter') set(0.5);
    else return;
    e.preventDefault();
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('ui.split.divider')}
      title={t('ui.split.dividerHint')}
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={Math.round(max * 100)}
      tabIndex={0}
      data-dragging={dragging || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => set(0.5)}
      onKeyDown={onKeyDown}
      className="group relative z-[2] w-px shrink-0 cursor-col-resize touch-none select-none bg-line outline-none hover:bg-accent/60 focus-visible:bg-accent data-[dragging]:bg-accent"
    >
      {/* A wider grip than the 1px line, so it is easy to catch. */}
      <span aria-hidden="true" className="absolute inset-y-0 -left-1 -right-1" />
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 h-10 w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:bg-accent group-focus-visible:opacity-100 group-data-[dragging]:bg-accent group-data-[dragging]:opacity-100"
      />
    </div>
  );
}

/**
 * Where a conversation dragged from the list can be dropped: the right edge of the open conversation (to open it
 * beside) or a whole half (to open it there). Shown only while such a drag is on.
 */
export function DropZone({ kind, onDrop, className = '' }: { kind: 'beside' | 'here'; onDrop: (sid: string) => void; className?: string }) {
  const t = useT();
  const [over, setOver] = useState(false);
  const accept = (e: DragEvent<HTMLDivElement>) => {
    if (!carriesSession(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOver(true);
  };
  return (
    <div
      data-testid={kind === 'beside' ? 'drop-beside' : 'drop-here'}
      data-over={over || undefined}
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!carriesSession(e.dataTransfer)) return;
        e.preventDefault();
        setOver(false);
        const sid = e.dataTransfer.getData(SESSION_MIME);
        if (sid) onDrop(sid);
      }}
      className={`absolute z-[3] flex items-center justify-center p-3 ${className}`}
    >
      <div
        className={`pointer-events-none flex h-full w-full items-center justify-center rounded-2xl border-2 border-dashed backdrop-blur-[2px] transition-colors ${
          over ? 'border-accent bg-accent/20' : 'border-accent/50 bg-accent/10'
        }`}
      >
        <span className={`rounded-full px-3.5 py-1.5 text-sm font-semibold shadow-sm ${over ? 'bg-accent text-accent-contrast' : 'bg-surface text-accent'}`}>
          {t(kind === 'beside' ? 'ui.split.dropBeside' : 'ui.split.dropHere')}
        </span>
      </div>
    </div>
  );
}
