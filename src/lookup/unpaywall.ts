import { getJson, userAgent } from './http.ts';

/**
 * Unpaywall API v2, GET https://api.unpaywall.org/v2/{doi}?email=...
 * best_oa_location is null when there is no open copy; otherwise it has url, url_for_pdf and
 * url_for_landing_page (field names from Unpaywall's own code, ourresearch/oadoi, open_location.py).
 */
export function unpaywallUrl(doi: string, contact: string): string {
  return `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(contact)}`;
}

function httpUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The open-access link: the PDF if Unpaywall knows one, else the best open copy's page. */
export function parseUnpaywall(json: unknown): string | null {
  const best = (json as { best_oa_location?: Record<string, unknown> | null } | null)?.best_oa_location;
  if (!best) return null;
  return httpUrl(best.url_for_pdf) ?? httpUrl(best.url);
}

/** Returns { url } (url may be null: no open copy), null: unknown DOI, undefined: failed. */
export async function fetchUnpaywall(doi: string, contact: string): Promise<{ url: string | null } | null | undefined> {
  const r = await getJson(unpaywallUrl(doi, contact), userAgent(contact));
  if (r.kind === 'notfound') return null;
  if (r.kind === 'error') return undefined;
  return { url: parseUnpaywall(r.json) };
}
