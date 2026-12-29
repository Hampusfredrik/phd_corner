import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookupReference } from '../src/lookup/index.ts';
import { efetchUrl, parseEfetchAbstract } from '../src/lookup/pubmed.ts';
import { DOI, EFETCH_ABSTRACT, PMID, crossrefWork, efetchXml, mockApis } from './mock-apis.ts';

const CONTACT = 'test@example.org';
const noAbstract = () => {
  const w = structuredClone(crossrefWork) as { message: Record<string, unknown> };
  delete w.message.abstract;
  return w;
};

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM lookup_cache').run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('PubMed efetch abstract', () => {
  it('asks NCBI for the record as MEDLINE XML, with tool and email', () => {
    const u = new URL(efetchUrl('123', CONTACT));
    expect(u.origin + u.pathname).toBe('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi');
    expect(Object.fromEntries(u.searchParams)).toEqual({ db: 'pubmed', id: '123', rettype: 'medline', retmode: 'xml', tool: 'phd-corner', email: CONTACT });
  });

  it('reads labelled paragraphs as plain text and leaves out the copyright line', () => {
    expect(parseEfetchAbstract(efetchXml, PMID)).toBe(EFETCH_ABSTRACT);
  });

  it('gives null for another PMID, a record without abstract, or empty paragraphs', () => {
    expect(parseEfetchAbstract(efetchXml, '1')).toBeNull();
    expect(parseEfetchAbstract(efetchXml.replace(/<Abstract>[\s\S]*<\/Abstract>/, ''), PMID)).toBeNull();
    expect(parseEfetchAbstract(efetchXml.replace(/<Abstract>[\s\S]*<\/Abstract>/, '<Abstract><AbstractText/></Abstract>'), PMID)).toBeNull();
  });

  it('a plain abstract has no label', () => {
    const xml = efetchXml.replace(/<Abstract>[\s\S]*<\/Abstract>/, '<Abstract><AbstractText>One paragraph.</AbstractText></Abstract>');
    expect(parseEfetchAbstract(xml, PMID)).toBe('One paragraph.');
  });

  it('is used when Crossref has no abstract (one extra request)', async () => {
    const mock = mockApis({ crossref: noAbstract() });
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(r.ref.abstract).toBe(EFETCH_ABSTRACT);
    expect(r.failed).toEqual([]);
    expect(mock.calls.filter((u) => u.includes('efetch'))).toHaveLength(1);
    // Saving reads the same answer from the cache.
    vi.restoreAllMocks();
    const offline = await lookupReference(env.DB, CONTACT, { doi: DOI }, { offline: true });
    expect(offline.ref.abstract).toBe(EFETCH_ABSTRACT);
  });

  it('is not asked for when Crossref has an abstract, or PubMed does not know the paper', async () => {
    let mock = mockApis();
    await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(mock.calls.some((u) => u.includes('efetch'))).toBe(false);
    vi.restoreAllMocks();
    await env.DB.prepare('DELETE FROM lookup_cache').run();
    mock = mockApis({ crossref: noAbstract(), esummary: { header: {}, result: { uids: [PMID], [PMID]: { error: 'cannot get document summary' } } } });
    await lookupReference(env.DB, CONTACT, { pmid: PMID });
    expect(mock.calls.some((u) => u.includes('efetch'))).toBe(false);
  });

  it('a failed efetch is reported as PubMed and not cached', async () => {
    mockApis({ crossref: noAbstract(), efetch: { status: 500 } });
    const r = await lookupReference(env.DB, CONTACT, { doi: DOI });
    expect(r.ref.abstract).toBeNull();
    expect(r.failed).toEqual(['pubmed']);
    expect(await env.DB.prepare("SELECT key FROM lookup_cache WHERE key LIKE 'pubmed-abstract:%'").first()).toBeNull();
  });
});
