import { authorLabel, type Author } from '../lookup/types.ts';

/**
 * Search text is lower-cased, accents removed and punctuation turned into spaces, so "Ekström",
 * "ekstrom" and "EKSTRÖM" match. public/feed.js does the same in the browser; keep them in step.
 */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The text a paper is searched in: title, authors, journal and note. */
export function searchText(p: { title: string; authors: Author[]; journal: string | null; note: string | null }): string {
  const authors = p.authors.map((a) => [...new Set([a.given, a.family, a.name, authorLabel(a)].filter(Boolean))].join(' ')).join(' ');
  return searchKey([p.title, authors, p.journal ?? '', p.note ?? ''].join(' '));
}

/** Every word of the query has to occur in the paper's text (as the start of a word or inside one). */
export function matchesQuery(text: string, query: string): boolean {
  const words = searchKey(query).split(' ').filter(Boolean);
  return words.every((w) => text.includes(w));
}
