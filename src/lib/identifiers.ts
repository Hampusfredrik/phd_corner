/**
 * Turns whatever someone pastes into a DOI or a PubMed ID.
 *
 * Accepts: a plain DOI (10.xxxx/...), "doi:" prefixes, doi.org and publisher URLs that contain a DOI,
 * URL-encoded slashes, PubMed URLs, "PMID: 123" and bare PMIDs. Trailing punctuation from copying
 * out of a sentence is removed. DOIs are returned lower-case (DOIs are case-insensitive).
 */
export type ParsedInput =
  | { ok: true; kind: 'doi'; doi: string }
  | { ok: true; kind: 'pmid'; pmid: string }
  | { ok: false; reason: 'empty' | 'pmc' | 'unrecognised' };

// < and > are allowed inside: old Wiley "SICI" DOIs contain them, e.g. ...35:4<443::AID-JBM4>3.0.CO;2-H
const DOI_IN_TEXT = /10\.\d{4,9}\/[^\s"]+/i;
// Path endings that publisher sites add after the DOI in a URL.
const URL_SUFFIX = /\/(?:full|abstract|abs|pdf|epdf|pdfdirect|fulltext|html|figures|references|metrics|summary|suppl_file)$/i;
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

function decodeRepeatedly(s: string): string {
  let out = s;
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(out); i++) {
    try {
      out = decodeURIComponent(out);
    } catch {
      break;
    }
  }
  return out;
}

/** Removes sentence punctuation from the end, keeping a closing bracket that is part of the DOI. */
function trimTrailing(doi: string): string {
  let s = doi;
  for (;;) {
    const last = s.at(-1);
    if (!last) return s;
    if ('.,;:\'"!'.includes(last) || (last === '>' && !s.includes('<'))) {
      s = s.slice(0, -1);
      continue;
    }
    const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    const open = pairs[last];
    if (open) {
      const opens = s.split(open).length - 1;
      const closes = s.split(last).length - 1;
      if (closes > opens) {
        s = s.slice(0, -1);
        continue;
      }
    }
    return s;
  }
}

export function parseInput(raw: string): ParsedInput {
  let s = (raw ?? '').replace(INVISIBLE, '').trim().replace(/^[<"'“‘(\[]+|[>"'”’\]]+$/g, '').trim();
  if (!s) return { ok: false, reason: 'empty' };
  s = decodeRepeatedly(s);
  const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(?:www\.|dx\.doi\.org|doi\.org|pubmed\.)/i.test(s);

  // PubMed links and PMIDs.
  const pubmedUrl = s.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(?:\?term=)?(\d{1,9})\b/i) ?? s.match(/ncbi\.nlm\.nih\.gov\/pubmed\/(\d{1,9})\b/i);
  if (pubmedUrl) return { ok: true, kind: 'pmid', pmid: String(Number(pubmedUrl[1])) };
  if (/(?:pmc\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov\/pmc)\//i.test(s) || /^PMC\d+$/i.test(s)) return { ok: false, reason: 'pmc' };
  const pmid = s.match(/^(?:pmid\s*:?\s*)?(\d{1,9})\.?$/i);
  if (pmid) return { ok: true, kind: 'pmid', pmid: String(Number(pmid[1])) };

  // DOIs, bare or inside a URL.
  let text = s.replace(/^doi\s*:\s*/i, '');
  if (looksLikeUrl) text = text.replace(/[?#].*$/, '');
  const m = text.match(DOI_IN_TEXT);
  if (!m) return { ok: false, reason: 'unrecognised' };
  let doi = trimTrailing(m[0]);
  if (looksLikeUrl) {
    while (URL_SUFFIX.test(doi)) doi = doi.replace(URL_SUFFIX, '');
    doi = doi.replace(/\/+$/, '');
  }
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) return { ok: false, reason: 'unrecognised' };
  return { ok: true, kind: 'doi', doi: doi.toLowerCase() };
}
