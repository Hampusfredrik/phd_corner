import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookupReference } from '../src/lookup/index.ts';
import { parseCrossref } from '../src/lookup/crossref.ts';
import { parseEsearch, parseSummary } from '../src/lookup/pubmed.ts';
import { parseUnpaywall } from '../src/lookup/unpaywall.ts';
import { authorLine } from '../src/lookup/types.ts';
import { readCache, writeCache, NOT_FOUND_TTL } from '../src/lookup/cache.ts';
import { DOI, PMID, TITLE, crossrefWork, esearchHit, esearchNone, esummary, mockApis, unpaywall } from './mock-apis.ts';

const CONTACT = 'test@example.org';

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM lookup_cache').run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('parsers', () => {
  it('Crossref: title, authors, journal, year and a plain-text abstract', () => {
    const w = parseCrossref(crossrefWork, DOI)!;
    expect(w.title).toBe(TITLE);
    expect(w.journal).toBe('Sensors');
    expect(w.year).toBe(2024);
    expect(w.abstract).toBe('The pull test is used to assess postural instability.');
    expect(authorLine(w.authors, 'et al.')).toBe('Ellrich N, Example K, Sample AL et al.');
  });

  it('Crossref: escaped characters stay text (p < 0.05 is not a tag)', () => {
    const work = structuredClone(crossrefWork);
    work.message.abstract = '<jats:p>Better balance (p &lt; 0.05 and d &gt; 0.5) &amp; gait.</jats:p>';
    work.message.title = ['Gait &amp; balance: <i>a</i> trial'];
    const w = parseCrossref(work, DOI)!;
    expect(w.abstract).toBe('Better balance (p < 0.05 and d > 0.5) & gait.');
    expect(w.title).toBe('Gait & balance: a trial');
  });

  it('Crossref: missing fields give nulls', () => {
    const w = parseCrossref({ status: 'ok', message: { DOI: DOI, title: [] } }, DOI)!;
    expect(w).toEqual({ doi: DOI, title: null, authors: [], journal: null, year: null, abstract: null });
    expect(parseCrossref({}, DOI)).toBeNull();
  });

  it('PubMed: esearch id list and esummary record', () => {
    expect(parseEsearch(esearchHit)).toEqual([PMID]);
    expect(parseEsearch(esearchNone)).toEqual([]);
    expect(parseEsearch({ nonsense: 1 })).toBeNull();
    const s = parseSummary(esummary, PMID)!;
    expect(s.doi).toBe(DOI);
    expect(s.pmcid).toBe('PMC11175242');
    expect(s.title).toBe(TITLE); // NLM's final full stop is removed
    expect(s.year).toBe(2024);
    expect(s.journal).toBe('Sensors (Basel, Switzerland)');
    expect(authorLine(s.authors, 'et al.')).toBe('Ellrich N, Example K');
  });

  it('PubMed: an unknown id is an error entry', () => {
    expect(parseSummary({ result: { uids: ['1'], '1': { error: 'cannot get document summary' } } }, '1')).toBeNull();
  });

  it('Unpaywall: PDF link first, then the open page, else none', () => {
    expect(parseUnpaywall(unpaywall)).toEqual({ url: 'https://www.mdpi.com/1424-8220/24/11/3673/pdf', isPdf: true });
    expect(parseUnpaywall({ best_oa_location: { url: 'https://europepmc.org/x', url_for_pdf: null } })).toEqual({ url: 'https://europepmc.org/x', isPdf: false });
    expect(parseUnpaywall({ best_oa_location: null })).toEqual({ url: null, isPdf: false });
    expect(parseUnpaywall({ best_oa_location: { url: 'javascript:alert(1)' } })).toEqual({ url: null, isPdf: false });
  });
});

describe('lookupReference', () => {
  it('from a DOI: Crossref metadata, the verified PMID and the open copy', async () => {
    const m = mockApis();
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(r.failed).toEqual([]);
    expect(r.notFound).toBe(false);
    expect(r.ref).toMatchObject({ doi: DOI, pmid: PMID, pmcid: 'PMC11175242', title: TITLE, journal: 'Sensors', year: 2024, oaUrl: unpaywall.best_oa_location.url_for_pdf, oaIsPdf: true });
    // Every request carries the contact address; PubMed requests also carry tool=.
    expect(m.calls).toHaveLength(4);
    for (const url of m.calls) expect(url).toMatch(/(mailto|email)=test%40example\.org/);
    expect(m.calls.find((u) => u.includes('esearch'))).toContain('term=10.3390%2Fs24113673%5Bdoi%5D');
    expect(m.calls.filter((u) => u.includes('eutils')).every((u) => u.includes('tool=phd-corner'))).toBe(true);
  });

  it('answers the second time from the cache, without any request', async () => {
    mockApis();
    await lookupReference(env.DB, CONTACT, { doi: DOI });
    vi.restoreAllMocks();
    const m = mockApis();
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(m.calls).toEqual([]);
    expect(r.ref.title).toBe(TITLE);
  });

  it('from a PMID: PubMed first, then Crossref and Unpaywall with the DOI', async () => {
    const m = mockApis();
    const r = await lookupReference(env.DB, CONTACT, { pmid: PMID });
    expect(r.ref).toMatchObject({ doi: DOI, pmid: PMID, title: TITLE, journal: 'Sensors' });
    expect(m.calls.map((u) => new URL(u).hostname)).toEqual(['eutils.ncbi.nlm.nih.gov', 'api.crossref.org', 'api.unpaywall.org']);
    // The PubMed record is now cached under the DOI too, so saving (offline) finds the PMID.
    const offline = await lookupReference(env.DB, CONTACT, { doi: DOI }, { offline: true });
    expect(offline.ref.pmid).toBe(PMID);
  });

  it('ignores a PubMed hit whose DOI does not match', async () => {
    const other = structuredClone(esummary);
    (other.result[PMID] as { articleids: { idtype: string; value: string }[] }).articleids[1]!.value = '10.9999/other';
    mockApis({ esummary: other });
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(r.ref.pmid).toBeNull();
    expect(r.failed).toEqual([]);
  });

  it('falls back to PubMed metadata when Crossref has no record', async () => {
    mockApis({ crossref: { status: 404 } });
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(r.ref).toMatchObject({ title: TITLE, journal: 'Sensors (Basel, Switzerland)', pmid: PMID });
    expect(r.failed).toEqual([]);
  });

  it('reports not found when no source knows the DOI', async () => {
    mockApis({ crossref: { status: 404 }, esearch: esearchNone, unpaywall: { status: 404 } });
    const r = await lookupReference(env.DB, CONTACT, { doi: '10.9999/none' });
    expect(r.notFound).toBe(true);
    expect(r.ref.title).toBeNull();
  });

  it('a timeout is reported, not cached, and tried again next time', { timeout: 20000 }, async () => {
    mockApis({ crossref: 'timeout' });
    const started = Date.now();
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(Date.now() - started).toBeLessThan(9000);
    expect(r.failed).toEqual(['crossref']);
    expect(r.ref.title).toBe(TITLE); // from PubMed
    expect((await readCache(env.DB, `crossref:${DOI}`)).hit).toBe(false);
    vi.restoreAllMocks();
    const m = mockApis();
    const again = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(m.calls.map((u) => new URL(u).hostname)).toEqual(['api.crossref.org']);
    expect(again.failed).toEqual([]);
    expect(again.ref.journal).toBe('Sensors');
  });

  it('a server error is reported as failed', async () => {
    mockApis({ unpaywall: { status: 503 } });
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(r.failed).toEqual(['unpaywall']);
    expect(r.ref.oaUrl).toBeNull();
  });

  it('offline mode never makes a request', async () => {
    const m = mockApis();
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI }, { offline: true });
    expect(m.calls).toEqual([]);
    expect(r.ref.title).toBeNull();
  });

  it('"not found" expires after a day, found records do not', async () => {
    const now = Date.now();
    await writeCache(env.DB, 'x:none', null, now - NOT_FOUND_TTL - 1);
    await writeCache(env.DB, 'x:found', { a: 1 }, now - NOT_FOUND_TTL - 1);
    expect((await readCache(env.DB, 'x:none', now)).hit).toBe(false);
    expect(await readCache(env.DB, 'x:found', now)).toEqual({ hit: true, value: { a: 1 } });
  });
});
