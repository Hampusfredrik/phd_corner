/**
 * Tag colours (light mode / dark mode). The first eight are the starting tags from the brief.
 * Every pair must pass, at 4.5:1 or more (checked by test/contrast.test.ts):
 *  - light: white text on the colour, and the colour as text on white
 *  - dark: #0E1B2B text on the colour, and the colour as text on #252E3F
 * To add colours, append pairs here and run `npm test`.
 */
export const TAG_PALETTE: readonly { light: string; dark: string }[] = [
  { light: '#6D4C7D', dark: '#C9B3E6' },
  { light: '#A2492F', dark: '#F2A58E' },
  { light: '#2F6B4F', dark: '#8FD3AE' },
  { light: '#2B5F80', dark: '#8EC5EA' },
  { light: '#9B3D6B', dark: '#F0A3C8' },
  { light: '#4F6B1E', dark: '#BCDB86' },
  { light: '#8A5A0A', dark: '#EFC370' },
  { light: '#1F6F6A', dark: '#86D6CF' },
  { light: '#7A4A2A', dark: '#E8B48F' },
  { light: '#5B4FA3', dark: '#B7AEF0' },
  { light: '#6B6418', dark: '#DDD47A' },
  { light: '#7E3F8F', dark: '#DDA8EC' },
  { light: '#4A5672', dark: '#B4C0DC' },
  { light: '#9A4A12', dark: '#F4AE7C' },
  { light: '#A0304E', dark: '#F49AB0' },
  { light: '#2E5A9A', dark: '#9CBDF2' },
];

/** The first palette colour no tag uses yet; when all are used, the least used one. */
export function nextTagColour(usedLight: readonly string[]): { light: string; dark: string } {
  const counts = new Map<string, number>();
  for (const c of usedLight) counts.set(c.toUpperCase(), (counts.get(c.toUpperCase()) ?? 0) + 1);
  let best = TAG_PALETTE[0]!;
  let bestCount = Infinity;
  for (const p of TAG_PALETTE) {
    const n = counts.get(p.light.toUpperCase()) ?? 0;
    if (n === 0) return p;
    if (n < bestCount) {
      best = p;
      bestCount = n;
    }
  }
  return best;
}

/** Avatar colour for a new person: cycles through the light palette. */
export function personColour(existingCount: number): string {
  return TAG_PALETTE[existingCount % TAG_PALETTE.length]!.light;
}
