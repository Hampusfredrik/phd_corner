import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, call, freshIp, loginCookie } from './helpers.ts';
import { bibEscape, citeKey, splitAuthor, toBibtex, toRis, toRss } from '../src/extras/export.ts';
import { matchesQuery, searchKey, searchText } from '../src/lib/search.ts';
import type { Paper } from '../src/db/queries.ts';
import { MAX_FAILURES } from '../src/auth/ratelimit.ts';

let cookie = '';
beforeAll(async () => {
  cookie = await loginCookie();
});

async function seed() {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM papers'),
    env.DB.prepare('DELETE FROM people'),
    env.DB.prepare('DELETE FROM tags WHERE id > 8'),
    env.DB.prepare("INSERT INTO people (id, name, name_key, colour) VALUES (1, 'Sara', 'sara', '#6D4C7D'), (2, 'Jonas', 'jonas', '#A2492F')"),
    env.DB.prepare("INSERT INTO tags (id, name, name_key, kind) VALUES (20, 'Review', 'review', 'type')"),
    env.DB.prepare(`INSERT INTO papers (id, doi, pmid, title, authors_json, journal, year, abstract, note, added_by, added_at)
      VALUES (1, '10.1/a', '111', 'Balance in Parkinson''s disease', '[{"family":"Ekström","given":"Jonas"},{"name":"Lee MH"}]', 'Gait & Posture', 2025, 'Some 50% & more.', 'Nice ICC set-up', 1, 1000),
             (2, '10.1/b', NULL, 'Stroke rehabilitation trial', '[]', 'J Two', 2024, NULL, NULL, 2, 2000)`),
    env.DB.prepare('INSERT INTO paper_tags (paper_id, tag_id) VALUES (1, 1), (1, 5), (1, 20), (2, 2)'),
  ]);
}
beforeEach(seed);

const get = (path: string) => call(path, { headers: { Cookie: cookie } });

function paper(over: Partial<Paper> = {}): Paper {
  return {
    id: 1, doi: '10.1/a', pmid: '111', title: 'A title', authors: [], journal: null, year: null, abstract: null,
    oa_url: null, oa_is_pdf: 0, note: null, added_by: null, added_at: Date.UTC(2026, 11, 29, 12), updated_at: 0, added_by_name: null, added_by_group: null, added_by_group_id: null, tags: [],
    ...over,
  };
}

describe('search', () => {
  it('ignores case, accents and punctuation, and needs every word', () => {
    expect(searchKey('Ekström, J. — Gait & Posture')).toBe('ekstrom j gait posture');
    const text = searchText({ title: 'Balance', authors: [{ family: 'Ekström', given: 'Jonas' }], journal: 'Gait & Posture', note: 'ICC' });
    expect(matchesQuery(text, 'EKSTROM gait')).toBe(true);
    expect(matchesQuery(text, 'ekst icc')).toBe(true);
    expect(matchesQuery(text, 'ekstrom stroke')).toBe(false);
    expect(matchesQuery(text, '  ')).toBe(true);
  });

  it('puts the search text on each card', async () => {
    const html = await (await get('/')).text();
    expect(html).toContain('data-search="balance in parkinson s disease jonas ekstrom ekstrom j lee mh gait posture nice icc set up"');
    expect(html).toContain('role="search"');
  });
});

describe('RIS', () => {
  it('writes Zotero-style lines with CRLF and one AU per author', () => {
    const ris = toRis([paper({ title: 'T\nwo lines', authors: [{ family: 'Ekström', given: 'Jonas' }, { name: 'Lee MH' }, { name: 'The Consortium' }], journal: 'J', year: 2025, note: 'n', tags: [{ id: 1, name: 'Stroke', kind: 'topic', colour_light: null, colour_dark: null }] })]);
    expect(ris.split('\r\n')).toEqual([
      'TY  - JOUR', 'TI  - T wo lines', 'AU  - Ekström, Jonas', 'AU  - Lee, MH', 'AU  - The Consortium', 'T2  - J', 'PY  - 2025',
      'DO  - 10.1/a', 'UR  - https://doi.org/10.1/a', 'N1  - n', 'KW  - Stroke', 'ER  - ', '',
    ]);
  });
});

describe('BibTeX', () => {
  it('escapes the special characters like Zotero', () => {
    expect(bibEscape('50% & #1_a {b} ~ ^ \\ < > |')).toBe('50\\% \\& \\#1\\_a \\{\\vphantom{\\}}b\\vphantom{\\{}\\} {\\textasciitilde} {\\textasciicircum} {\\textbackslash} {\\textless} {\\textgreater} {\\textbar}');
  });

  it('splits PubMed names, keeps others whole', () => {
    expect(splitAuthor({ name: 'Lee MH' })).toEqual({ family: 'Lee', given: 'MH' });
    expect(splitAuthor({ name: 'The ABC Consortium' })).toEqual({ whole: 'The ABC Consortium' });
  });

  it('makes unique Zotero-style cite keys', () => {
    const used = new Set<string>();
    const p = paper({ title: 'The effect of Ö', authors: [{ family: 'Ekström' }], year: 2025 });
    expect(citeKey(p, used)).toBe('ekstrom_effect_2025');
    expect(citeKey(p, used)).toBe('ekstrom_effect_2025-1');
    expect(citeKey(paper({ title: '' }), used)).toBe('noauthor_notitle_nodate');
  });

  it('writes a full entry', () => {
    const bib = toBibtex([paper({ title: 'Balance in Parkinson disease', authors: [{ family: 'Ekström', given: 'Jonas' }, { name: 'Lee MH' }], journal: 'Gait & Posture', year: 2025, abstract: '50%', note: 'ok', tags: [{ id: 1, name: 'Stroke', kind: 'topic', colour_light: null, colour_dark: null }] })]);
    expect(bib).toBe([
      '@article{ekstrom_balance_2025,',
      '\ttitle = {Balance in {Parkinson} disease},',
      '\tauthor = {Ekström, Jonas and Lee, MH},',
      '\tjournal = {Gait \\& Posture},',
      '\tyear = {2025},',
      '\tdoi = {10.1/a},',
      '\tpmid = {111},',
      '\tabstract = {50\\%},',
      '\tkeywords = {Stroke},',
      '\tannote = {ok}',
      '}',
      '',
    ].join('\n'));
  });
});

describe('RSS', () => {
  it('is RSS 2.0 with the required elements, escaped text and RFC 822 dates', () => {
    const xml = toRss({ title: 'T & co', link: 'https://x.example/', description: 'D', describe: () => 'Note: <b>' }, [paper({ title: 'A <i>b</i>' })]);
    expect(xml).toContain('<rss version="2.0">');
    expect(xml).toContain('<title>T &amp; co</title>');
    expect(xml).toContain('<link>https://x.example/</link>');
    expect(xml).toContain('<description>D</description>');
    expect(xml).toContain('<title>A &lt;i&gt;b&lt;/i&gt;</title>');
    expect(xml).toContain('<description>Note: &lt;b&gt;</description>');
    expect(xml).toContain('<pubDate>Tue, 29 Dec 2026 12:00:00 GMT</pubDate>');
    expect(xml).toContain('<guid isPermaLink="false">phd-corner-paper-1</guid>');
  });

  it('works with the feed token and without a session, per tag too', async () => {
    const all = await call(`/rss/${env.FEED_TOKEN}`);
    expect(all.status).toBe(200);
    expect(all.headers.get('Content-Type')).toContain('application/rss+xml');
    const xml = await all.text();
    expect(xml.indexOf('Stroke rehabilitation')).toBeLessThan(xml.indexOf('Balance in'));
    expect(xml).toContain('Shared by Sara.');
    const stroke = await (await call(`/rss/${env.FEED_TOKEN}?tag=2`)).text();
    expect(stroke).toContain('<title>The PhD corner: Stroke</title>');
    expect(stroke).toContain('Stroke rehabilitation');
    expect(stroke).not.toContain('Balance in'); // paper 1 has no Stroke tag
  });

  it('refuses a wrong token, and limits guessing', async () => {
    const ip = freshIp();
    expect((await call('/rss/wrong', { ip })).status).toBe(404);
    for (let i = 1; i < MAX_FAILURES; i++) await call('/rss/wrong', { ip });
    expect((await call(`/rss/${env.FEED_TOKEN}`, { ip })).status).toBe(429);
  });

  it('shows the RSS link on the feed', async () => {
    expect(await (await get('/')).text()).toContain(`href="/rss/${env.FEED_TOKEN}"`);
  });
});

describe('export routes', () => {
  it('exports everything, a filter or a search as a download', async () => {
    const res = await get('/export.ris');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="phd-corner-\d{4}-\d{2}-\d{2}\.ris"$/);
    expect((await res.text()).match(/^TY {2}- JOUR/gm)).toHaveLength(2);
    expect((await (await get('/export.ris?tag=5')).text()).match(/^TY/gm)).toHaveLength(1);
    expect((await (await get('/export.bib?q=ekstrom')).text())).toContain('@article{ekstrom_balance_2025');
    expect((await (await get('/export.bib?q=nothing-matches')).text())).toBe('');
  });

  it('exports one paper', async () => {
    const res = await get('/papers/2/export.bib');
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="phd-corner-2.bib"');
    expect(await res.text()).toContain('Stroke rehabilitation');
    expect((await get('/papers/99/export.ris')).status).toBe(404);
  });

  it('needs a session', async () => {
    expect((await call('/export.ris')).status).toBe(302);
  });
});

describe('paper page and edit history', () => {
  const post = (path: string, data: Record<string, string | string[]>) => {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(data)) for (const x of [v].flat()) body.append(k, x);
    return call(path, { method: 'POST', body: body.toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN, Cookie: cookie } });
  };

  it('shows details, abstract, export links and an empty history', async () => {
    const html = await (await get('/papers/1')).text();
    expect(html).toContain('Some 50% &amp; more.');
    expect(html).toContain('href="/papers/1/export.ris"');
    expect(html).toContain('No changes yet.');
    expect(html).not.toContain('No title found');
    expect(html).toMatch(/<input type="checkbox" name="tag" value="5" checked/);
  });

  it('adds and removes tags and changes the note, and logs who did it', async () => {
    const res = await post('/papers/1/edit', { person: '2', tag: ['1', '6'], note: 'Changed', new_method: '' });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/papers/1?updated=4&me=2');
    const tags = await env.DB.prepare('SELECT tag_id FROM paper_tags WHERE paper_id = 1 ORDER BY tag_id').all<{ tag_id: number }>();
    expect(tags.results.map((r) => r.tag_id)).toEqual([1, 6]);
    const html = await (await get('/papers/1?updated=4&me=2')).text();
    expect(html).toContain('<strong>Jonas</strong> added the tag “RCT”');
    expect(html).toContain('<strong>Jonas</strong> removed the tag “Psychometrics”');
    expect(html).toContain('<strong>Jonas</strong> removed the tag “Review”');
    expect(html).toContain('<strong>Jonas</strong> changed the note to “Changed”');
    expect(html).toContain('id="pc-me" data-id="2"');
  });

  it('keeps the edit form closed behind an Edit button', async () => {
    const html = await (await get('/papers/1')).text();
    expect(html).toContain('<details class="sec edit" id="edit"><summary class="btn secondary press">Edit tags and note</summary>');
  });

  it('keeps at least one topic and needs a name', async () => {
    const res = await post('/papers/1/edit', { person: '', tag: ['5'], note: '' });
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain('<details class="sec edit" id="edit" open="">');
    expect(html).toContain('Choose your name');
    expect(html).toContain('topic');
  });

  it('links each card title to the paper page', async () => {
    expect(await (await get('/')).text()).toContain('<a href="/papers/1">Balance in Parkinson&#39;s disease</a>');
  });

  it('returns 404 for an unknown paper', async () => {
    expect((await get('/papers/999')).status).toBe(404);
    expect((await post('/papers/999/edit', {})).status).toBe(404);
  });
});

