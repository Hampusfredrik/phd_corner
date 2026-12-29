/** One author, as the source gives it. Crossref: family and given. PubMed summaries: name, e.g. "Lee MH". */
export interface Author {
  family?: string;
  given?: string;
  name?: string;
}

export interface Reference {
  doi: string | null;
  pmid: string | null;
  pmcid: string | null;
  title: string | null;
  authors: Author[];
  journal: string | null;
  year: number | null;
  abstract: string | null;
  oaUrl: string | null;
  oaIsPdf: boolean;
}

export type Source = 'crossref' | 'pubmed' | 'unpaywall';

export interface LookupResult {
  ref: Reference;
  /** Sources that timed out or failed. Their part can be retried later. */
  failed: Source[];
  /** True when no source knew the identifier and none failed. */
  notFound: boolean;
}

export function emptyReference(): Reference {
  return { doi: null, pmid: null, pmcid: null, title: null, authors: [], journal: null, year: null, abstract: null, oaUrl: null, oaIsPdf: false };
}

/** "Lee MH" style: family name and the initials of the given names. */
export function authorLabel(a: Author): string {
  if (a.name) return a.name;
  const initials = (a.given ?? '')
    .split(/[\s\-.]+/)
    .filter(Boolean)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return [a.family, initials].filter(Boolean).join(' ');
}

/** First three authors, then "et al.". */
export function authorLine(authors: readonly Author[], etAl: string): string {
  const labels = authors.map(authorLabel).filter(Boolean);
  return labels.length > 3 ? `${labels.slice(0, 3).join(', ')} ${etAl}` : labels.join(', ');
}
