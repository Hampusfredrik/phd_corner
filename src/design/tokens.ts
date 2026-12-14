/** Colour tokens from the design brief (section 2.3). The single source for CSS and for the contrast check. */
export const tokens = {
  light: {
    bg: '#EEF5FC', hero: '#CBE0F2', card: '#FFFFFF', soft: '#E3EEF8', ink: '#14304A', muted: '#3D5D7A',
    line: '#C9DCEC', accent: '#1F6FB2', onAccent: '#FFFFFF', onTopic: '#FFFFFF', pdf: '#2F6B4F',
    blob1: '#B9A6E3', blob2: '#8EC5EA', blob3: '#F2B5A3',
  },
  dark: {
    bg: '#1B2230', hero: '#243048', card: '#252E3F', soft: '#2E3850', ink: '#EAF1F8', muted: '#AFC0D3',
    line: '#36415A', accent: '#6FB2F0', onAccent: '#0E1B2B', onTopic: '#0E1B2B', pdf: '#8FD3AE',
    blob1: '#C9B3E6', blob2: '#8EC5EA', blob3: '#F2A58E',
  },
} as const;

export type TokenName = keyof typeof tokens.light;

function vars(set: Record<string, string>): string {
  return Object.entries(set).map(([k, v]) => `--${k}:${v}`).join(';');
}

/**
 * CSS custom properties. Follows the operating system by default; `data-theme` on <html>
 * (set by the theme toggle in phase 3) overrides it.
 */
export const tokenCss =
  `:root{${vars(tokens.light)};color-scheme:light}` +
  `@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${vars(tokens.dark)};color-scheme:dark}}` +
  `:root[data-theme=dark]{${vars(tokens.dark)};color-scheme:dark}`;
