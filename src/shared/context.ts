// The size of a session's context window (spec 2026-11-26-context-quick-replies).

export const DEFAULT_CONTEXT_WINDOW = 200_000;
export const LARGE_CONTEXT_WINDOW = 1_000_000;
/** Bounds of a plausible window size in tokens (anything else in a file or an input is ignored). */
export const MIN_CONTEXT_WINDOW = 1000;
export const MAX_CONTEXT_WINDOW = 100_000_000;

export const isContextWindow = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= MIN_CONTEXT_WINDOW && n <= MAX_CONTEXT_WINDOW;

/** A model id that names the 1M window: `claude-opus-5-5[1m]`, `…-1m`. */
const ONE_MILLION = /\[1m\]|(?:^|[-_])1m$/i;

/**
 * The models Claude Code runs with the 1M window by default, with no `[1m]` in the id. Source: "Extended context"
 * in https://code.claude.com/docs/en/model-config (read 2026-12-22): "Fable models, Sonnet 5 and later, Haiku 5.5,
 * and Opus 4.7 and later". Listed one by one, not as "and later": a model not in the list stays at 200k until
 * someone checks the page and adds it. Opus 4.6 and Sonnet 4.6 have 1M only as `[1m]`, so they are not here.
 */
const NATIVE_1M_MODELS: ReadonlySet<string> = new Set([
  'fable-5',
  'fable-5-1',
  'fable-5-2',
  'opus-4-7',
  'opus-4-8',
  'opus-5',
  'opus-5-5',
  'opus-5-6',
  'sonnet-5',
  'sonnet-5-5',
  'sonnet-5-6',
  'haiku-5-5',
]);

/**
 * `claude-opus-5-6`, also with a provider prefix (`global.anthropic.`, `anthropic/`), a date (`-20261221`,
 * `@20261221`) or Bedrock's version (`-v1:0`).
 */
const MODEL_ID = /^(?:.*[./])?claude-([a-z]+-\d+(?:-\d{1,2})?)(?:[-@]\d{8})?(?:-v\d+(?::\d+)?)?$/i;
/** The name `/model` prints ("Opus 5.6"): what the transcript parser has from a switch until the next reply. */
const MODEL_NAME = /^([a-z]+) (\d+)(?:\.(\d{1,2}))?(?: \(.*\))?$/i;

function hasNative1M(model: string): boolean {
  const name = MODEL_NAME.exec(model);
  const key = MODEL_ID.exec(model)?.[1] ?? (name && [name[1], name[2], name[3]].filter(Boolean).join('-'));
  return !!key && NATIVE_1M_MODELS.has(key.toLowerCase());
}

/**
 * The window size for `used` tokens: the one Claude Code reported to the status line (`exact`) when it holds
 * what is in use, else 1M for a model that has it by default, for a model id that says so or for a context already
 * over 200k, else 200k. The model id in the transcript does not carry the `[1m]` suffix, so without the status line
 * a session on the 1M variant of another model (Opus 4.6) is only recognised once it passes 200k, and one with
 * CLAUDE_CODE_DISABLE_1M_CONTEXT=1 (200k on every model) is not recognised at all.
 */
export function contextWindowSize(model: string | undefined, used: number, reported?: number | null): { size: number; exact: boolean } {
  if (isContextWindow(reported) && reported >= used) return { size: reported, exact: true };
  if ((model && (ONE_MILLION.test(model) || hasNative1M(model))) || used > DEFAULT_CONTEXT_WINDOW) return { size: LARGE_CONTEXT_WINDOW, exact: false };
  return { size: DEFAULT_CONTEXT_WINDOW, exact: false };
}

/**
 * Claude Code's auto-compact window on a 1M model when it is left on `auto` (Claude Code 2.1.336 and later; the
 * same on Opus 5.6 and Sonnet 5.6, checked on 2.1.354 and 2.1.355): it compacts near 400k, and its status line `used_percentage` is measured against this window, not the full one.
 */
export const AUTO_COMPACT_1M = 400_000;

/**
 * What the context percentage is measured against: the auto-compact window, as Claude Code does in its status
 * line. The one derived from the status line (`exact`) when it holds what is in use; else 400k on a 1M window
 * still under it; else the window itself (auto-compact set to the full window, or a 200k model).
 */
export function compactLimit(size: number, used: number, reported?: number | null): { limit: number; exact: boolean } {
  if (isContextWindow(reported) && reported <= size && reported >= used) return { limit: reported, exact: true };
  if (size >= LARGE_CONTEXT_WINDOW && used <= AUTO_COMPACT_1M) return { limit: AUTO_COMPACT_1M, exact: false };
  return { limit: size, exact: false };
}
