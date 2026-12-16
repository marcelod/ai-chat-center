// Claude Code's permission modes as the app names them (spec 2026-12-15-permission-mode). The hooks send `default`
// for Manual; the CLI also takes `manual` for it. The app stores and shows `default`.

/** The modes the app may switch a live session to, in Claude Code's Shift+Tab order. */
export const PERMISSION_TARGETS = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'] as const;
export type PermissionTarget = (typeof PERMISSION_TARGETS)[number];

/** Every mode the app knows: the targets and `dontAsk`, which is never in the cycle. */
export const KNOWN_MODES = [...PERMISSION_TARGETS, 'dontAsk'] as const;
export type KnownMode = (typeof KNOWN_MODES)[number];

/** The modes a new session may start in from the "+" dialog: never Bypass (author's decision D). */
export const NEW_SESSION_MODES = ['default', 'acceptEdits', 'plan', 'auto'] as const;
export type NewSessionMode = (typeof NEW_SESSION_MODES)[number];

export const isKnownMode = (v: unknown): v is KnownMode => typeof v === 'string' && (KNOWN_MODES as readonly string[]).includes(v);

/** A switch target from a request: one of the fixed list (`manual` read as `default`), or null. */
export function toTarget(v: unknown): PermissionTarget | null {
  const m = v === 'manual' ? 'default' : v;
  return typeof m === 'string' && (PERMISSION_TARGETS as readonly string[]).includes(m) ? (m as PermissionTarget) : null;
}

/** An initial mode from the "+" dialog (`manual` read as `default`), or null. */
export function toNewSessionMode(v: unknown): NewSessionMode | null {
  const m = v === 'manual' ? 'default' : v;
  return typeof m === 'string' && (NEW_SESSION_MODES as readonly string[]).includes(m) ? (m as NewSessionMode) : null;
}

/** Why the chat or terminal route refused a switch, as the app shows it. */
export type ModeSwitchError = 'busy' | 'terminal-open' | 'bypass-terminal-only' | 'mode-unavailable' | 'not-at-prompt' | 'not-confirmed' | 'not-background' | 'unsupported' | 'failed';
