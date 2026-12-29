import { vi } from 'vitest';

/**
 * Stand-ins for Crossref, NCBI E-utilities and Unpaywall. The shapes follow real responses:
 * Crossref per CrossRef/rest-api-doc (api_format.md), E-utilities per responses recorded in
 * rstudio/rstudio e2e fixtures (citation-services.json), Unpaywall per ourresearch/oadoi
 * (pub.py, open_location.py). The values are shortened; the paper itself is real
 * (PMID 38894463, doi:10.3390/s24113673).
 */
export const DOI = '10.3390/s24113673';
export const PMID = '38894463';
export const TITLE = "Precision Balance Assessment in Parkinson's Disease: Utilizing Vision-Based 3D Pose Tracking for Pull Test Analysis";

export const crossrefWork = {
  status: 'ok',
  'message-type': 'work',
  'message-version': '1.0.0',
  message: {
    DOI: DOI,
    type: 'journal-article',
    title: [TITLE],
    author: [
      { given: 'Nils', family: 'Ellrich', sequence: 'first', affiliation: [] },
      { given: 'Kevin', family: 'Example', sequence: 'additional', affiliation: [] },
      { given: 'Anna-Lena', family: 'Sample', sequence: 'additional', affiliation: [] },
      { given: 'Test', family: 'Fourth', sequence: 'additional', affiliation: [] },
    ],
    'container-title': ['Sensors'],
    issued: { 'date-parts': [[2024, 6, 6]] },
    abstract: '<jats:title>Abstract</jats:title><jats:p>The pull test is <jats:italic>used</jats:italic> to assess   postural instability.</jats:p>',
  },
};

export const esearchHit = {
  header: { type: 'esearch', version: '0.3' },
  esearchresult: { count: '1', retmax: '1', retstart: '0', idlist: [PMID], translationset: [], querytranslation: '"10 3390 s24113673"[Publisher ID]' },
};
export const esearchNone = {
  header: { type: 'esearch', version: '0.3' },
  esearchresult: { count: '0', retmax: '0', retstart: '0', idlist: [], translationset: [], querytranslation: '' },
};

export const esummary = {
  header: { type: 'esummary', version: '0.3' },
  result: {
    uids: [PMID],
    [PMID]: {
      uid: PMID,
      pubdate: '2024 Jun 6',
      source: 'Sensors (Basel)',
      authors: [{ name: 'Ellrich N', authtype: 'Author', clusterid: '' }, { name: 'Example K', authtype: 'Author', clusterid: '' }],
      title: `${TITLE}.`,
      articleids: [
        { idtype: 'pubmed', idtypen: 1, value: PMID },
        { idtype: 'doi', idtypen: 3, value: DOI },
        { idtype: 'pmc', idtypen: 8, value: 'PMC11175242' },
        { idtype: 'pmcid', idtypen: 5, value: 'pmc-id: PMC11175242;' },
      ],
      fulljournalname: 'Sensors (Basel, Switzerland)',
    },
  },
};

export const unpaywall = {
  doi: DOI,
  is_oa: true,
  best_oa_location: {
    url: 'https://www.mdpi.com/1424-8220/24/11/3673/pdf',
    url_for_pdf: 'https://www.mdpi.com/1424-8220/24/11/3673/pdf',
    url_for_landing_page: `https://doi.org/${DOI}`,
    host_type: 'publisher',
  },
  oa_locations: [],
};

/**
 * efetch XML, shaped like NCBI's answers saved in Biopython (Tests/Entrez/pubmed5.xml): a structured
 * abstract with labels, an inline tag, an entity and copyright text. The abstract text is made up.
 */
export const efetchXml = `<?xml version="1.0" ?>
<!DOCTYPE PubmedArticleSet PUBLIC "-//NLM//DTD PubMedArticle, 1st January 2025//EN" "https://dtd.nlm.nih.gov/ncbi/pubmed/out/pubmed_250101.dtd">
<PubmedArticleSet><PubmedArticle><MedlineCitation Status="MEDLINE" Owner="NLM"><PMID Version="1">${PMID}</PMID><Article PubModel="Electronic"><Abstract><AbstractText Label="BACKGROUND" NlmCategory="BACKGROUND">Made-up test text with p &lt; 0.05 and H<sub>2</sub>O.</AbstractText><AbstractText Label="METHODS" NlmCategory="METHODS">Second made-up paragraph.</AbstractText><CopyrightInformation>Copyright text that must not appear.</CopyrightInformation></Abstract></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>`;
export const EFETCH_ABSTRACT = 'BACKGROUND: Made-up test text with p < 0.05 and H2O.\n\nMETHODS: Second made-up paragraph.';

export type Reply = unknown | { status: number } | 'timeout';

export interface ApiMock {
  calls: string[];
  crossref: Reply;
  esearch: Reply;
  esummary: Reply;
  unpaywall: Reply;
  efetch: Reply;
}

function respond(reply: Reply, signal?: AbortSignal | null): Promise<Response> {
  if (reply === 'timeout') {
    return new Promise((_, reject) => {
      const fail = () => reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
      if (signal?.aborted) fail();
      signal?.addEventListener('abort', fail);
    });
  }
  if (reply && typeof reply === 'object' && 'status' in reply && Object.keys(reply).length === 1) {
    return Promise.resolve(new Response('not found', { status: (reply as { status: number }).status }));
  }
  if (typeof reply === 'string') return Promise.resolve(new Response(reply, { headers: { 'Content-Type': 'text/xml' } }));
  return Promise.resolve(Response.json(reply));
}

/** Replaces fetch for external hosts. Set the replies per test; `calls` records the URLs asked for. */
export function mockApis(overrides: Partial<ApiMock> = {}): ApiMock {
  const mock: ApiMock = { calls: [], crossref: crossrefWork, esearch: esearchHit, esummary, unpaywall, efetch: efetchXml, ...overrides };
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (url.startsWith('https://api.crossref.org/')) return mock.calls.push(url), respond(mock.crossref, signal);
    if (url.includes('/entrez/eutils/esearch')) return mock.calls.push(url), respond(mock.esearch, signal);
    if (url.includes('/entrez/eutils/esummary')) return mock.calls.push(url), respond(mock.esummary, signal);
    if (url.includes('/entrez/eutils/efetch')) return mock.calls.push(url), respond(mock.efetch, signal);
    if (url.startsWith('https://api.unpaywall.org/')) return mock.calls.push(url), respond(mock.unpaywall, signal);
    return real(input, init);
  });
  return mock;
}
