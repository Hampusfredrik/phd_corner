import { cached, writeCache } from './cache.ts';
import { fetchCrossref, type CrossrefWork } from './crossref.ts';
import { fetchAbstract, fetchSummary, findByDoi, type PubmedSummary } from './pubmed.ts';
import { fetchUnpaywall, type OpenAccess } from './unpaywall.ts';
import { emptyReference, type LookupResult, type Reference, type Source } from './types.ts';

export type Identifier = { doi: string } | { pmid: string };

/**
 * Looks a paper up in Crossref, PubMed and Unpaywall, with each answer cached per identifier.
 * From a DOI: Crossref, PubMed (esearch + esummary) and Unpaywall run at the same time.
 * From a PMID: PubMed first (for the DOI), then Crossref and Unpaywall at the same time.
 * Metadata comes from Crossref when it has the DOI, otherwise from PubMed.
 * The abstract comes from Crossref, or else from PubMed's efetch (one more request, only then).
 */
export async function lookupReference(db: D1Database, contact: string, id: Identifier, opts: { offline?: boolean } = {}): Promise<LookupResult> {
  const failed: Source[] = [];
  // offline: answer from the cache only (used when saving, so a save never waits for the network).
  const net = <T,>(load: () => Promise<T>) => (opts.offline ? async () => undefined : load);
  let pubmed: PubmedSummary | null = null;
  let doi: string | null = 'doi' in id ? id.doi : null;
  let crossref: CrossrefWork | null = null;
  let oa: OpenAccess | null = null;

  const byDoi = (d: string) => ({
    crossref: cached<CrossrefWork>(db, `crossref:${d}`, net(() => fetchCrossref(d, contact))),
    // 'unpaywall2': older rows (key 'unpaywall') did not record whether the link is a PDF.
    unpaywall: cached<OpenAccess>(db, `unpaywall2:${d}`, net(() => fetchUnpaywall(d, contact))),
  });

  if ('pmid' in id) {
    const p = await cached<PubmedSummary>(db, `pubmed:${id.pmid}`, net(() => fetchSummary(id.pmid, contact)));
    if (p.failed) failed.push('pubmed');
    pubmed = p.value;
    doi = pubmed?.doi ?? null;
    if (pubmed && doi && !opts.offline) await writeCache(db, `pubmed-doi:${doi}`, pubmed);
    if (doi) {
      const b = byDoi(doi);
      const [c, u] = await Promise.all([b.crossref, b.unpaywall]);
      if (c.failed) failed.push('crossref');
      if (u.failed) failed.push('unpaywall');
      crossref = c.value;
      oa = u.value;
    }
  } else {
    const b = byDoi(id.doi);
    const [c, p, u] = await Promise.all([
      b.crossref,
      cached<PubmedSummary>(db, `pubmed-doi:${id.doi}`, net(() => findByDoi(id.doi, contact))),
      b.unpaywall,
    ]);
    if (c.failed) failed.push('crossref');
    if (p.failed) failed.push('pubmed');
    if (u.failed) failed.push('unpaywall');
    crossref = c.value;
    pubmed = p.value;
    oa = u.value;
    if (pubmed && !opts.offline) await writeCache(db, `pubmed:${pubmed.pmid}`, pubmed);
  }

  const pmid = pubmed?.pmid ?? ('pmid' in id ? id.pmid : null);
  let pubmedAbstract: string | null = null;
  if (!crossref?.abstract && pmid && pubmed) {
    const a = await cached<string>(db, `pubmed-abstract:${pmid}`, net(() => fetchAbstract(pmid, contact)));
    if (a.failed && !opts.offline && !failed.includes('pubmed')) failed.push('pubmed');
    pubmedAbstract = a.value;
  }

  const ref: Reference = emptyReference();
  ref.doi = doi;
  ref.pmid = pubmed?.pmid ?? ('pmid' in id ? id.pmid : null);
  ref.pmcid = pubmed?.pmcid ?? null;
  ref.title = crossref?.title ?? pubmed?.title ?? null;
  ref.authors = crossref?.authors.length ? crossref.authors : (pubmed?.authors ?? []);
  ref.journal = crossref?.journal ?? pubmed?.journal ?? null;
  ref.year = crossref?.year ?? pubmed?.year ?? null;
  ref.abstract = crossref?.abstract ?? pubmedAbstract ?? null;
  ref.oaUrl = oa?.url ?? null;
  ref.oaIsPdf = Boolean(oa?.url && oa.isPdf);
  // A PMID nobody could confirm is still kept, so the paper can be saved and looked up again later.
  const notFound = failed.length === 0 && !crossref && !pubmed;
  return { ref, failed, notFound };
}
