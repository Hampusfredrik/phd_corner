/**
 * Name keys and fuzzy matching for tags and people.
 *
 * nameKey: the key that must be unique (trimmed, single spaces, Unicode NFC, lower-case).
 * fuzzyKey: for "Did you mean …?" (also ignores punctuation, spaces and accents), so
 * "Parkinsons disease", "parkinson's-disease" and "Parkinson’s disease" are the same.
 */
export function nameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}

export function fuzzyKey(name: string): string {
  return nameKey(name).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Optimal string alignment distance: insertions, deletions, substitutions and swapped neighbours. */
export function editDistance(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) => [i, ...Array<number>(B.length).fill(0)]);
  for (let j = 0; j <= B.length; j++) d[0]![j] = j;
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[A.length]![B.length]!;
}

function allowedDistance(len: number): number {
  if (len <= 4) return 1;
  if (len <= 10) return 2;
  return 3;
}

export interface Named {
  name: string;
}

/**
 * exact: an existing item that is the same name apart from case, spaces, punctuation and accents.
 * similar: up to 3 close names (small typos, plural/singular, one name the start of the other).
 */
export function matchName<T extends Named>(name: string, existing: readonly T[]): { exact: T | null; similar: T[] } {
  const key = fuzzyKey(name);
  if (!key) return { exact: null, similar: [] };
  const exact = existing.find((t) => fuzzyKey(t.name) === key) ?? null;
  if (exact) return { exact, similar: [] };
  const scored: { item: T; score: number }[] = [];
  for (const item of existing) {
    const other = fuzzyKey(item.name);
    if (!other) continue;
    const dist = editDistance(key, other);
    const shorter = Math.min(key.length, other.length);
    const prefix = shorter >= 4 && (other.startsWith(key) || key.startsWith(other));
    if (dist <= allowedDistance(Math.max(key.length, other.length)) || prefix) {
      scored.push({ item, score: prefix ? Math.min(dist, 1.5) : dist });
    }
  }
  scored.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name));
  return { exact: null, similar: scored.slice(0, 3).map((s) => s.item) };
}
