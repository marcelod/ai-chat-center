import type { CSSProperties } from 'react';
import type { BackgroundColor, BackgroundGradient, BackgroundScene, ChatBackground } from '@shared/background';

// The look of each background preset (the hub stores only the ids). Mid-tone, saturated colours: under the
// veil of the page colour (see .chat-bg-veil in index.css) they read as a light tint in the light theme and
// a deep tint in the dark one, and the bubbles keep their contrast in both.

export const COLOR_CSS: Record<BackgroundColor, string> = {
  rose: '#f43f5e',
  peach: '#fb923c',
  sand: '#d4a373',
  mint: '#34d399',
  teal: '#14b8a6',
  sky: '#38bdf8',
  lavender: '#a78bfa',
  slate: '#64748b',
};

export const GRADIENT_CSS: Record<BackgroundGradient, string> = {
  sunrise: 'linear-gradient(135deg, #f97316, #ec4899)',
  ocean: 'linear-gradient(135deg, #0ea5e9, #6366f1)',
  meadow: 'linear-gradient(135deg, #84cc16, #14b8a6)',
  dusk: 'linear-gradient(135deg, #8b5cf6, #f43f5e)',
  aurora: 'linear-gradient(135deg, #22d3ee, #a855f7, #22c55e)',
  ember: 'linear-gradient(135deg, #ef4444, #f59e0b)',
};

/** How each scene looks on its swatch in the picker and on the conversation's avatar (the clear sky). */
export const SCENE_CSS: Record<BackgroundScene, string> = {
  weather: 'linear-gradient(180deg, #3f8fdd, #a9d6fb)',
  city: 'linear-gradient(180deg, #8ec9f5 0%, #e3f3ff 62%, #c9d3dd 62%, #b7c2cd 100%)',
  desk: 'linear-gradient(180deg, #efe6d8 0%, #e4d8c6 62%, #c99a6b 62%, #a87a50 100%)',
  aquarium: 'linear-gradient(180deg, #5ec8f2 0%, #1f8fc9 70%, #e8d5a3 70%, #e8d5a3 100%)',
  office: 'linear-gradient(180deg, #ece7dc 0%, #ddd5c4 65%, #b98b5e 65%, #a87b50 100%)',
  mine: 'linear-gradient(180deg, #6dbcef 0%, #d8efff 22%, #6aa25a 22%, #6aa25a 27%, #8a6142 27%, #583c27 100%)',
};

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const DARK_TEXT = '#111827';

/** White or near-black initials, whichever reads better on these colours (the worst one decides). */
export function initialsColor(hexes: string[]): string {
  const lums = hexes.map(luminance);
  const white = Math.min(...lums.map((l) => contrast(l, 1)));
  const dark = Math.min(...lums.map((l) => contrast(l, luminance(DARK_TEXT))));
  return white >= dark ? '#ffffff' : DARK_TEXT;
}

/**
 * The conversation's background colour on its avatar (the circle with the initials), so it is easy to spot
 * in the list. An image background, or none, keeps the default avatar (undefined).
 */
export function avatarStyle(bg: ChatBackground | undefined): CSSProperties | undefined {
  if (!bg || bg.kind === 'image') return undefined;
  if (bg.kind === 'color') {
    const c = COLOR_CSS[bg.value];
    return c ? { background: c, color: initialsColor([c]) } : undefined;
  }
  const g = bg.kind === 'scene' ? SCENE_CSS[bg.value] : GRADIENT_CSS[bg.value];
  if (!g) return undefined;
  return { backgroundImage: g, color: initialsColor(g.match(/#[0-9a-f]{6}/gi) ?? []) };
}
