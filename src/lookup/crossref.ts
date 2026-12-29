import { getJson, userAgent } from './http.ts';
import { stripTags } from '../lib/text.ts';
import type { Author } from './types.ts';

/**
 * Crossref REST API, GET https://api.crossref.org/works/{doi}.
 * Fields as documented in https://github.com/CrossRef/rest-api-doc/blob/master/api_format.md :
 * title (array), author (family, given), container-title (array), issued.date-parts [[y, m, d]],
 * abstract (JATS XML in a string). A `mailto` parameter puts the request in the "polite pool".
 */
export interface CrossrefWork {
  doi: string;
  title: string | null;
  authors: Author[];
  journal: string | null;
  year: number | null;
  abstract: string | null;
}

export function crossrefUrl(doi: string, contact: string): string {
  return `https://api.crossref.org/works/${encodeURIComponent(doi)}?mailto=${encodeURIComponent(contact)}`;
}

function firstString(v: unknown): string | null {
  const s = Array.isArray(v) ? v.find((x) => typeof x === 'string' && x.trim()) : typeof v === 'string' ? v : null;
  return typeof s === 'string' && s.trim() ? stripTags(s) : null;
}

function yearOf(date: unknown): number | null {
  const parts = (date as { 'date-parts'?: unknown } | undefined)?.['date-parts'];
  const y = Array.isArray(parts) && Array.isArray(parts[0]) ? parts[0][0] : null;
  return typeof y === 'number' && y > 0 ? y : null;
}

export function parseCrossref(json: unknown, doi: string): CrossrefWork | null {
  const m = (json as { message?: Record<string, unknown> } | null)?.message;
  if (!m || typeof m !== 'object') return null;
  const authors: Author[] = [];
  if (Array.isArray(m.author)) {
    for (const a of m.author as Record<string, unknown>[]) {
      const family = typeof a.family === 'string' ? a.family.trim() : '';
      const given = typeof a.given === 'string' ? a.given.trim() : '';
      const name = typeof a.name === 'string' ? a.name.trim() : '';
      if (family) authors.push(given ? { family, given } : { family });
      else if (name) authors.push({ name });
    }
  }
  const abstract = typeof m.abstract === 'string' ? stripTags(m.abstract) : '';
  return {
    doi: typeof m.DOI === 'string' ? m.DOI.toLowerCase() : doi,
    title: firstString(m.title),
    authors,
    journal: firstString(m['container-title']),
    year: yearOf(m.issued) ?? yearOf(m['published-print']) ?? yearOf(m['published-online']),
    abstract: abstract || null,
  };
}

/** null: Crossref has no record. undefined: the request failed or timed out. */
export async function fetchCrossref(doi: string, contact: string): Promise<CrossrefWork | null | undefined> {
  const r = await getJson(crossrefUrl(doi, contact), userAgent(contact));
  if (r.kind === 'notfound') return null;
  if (r.kind === 'error') return undefined;
  return parseCrossref(r.json, doi) ?? undefined;
}
