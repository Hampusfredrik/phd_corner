import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, call, loginCookie } from './helpers.ts';
import { isoWeek } from '../src/pages/feed.tsx';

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
    env.DB.prepare("INSERT INTO tags (id, name, name_key, kind) VALUES (20, 'Review', 'review', 'type'), (21, 'Protocol', 'protocol', 'type')"),
    env.DB.prepare(`INSERT INTO papers (id, doi, pmid, title, authors_json, journal, year, oa_url, oa_is_pdf, note, added_by, added_at)
      VALUES (1, '10.1/a', '111', 'First paper', '[{"family":"Lee","given":"Min Hee"}]', 'J One', 2025, 'https://example.org/a.pdf', 1, 'A <b>note</b>', 1, 1000),
             (2, '10.1/b', NULL, 'Second paper', '[]', NULL, NULL, NULL, 0, NULL, 2, 2000)`),
    // Paper 1: two topics, one method, two types. Paper 2: one topic.
    env.DB.prepare('INSERT INTO paper_tags (paper_id, tag_id) VALUES (1, 1), (1, 2), (1, 5), (1, 20), (1, 21), (2, 2)'),
    env.DB.prepare('INSERT INTO reads (paper_id, person_id) VALUES (1, 1), (1, 2)'),
  ]);
}
beforeEach(seed);

function api(path: string, body: unknown): Promise<Response> {
  return call(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie } });
}

async function feed(): Promise<string> {
  const res = await call('/', { headers: { Cookie: cookie } });
  expect(res.status).toBe(200);
  return res.text();
}

function card(html: string, id: number): string {
  const start = html.indexOf(`id="paper-${id}"`);
  return html.slice(start, html.indexOf('</article>', start));
}

describe('feed page', () => {
  it('lists papers newest first, with the A5 parts', async () => {
    const html = await feed();
    expect(html.indexOf('id="paper-2"')).toBeLessThan(html.indexOf('id="paper-1"'));
    expect(html).toContain('What&#39;s the group <span>reading?</span>');
    expect(html).toContain('action="/share"');
    expect(html).toContain('id="theme-toggle" aria-label="Switch light or dark theme"');
    expect(html).toContain('src="/feed.js"');
  });

  it('a card shows every topic filled, methods outlined, types joined, and the right links', async () => {
    const c = card(await feed(), 1);
    expect(c.match(/class="tpill tc"/g)).toHaveLength(2);
    expect(c).toContain('Parkinson&#39;s disease');
    expect(c).toContain('>Stroke</span>');
    expect(c).toContain('class="chip tc"');
    expect(c).toContain('>Protocol, Review</span>');
    expect(c).toContain('Lee MH · <em>J One</em> · 2025');
    expect(c).toContain('A &lt;b&gt;note&lt;/b&gt;'); // notes are escaped
    expect(c).toContain('href="https://pubmed.ncbi.nlm.nih.gov/111/"');
    expect(c).toContain('href="https://doi.org/10.1/a"');
    expect(c).toContain('Free full text (download) ↗');
    expect(c).toContain('data-tags="1,2,5,21,20"');
    expect(c).toContain('data-readers="1,2"');
    expect(c).toContain('aria-pressed="false"');
    expect(c).not.toContain('Look up details again');
  });

  it('a card without PubMed ID, open copy or details hides those links and offers a new lookup', async () => {
    const c = card(await feed(), 2);
    expect(c).not.toContain('pubmed.ncbi.nlm.nih.gov');
    expect(c).not.toContain('Free full text');
    expect(c).toContain('Look up details again');
    expect(c).not.toContain('class="meta"');
  });

  it('the sidebar counts papers per tag and lists all three groups', async () => {
    const html = await feed();
    expect(html).toMatch(/data-tag="all" aria-pressed="true">All papers<span class="n">2<\/span>/);
    expect(html).toMatch(/data-tag="2" data-name="Stroke" aria-pressed="false"><span class="mark topic" aria-hidden="true"><\/span>Stroke<span class="n">2<\/span>/);
    expect(html).toMatch(/data-name="Review"[^>]*>.*?<span class="n">1<\/span>/);
    for (const g of ['Topics', 'Methods', 'Paper type']) expect(html).toContain(`>${g}</div>`);
  });

  it('passes the people and texts to the script safely', async () => {
    await env.DB.prepare("INSERT INTO people (id, name, name_key, colour) VALUES (3, '</script><b>x', '</script><b>x', '#000')").run();
    const html = await feed();
    const json = html.match(/<script type="application\/json" id="pc-config">(.*?)<\/script>/)![1]!;
    expect(json).not.toContain('</script>');
    expect(JSON.parse(json).people).toContainEqual({ id: 3, name: '</script><b>x', group: null });
  });

  it('shows the empty state without papers', async () => {
    await env.DB.prepare('DELETE FROM papers').run();
    expect(await feed()).toContain('No papers yet. Share the first one above.');
  });
});

describe('Read later', () => {
  it('saves and removes per person, and shows on the card for the script', async () => {
    let res = await api('/api/papers/2/later', { person: 1, on: true });
    expect(await res.json()).toEqual({ on: true, count: 1 });
    await api('/api/papers/2/later', { person: 2, on: true });
    res = await api('/api/papers/2/later', { person: 2, on: false });
    expect(await res.json()).toEqual({ on: false, count: 1 });
    const html = await feed();
    expect(card(html, 2)).toContain('data-later="1"');
    expect(card(html, 2)).toContain('class="later press"');
    expect(html).toContain('id="later-filter" data-tag="later" data-name="My read later" aria-pressed="false" hidden');
  });

  it('marking a paper as read takes it off that person\'s list only', async () => {
    await api('/api/papers/2/later', { person: 1, on: true });
    await api('/api/papers/2/later', { person: 2, on: true });
    await api('/api/papers/2/read', { person: 1, read: true });
    const rows = await env.DB.prepare('SELECT person_id FROM read_later WHERE paper_id = 2').all<{ person_id: number }>();
    expect(rows.results.map((r) => r.person_id)).toEqual([2]);
  });

  it('refuses bad input, unknown papers or people, and other lists', async () => {
    expect((await api('/api/papers/1/later', { person: 1 })).status).toBe(400);
    expect((await api('/api/papers/999/later', { person: 1, on: true })).status).toBe(404);
    expect((await api('/api/papers/1/later', { person: 999, on: true })).status).toBe(404);
    expect((await api('/api/papers/1/other', { person: 1, on: true })).status).toBe(404);
  });

  it('goes with a deleted paper', async () => {
    await api('/api/papers/2/later', { person: 1, on: true });
    await env.DB.prepare('DELETE FROM papers WHERE id = 2').run();
    expect(await env.DB.prepare('SELECT * FROM read_later').first()).toBeNull();
  });
});

describe('Read it', () => {
  it('marks and unmarks, one mark per person', async () => {
    let res = await api('/api/papers/2/read', { person: 1, read: true });
    expect(await res.json()).toEqual({ read: true, count: 1 });
    res = await api('/api/papers/2/read', { person: 1, read: true });
    expect(await res.json()).toEqual({ read: true, count: 1 });
    res = await api('/api/papers/1/read', { person: 2, read: false });
    expect(await res.json()).toEqual({ read: false, count: 1 });
  });

  it('refuses bad input and unknown papers or people', async () => {
    expect((await api('/api/papers/1/read', { person: 1 })).status).toBe(400);
    expect((await api('/api/papers/1/read', { person: 'x', read: true })).status).toBe(400);
    expect((await api('/api/papers/999/read', { person: 1, read: true })).status).toBe(404);
    expect((await api('/api/papers/1/read', { person: 999, read: true })).status).toBe(404);
  });

  it('needs a session and a same-site request', async () => {
    const noCookie = await call('/api/papers/1/read', { method: 'POST', body: '{"person":1,"read":true}', headers: { 'Content-Type': 'application/json', Origin: ORIGIN } });
    expect(noCookie.status).toBe(401);
    const crossSite = await call('/api/papers/1/read', { method: 'POST', body: '{"person":1,"read":true}', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', Cookie: cookie } });
    expect(crossSite.status).toBe(403);
  });
});

describe('Add me', () => {
  it('creates a person, and refuses a name that is taken, also written differently', async () => {
    const res = await api('/api/people', { name: '  Amira  ' });
    expect(res.status).toBe(201);
    const amira = (await res.json()) as { id: number; name: string };
    expect(amira.name).toBe('Amira');
    const again = await api('/api/people', { name: 'amira' });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'The name \u201CAmira\u201D is already taken. If that is you, choose it in the list. Otherwise, try another name.', taken: 'Amira' });
    expect((await api('/api/people', { name: 'SÁRA' })).status).toBe(409);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM people').first<{ n: number }>())!.n).toBe(3);
  });

  it('refuses empty and too long names', async () => {
    expect((await api('/api/people', { name: '  ' })).status).toBe(400);
    expect((await api('/api/people', { name: 'x'.repeat(41) })).status).toBe(400);
    expect((await api('/api/people', {})).status).toBe(400);
  });
});

describe('isoWeek', () => {
  // Reference values from Python's datetime.date.isocalendar().
  it.each([
    ['2026-12-29', 53],
    ['2021-01-03', 53],
    ['2024-12-30', 1],
    ['2026-01-01', 1],
    ['2025-06-15', 24],
    ['2027-01-04', 1],
  ])('%s is week %i', (date, week) => {
    expect(isoWeek(Date.parse(`${date}T12:00:00Z`))).toBe(week);
  });
});

describe('theme script', () => {
  it('is reachable without logging in (the login page uses it)', async () => {
    const res = await call('/theme.js');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('pc_theme');
  });
});

describe('welcome box', () => {
  it('is on the feed with the text, the names and Save / Not now', async () => {
    const html = await (await call('/', { headers: { Cookie: await loginCookie() } })).text();
    expect(html).toContain('<dialog id="welcome" class="welcome" aria-labelledby="welcome-title">');
    expect(html).toContain('Welcome to The PhD corner!');
    expect(html).toContain('ask the admin (Hampus).');
    expect(html).toContain('that&#39;s fine too');
    expect(html).toContain('id="welcome-later"');
    expect(html).toContain('id="how-link" hidden');
  });
});
