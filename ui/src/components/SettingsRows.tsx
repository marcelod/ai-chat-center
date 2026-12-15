import type { ReactNode } from 'react';

// The rows of the Settings page (SettingsMenu.tsx, PluginSettings.tsx).

/** A tinted square with a line icon, at the start of each settings row. */
export function RowIcon({ tint, children }: { tint: string; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${tint}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

/** A setting turned on and off: the whole row is the switch. */
export function SwitchRow({
  icon,
  label,
  on,
  disabled = false,
  describedBy,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  disabled?: boolean;
  describedBy?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm text-ink hover:bg-field disabled:text-muted disabled:hover:bg-transparent"
    >
      {icon}
      <span className="min-w-0 flex-1">{label}</span>
      <span aria-hidden="true" className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-field-border'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

/** A row that opens another view, showing the current value. */
export function NavRow({ icon, label, value, onOpen }: { icon: ReactNode; label: string; value?: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={value ? `${label}, ${value}` : label} className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm text-ink hover:bg-field">
      {icon}
      <span className="min-w-0 flex-1">{label}</span>
      {value && <span className="truncate text-muted">{value}</span>}
      <span aria-hidden="true" className="text-muted">
        ›
      </span>
    </button>
  );
}
