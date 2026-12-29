import { describe, expect, it } from 'vitest';
import { tokens } from '../src/design/tokens.ts';
import { TAG_PALETTE } from '../src/design/palette.ts';
import { BLOB_OPACITY } from '../src/pages/feed.tsx';

/** WCAG 2 contrast ratio (relative luminance per WCAG 2.x, sRGB). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

describe('contrast', () => {
  it('known values', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });

  it.each(['light', 'dark'] as const)('%s theme text tokens reach 4.5:1', (theme) => {
    const c = tokens[theme];
    const pairs: [string, string, string][] = [
      ['ink on bg', c.ink, c.bg], ['ink on hero', c.ink, c.hero], ['ink on card', c.ink, c.card], ['ink on soft', c.ink, c.soft],
      ['muted on bg', c.muted, c.bg], ['muted on hero', c.muted, c.hero], ['muted on card', c.muted, c.card], ['muted on soft', c.muted, c.soft],
      ['onAccent on accent', c.onAccent, c.accent], ['onTopic on pdf', c.onTopic, c.pdf], ['accent on card', c.accent, c.card],
    ];
    for (const [label, fg, bg] of pairs) expect(contrast(fg, bg), `${theme}: ${label}`).toBeGreaterThanOrEqual(4.5);
  });

  it('the first palette colours are the eight starting tags from the brief', () => {
    expect(TAG_PALETTE.slice(0, 8).map((p) => p.light)).toEqual(['#6D4C7D', '#A2492F', '#2F6B4F', '#2B5F80', '#9B3D6B', '#4F6B1E', '#8A5A0A', '#1F6F6A']);
  });

  it.each(TAG_PALETTE.map((p) => [p.light, p.dark]))('tag colour %s / %s reaches 4.5:1 in all four uses', (light, dark) => {
    expect(contrast('#FFFFFF', light), 'white text on light colour').toBeGreaterThanOrEqual(4.5);
    expect(contrast(light, '#FFFFFF'), 'light colour as text on white').toBeGreaterThanOrEqual(4.5);
    expect(contrast('#0E1B2B', dark), '#0E1B2B text on dark colour').toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, '#252E3F'), 'dark colour as text on #252E3F').toBeGreaterThanOrEqual(4.5);
  });

  it('palette colours are all different', () => {
    expect(new Set(TAG_PALETTE.map((p) => p.light.toUpperCase())).size).toBe(TAG_PALETTE.length);
  });

  it.each([
    ['light', 'blob1', BLOB_OPACITY.light.b1], ['light', 'blob2', BLOB_OPACITY.light.b2], ['light', 'blob3', BLOB_OPACITY.light.b3],
    ['dark', 'blob1', BLOB_OPACITY.dark], ['dark', 'blob2', BLOB_OPACITY.dark], ['dark', 'blob3', BLOB_OPACITY.dark],
  ] as const)('%s: text on top of %s at opacity %s reaches 4.5:1', (theme, blob, opacity) => {
    const c = tokens[theme];
    const bg = mix(c[blob], c.hero, opacity);
    expect(contrast(c.muted, bg), 'muted').toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.ink, bg), 'ink').toBeGreaterThanOrEqual(4.5);
  });

  it.each(['light', 'dark'] as const)('%s: the filter counts (ink at 75%% opacity) reach 4.5:1', (theme) => {
    const c = tokens[theme];
    expect(contrast(mix(c.ink, c.bg, 0.75), c.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(mix(c.ink, c.card, 0.75), c.card)).toBeGreaterThanOrEqual(4.5);
  });
});

/** a over b, both "#RRGGBB", at opacity a. */
function mix(fg: string, bg: string, a: number): string {
  return '#' + [1, 3, 5].map((i) => Math.round(a * parseInt(fg.slice(i, i + 2), 16) + (1 - a) * parseInt(bg.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('');
}
