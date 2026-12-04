// Colour theme for this browser. 'system' follows the OS (prefers-color-scheme); any other choice sets data-theme
// on <html>, which index.css uses to pick the colour tokens (one `:root[data-theme='…']` block per theme).
export type Theme = 'system' | 'light' | 'dark' | 'dracula' | 'terminal' | 'solarized-light' | 'nord';

const KEY = 'acc.theme';
export const THEMES: readonly Theme[] = ['system', 'light', 'dark', 'dracula', 'terminal', 'solarized-light', 'nord'];
/** The themes beyond light and dark, each a block of its own in index.css. */
export const COLOR_THEMES: readonly Theme[] = ['dracula', 'terminal', 'solarized-light', 'nord'];
/** The extra themes with a dark background (native controls and scrollbars follow them). */
export const DARK_THEMES: readonly Theme[] = ['dracula', 'terminal', 'nord'];

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return THEMES.includes(v as Theme) ? (v as Theme) : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
}

export function saveTheme(theme: Theme): void {
  applyTheme(theme);
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
}
