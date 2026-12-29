import { describe, expect, it } from 'vitest';
import { parseInput } from '../src/lib/identifiers.ts';

const doi = (d: string) => ({ ok: true, kind: 'doi', doi: d });
const pmid = (p: string) => ({ ok: true, kind: 'pmid', pmid: p });

describe('parseInput: DOIs', () => {
  it.each([
    ['10.3390/s24113673', '10.3390/s24113673'],
    ['  10.3390/S24113673  ', '10.3390/s24113673'],
    ['doi:10.3390/s24113673', '10.3390/s24113673'],
    ['DOI: 10.3390/s24113673', '10.3390/s24113673'],
    ['https://doi.org/10.3390/s24113673', '10.3390/s24113673'],
    ['http://dx.doi.org/10.3390/s24113673', '10.3390/s24113673'],
    ['doi.org/10.3390/s24113673', '10.3390/s24113673'],
    ['https://doi.org/10.3390%2Fs24113673', '10.3390/s24113673'],
    ['10.3390%2Fs24113673', '10.3390/s24113673'],
    ['10.3390/s24113673.', '10.3390/s24113673'],
    ['10.3390/s24113673,', '10.3390/s24113673'],
    ['(10.3390/s24113673)', '10.3390/s24113673'],
    ['"10.3390/s24113673";', '10.3390/s24113673'],
    ['<https://doi.org/10.3390/s24113673>', '10.3390/s24113673'],
    ['\u200B10.3390/s24113673\uFEFF', '10.3390/s24113673'],
    ['10.1016/S0140-6736(20)30183-5', '10.1016/s0140-6736(20)30183-5'],
    ['10.1016/S0140-6736(20)30183-5).', '10.1016/s0140-6736(20)30183-5'],
    ['https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(20)30183-5/fulltext doi:10.1016/S0140-6736(20)30183-5', '10.1016/s0140-6736(20)30183-5'],
    ['https://journals.sagepub.com/doi/10.1177/02692155251351906', '10.1177/02692155251351906'],
    ['https://journals.sagepub.com/doi/full/10.1177/02692155251351906?utm_source=x#sec-1', '10.1177/02692155251351906'],
    ['https://www.tandfonline.com/doi/abs/10.1080/09638288.2025.2456602', '10.1080/09638288.2025.2456602'],
    ['https://onlinelibrary.wiley.com/doi/epdf/10.1002/mds.29000', '10.1002/mds.29000'],
    ['https://www.nejm.org/doi/full/10.1056/NEJMoa2034577', '10.1056/nejmoa2034577'],
    ['10.1002/(SICI)1097-4636(199706)35:4<443::AID-JBM4>3.0.CO;2-H', '10.1002/(sici)1097-4636(199706)35:4<443::aid-jbm4>3.0.co;2-h'],
  ])('%s', (input, expected) => {
    expect(parseInput(input)).toEqual(doi(expected));
  });
});

describe('parseInput: PubMed', () => {
  it.each([
    ['38894463', '38894463'],
    ['PMID: 38894463', '38894463'],
    ['pmid38894463', '38894463'],
    ['38894463.', '38894463'],
    ['https://pubmed.ncbi.nlm.nih.gov/38894463/', '38894463'],
    ['pubmed.ncbi.nlm.nih.gov/38894463', '38894463'],
    ['https://pubmed.ncbi.nlm.nih.gov/38894463/?utm_source=x', '38894463'],
    ['https://www.ncbi.nlm.nih.gov/pubmed/38894463', '38894463'],
    ['https://pubmed.ncbi.nlm.nih.gov/?term=38894463', '38894463'],
  ])('%s', (input, expected) => {
    expect(parseInput(input)).toEqual(pmid(expected));
  });
});

describe('parseInput: refused', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['hello world', 'unrecognised'],
    ['10.12/abc', 'unrecognised'],
    ['https://example.org/article/123', 'unrecognised'],
    ['1234567890', 'unrecognised'],
    ['https://pmc.ncbi.nlm.nih.gov/articles/PMC11175242/', 'pmc'],
    ['https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11175242/', 'pmc'],
    ['PMC11175242', 'pmc'],
  ])('%j', (input, reason) => {
    expect(parseInput(input)).toEqual({ ok: false, reason });
  });
});
