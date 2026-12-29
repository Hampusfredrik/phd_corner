import { getJson, getText, userAgent } from './http.ts';
import { stripTags } from '../lib/text.ts';
import type { Author } from './types.ts';

/**
 * NCBI E-utilities (db=pubmed), with tool= and email= on every request as NCBI asks.
 * Without an API key NCBI allows at most 3 requests per second; one share makes at most three
 * (esearch, esummary, efetch), one after the other.
 *
 * Finding the PMID for a DOI: esearch with  term=<doi>[doi]
 * Tested on 2026-12-29 (through PubMed's search) with real DOIs, each giving exactly one PMID:
 *   10.3390/s24113673              -> 38894463
 *   10.1177/02692155251351906      -> 40576954
 *   10.3310/AWBT4827 (any case)    -> 39056123
 *   10.1056/NEJMoa2034577          -> 33301246
 *   10.1016/S0140-6736(20)30183-5  -> 31986264  (brackets in the DOI need no quoting)
 *   10.9999/does-not-exist-12345   -> no result
 * PubMed turns the DOI into a phrase ("10 3390 s24113673"[Publisher ID]), so a hit is checked
 * with esummary: the PMID is used only if its record lists the same DOI.
 */
const BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const TOOL = 'phd-corner';

export function esearchUrl(doi: string, contact: string): string {
  const q = new URLSearchParams({ db: 'pubmed', term: `${doi}[doi]`, retmode: 'json', retmax: '3', tool: TOOL, email: contact });
  return `${BASE}esearch.fcgi?${q}`;
}

export function esummaryUrl(pmids: readonly string[], contact: string): string {
  const q = new URLSearchParams({ db: 'pubmed', id: pmids.join(','), retmode: 'json', tool: TOOL, email: contact });
  return `${BASE}esummary.fcgi?${q}`;
}

export interface PubmedSummary {
  pmid: string;
  doi: string | null;
  pmcid: string | null;
  title: string | null;
  authors: Author[];
  journal: string | null;
  year: number | null;
}

export function parseEsearch(json: unknown): string[] | null {
  const ids = (json as { esearchresult?: { idlist?: unknown } } | null)?.esearchresult?.idlist;
  if (!Array.isArray(ids)) return null;
  return ids.filter((x): x is string => typeof x === 'string' && /^\d+$/.test(x));
}

/** One record of an esummary JSON response (result[uid]); null if missing or an error entry. */
export function parseSummary(json: unknown, pmid: string): PubmedSummary | null {
  const r = (json as { result?: Record<string, unknown> } | null)?.result?.[pmid] as Record<string, unknown> | undefined;
  if (!r || typeof r !== 'object' || 'error' in r) return null;
  const ids = Array.isArray(r.articleids) ? (r.articleids as { idtype?: unknown; value?: unknown }[]) : [];
  const idOf = (type: string) => {
    const v = ids.find((i) => i.idtype === type)?.value;
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  };
  const pmc = idOf('pmc');
  const authors: Author[] = Array.isArray(r.authors)
    ? (r.authors as { name?: unknown; authtype?: unknown }[])
        .filter((a) => typeof a.name === 'string' && a.name.trim() && (a.authtype === undefined || a.authtype === 'Author'))
        .map((a) => ({ name: (a.name as string).trim() }))
    : [];
  const title = typeof r.title === 'string' ? r.title.trim().replace(/(?<![.]{2})\.$/, '') : '';
  const journal = (typeof r.fulljournalname === 'string' && r.fulljournalname.trim()) || (typeof r.source === 'string' && r.source.trim()) || null;
  const year = typeof r.pubdate === 'string' ? Number(r.pubdate.match(/\b(1[89]|20)\d\d\b/)?.[0]) : NaN;
  return {
    pmid,
    doi: idOf('doi')?.toLowerCase() ?? null,
    pmcid: pmc && /^PMC\d+$/i.test(pmc) ? pmc.toUpperCase() : null,
    title: title || null,
    authors,
    journal,
    year: Number.isFinite(year) ? year : null,
  };
}

/** Summary for a PMID. null: unknown PMID. undefined: failed. */
export async function fetchSummary(pmid: string, contact: string): Promise<PubmedSummary | null | undefined> {
  const r = await getJson(esummaryUrl([pmid], contact), userAgent(contact));
  if (r.kind === 'notfound') return null;
  if (r.kind === 'error') return undefined;
  if (!(r.json as { result?: unknown } | null)?.result) return undefined;
  return parseSummary(r.json, pmid);
}

/** The PubMed record whose DOI matches. null: not in PubMed. undefined: failed. */
export async function findByDoi(doi: string, contact: string): Promise<PubmedSummary | null | undefined> {
  const s = await getJson(esearchUrl(doi, contact), userAgent(contact));
  if (s.kind !== 'ok') return s.kind === 'notfound' ? null : undefined;
  const ids = parseEsearch(s.json);
  if (ids === null) return undefined;
  if (ids.length === 0) return null;
  const r = await getJson(esummaryUrl(ids, contact), userAgent(contact));
  if (r.kind !== 'ok') return r.kind === 'notfound' ? null : undefined;
  for (const id of ids) {
    const sum = parseSummary(r.json, id);
    if (sum?.doi === doi.toLowerCase()) return sum;
  }
  return null;
}

/**
 * The abstract comes from efetch (esummary has none), as XML: db=pubmed, rettype=medline,
 * retmode=xml, the combination the Biopython tutorial uses for PubMed records.
 * The abstract is <MedlineCitation><Article><Abstract> with one <AbstractText> per paragraph;
 * structured abstracts give each a Label ("METHODS"). Examples: Biopython's saved NCBI answers,
 * Tests/Entrez/pubmed2.xml (plain) and pubmed5.xml (structured, with inline tags and entities).
 * <CopyrightInformation> inside <Abstract> and <OtherAbstract> (translations) are left out.
 */
export function efetchUrl(pmid: string, contact: string): string {
  const q = new URLSearchParams({ db: 'pubmed', id: pmid, rettype: 'medline', retmode: 'xml', tool: TOOL, email: contact });
  return `${BASE}efetch.fcgi?${q}`;
}

/** The abstract of the record with this PMID, as plain text (paragraphs separated by a blank line). */
export function parseEfetchAbstract(xml: string, pmid: string): string | null {
  for (const article of xml.split(/<PubmedArticle>/).slice(1)) {
    const id = article.match(/<MedlineCitation\b[^>]*>\s*<PMID\b[^>]*>(\d+)<\/PMID>/)?.[1];
    if (id !== pmid) continue;
    const abs = article.match(/<Abstract>([\s\S]*?)<\/Abstract>/)?.[1];
    if (!abs) return null;
    const parts: string[] = [];
    for (const m of abs.matchAll(/<AbstractText\b([^>]*?)(?:\/>|>([\s\S]*?)<\/AbstractText>)/g)) {
      const text = stripTags(m[2] ?? '');
      if (!text) continue;
      const label = stripTags(m[1]!.match(/\bLabel="([^"]*)"/)?.[1] ?? '');
      parts.push(label ? `${label}: ${text}` : text);
    }
    return parts.length ? parts.join('\n\n') : null;
  }
  return null;
}

/** The PubMed abstract for a PMID. null: no abstract (or unknown PMID). undefined: failed. */
export async function fetchAbstract(pmid: string, contact: string): Promise<string | null | undefined> {
  const r = await getText(efetchUrl(pmid, contact), userAgent(contact));
  if (r.kind === 'notfound') return null;
  if (r.kind === 'error') return undefined;
  if (!r.text.includes('<PubmedArticleSet')) return r.text.includes('<eFetchResult') ? null : undefined;
  return parseEfetchAbstract(r.text, pmid);
}
