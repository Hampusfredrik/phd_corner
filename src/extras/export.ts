/**
 * Reference exports built from the stored metadata.
 *
 * RIS and BibTeX follow Zotero's own export translators (github.com/zotero/translators, RIS.js and
 * BibTeX.js): the tag order, "TAG  - value" lines ending in CRLF, "Family, Given" authors, the
 * characters BibTeX needs escaped, braces around capitals in titles, and the cite key pattern
 * author_titleword_year.
 *
 * RSS follows the RSS 2.0 specification (copy in the W3C Feed Validator, docs/rss2.tmpl): a channel
 * needs title, link and description; an item needs a title or a description; dates use RFC 822.
 */
import type { Author } from '../lookup/types.ts';
import type { Paper } from '../db/queries.ts';

const PUBMED = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
const DOI = (doi: string) => `https://doi.org/${doi}`;

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Splits an author into family and given names. PubMed gives names as "Family Initials"
 * ("Lee MH"); anything else without a family name is kept whole.
 */
export function splitAuthor(a: Author): { family: string; given: string } | { whole: string } {
  if (a.family) return { family: a.family, given: a.given ?? '' };
  const name = oneLine(a.name ?? '');
  const m = name.match(/^(.+) (\p{Lu}{1,4})$/u);
  if (m) return { family: m[1]!, given: m[2]! };
  return { whole: name };
}

function linkFor(p: Paper): string | null {
  return p.doi ? DOI(p.doi) : p.pmid ? PUBMED(p.pmid) : null;
}

// --- RIS ---------------------------------------------------------------------------------------

export function toRis(papers: Paper[]): string {
  const out: string[] = [];
  const line = (tag: string, value: string | number | null | undefined) => {
    const v = value === null || value === undefined ? '' : oneLine(String(value));
    if (v) out.push(`${tag}  - ${v}`);
  };
  for (const p of papers) {
    line('TY', 'JOUR');
    line('TI', p.title);
    for (const a of p.authors) {
      const s = splitAuthor(a);
      line('AU', 'whole' in s ? s.whole : [s.family, s.given].filter(Boolean).join(', '));
    }
    line('T2', p.journal);
    line('AB', p.abstract);
    line('PY', p.year);
    line('DO', p.doi);
    line('UR', linkFor(p));
    line('N1', p.note);
    for (const tag of p.tags) line('KW', tag.name);
    out.push('ER  - ', '');
  }
  return out.join('\r\n');
}

// --- BibTeX ------------------------------------------------------------------------------------

const ALWAYS: Record<string, string> = {
  '|': '{\\textbar}',
  '<': '{\\textless}',
  '>': '{\\textgreater}',
  '~': '{\\textasciitilde}',
  '^': '{\\textasciicircum}',
  '\\': '{\\textbackslash}',
  '{': '\\{\\vphantom{\\}}',
  '}': '\\vphantom{\\{}\\}',
};

export function bibEscape(text: string): string {
  return oneLine(text)
    .replace(/[|<>~^\\{}]/g, (c) => ALWAYS[c]!)
    .replace(/([#$%&_])/g, '\\$1');
}

/** Keeps capitals in titles (BibTeX styles may lower-case them otherwise). The first word is left alone if only its first letter is a capital. */
function protectCaps(text: string): string {
  return text.replace(/(.)\b([\p{L}\d]*\p{Lu}[\p{L}\d]*)|^([\p{L}\d]+\p{Lu}[\p{L}\d]*)/gu, (_, a = '', b = '', c = '') => `${a}{${b}${c}}`);
}

const TITLE_STOP = /\b(a|an|the|some|from|on|in|to|of|do|with|der|die|das|ein|eine|einer|eines|einem|einen|un|une|la|le|l'|les|el|las|los|al|uno|una|unos|unas|de|des|del|d')(\s+|\b)/g;

function keyPart(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ /g, '_').replace(/[^a-z0-9_-]/g, '');
}

export function citeKey(p: Paper, used: Set<string>): string {
  const first = p.authors[0];
  const s = first ? splitAuthor(first) : null;
  const author = s ? ('whole' in s ? s.whole : s.family) : '';
  const word = p.title.toLowerCase().replace(TITLE_STOP, '').trim().split(/\s+/)[0] ?? '';
  const base = [keyPart(author) || 'noauthor', keyPart(word) || 'notitle', p.year ? String(p.year) : 'nodate'].join('_');
  let key = base;
  for (let i = 1; used.has(key); i++) key = `${base}-${i}`;
  used.add(key);
  return key;
}

export function toBibtex(papers: Paper[]): string {
  const used = new Set<string>();
  const entries = papers.map((p) => {
    const fields: [string, string][] = [];
    const add = (name: string, value: string | null | undefined, raw = false) => {
      if (value) fields.push([name, raw ? value : bibEscape(value)]);
    };
    fields.push(['title', protectCaps(bibEscape(p.title))]);
    add(
      'author',
      p.authors
        .map((a) => {
          const s = splitAuthor(a);
          return 'whole' in s ? `{${bibEscape(s.whole)}}` : [bibEscape(s.family), bibEscape(s.given)].filter(Boolean).join(', ');
        })
        .filter(Boolean)
        .join(' and '),
      true,
    );
    add('journal', p.journal);
    add('year', p.year ? String(p.year) : null);
    add('doi', p.doi, true);
    if (!p.doi && p.pmid) add('url', PUBMED(p.pmid), true);
    add('pmid', p.pmid, true);
    add('abstract', p.abstract);
    add('keywords', p.tags.map((x) => x.name).join(', '));
    add('annote', p.note);
    return `@article{${citeKey(p, used)},\n${fields.map(([k, v]) => `\t${k} = {${v}}`).join(',\n')}\n}`;
  });
  return entries.length ? `${entries.join('\n\n')}\n` : '';
}

// --- RSS ---------------------------------------------------------------------------------------

export function xmlEscape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}

export interface RssChannel {
  title: string;
  link: string;
  description: string;
  /** Text shown under each item: "Shared by X", authors and so on. */
  describe: (p: Paper) => string;
}

export function toRss(channel: RssChannel, papers: Paper[]): string {
  const items = papers.map((p) => {
    const link = linkFor(p);
    return [
      '    <item>',
      `      <title>${xmlEscape(p.title)}</title>`,
      link ? `      <link>${xmlEscape(link)}</link>` : '',
      `      <description>${xmlEscape(channel.describe(p))}</description>`,
      ...p.tags.map((tag) => `      <category>${xmlEscape(tag.name)}</category>`),
      `      <guid isPermaLink="false">phd-corner-paper-${p.id}</guid>`,
      `      <pubDate>${new Date(p.added_at).toUTCString()}</pubDate>`,
      '    </item>',
    ].filter(Boolean).join('\n');
  });
  const updated = papers.reduce((m, p) => Math.max(m, p.added_at), 0);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    `    <title>${xmlEscape(channel.title)}</title>`,
    `    <link>${xmlEscape(channel.link)}</link>`,
    `    <description>${xmlEscape(channel.description)}</description>`,
    updated ? `    <lastBuildDate>${new Date(updated).toUTCString()}</lastBuildDate>` : '',
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].filter((l) => l !== '').join('\n') + '\n';
}
