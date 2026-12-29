export const TIMEOUT_MS = 5000;

export type JsonResult = { kind: 'ok'; json: unknown } | { kind: 'notfound' } | { kind: 'error'; reason: string };

/**
 * GET a JSON resource with a time limit. 404 means "the source has no record" (Crossref and
 * Unpaywall answer 404 for unknown DOIs); anything else that is not 2xx JSON is an error.
 */
export async function getJson(url: string, userAgent: string, timeoutMs = TIMEOUT_MS): Promise<JsonResult> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) {
      await res.body?.cancel();
      return { kind: 'notfound' };
    }
    if (!res.ok) {
      await res.body?.cancel();
      return { kind: 'error', reason: `HTTP ${res.status}` };
    }
    return { kind: 'ok', json: await res.json() };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    return { kind: 'error', reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : String(err) };
  }
}

export function userAgent(contact: string): string {
  return `PhDCorner/1.0 (private reading group; mailto:${contact})`;
}

export type TextResult = { kind: 'ok'; text: string } | { kind: 'notfound' } | { kind: 'error'; reason: string };

/** GET a text resource (XML) with a time limit; same rules as getJson. */
export async function getText(url: string, userAgent: string, timeoutMs = TIMEOUT_MS): Promise<TextResult> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/xml, text/xml', 'User-Agent': userAgent }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404) {
      await res.body?.cancel();
      return { kind: 'notfound' };
    }
    if (!res.ok) {
      await res.body?.cancel();
      return { kind: 'error', reason: `HTTP ${res.status}` };
    }
    return { kind: 'ok', text: await res.text() };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    return { kind: 'error', reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : String(err) };
  }
}
