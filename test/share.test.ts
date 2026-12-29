import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGIN, call, loginCookie } from './helpers.ts';
import { DOI, PMID, TITLE, crossrefWork, esearchNone, mockApis } from './mock-apis.ts';

let cookie = '';
beforeAll(async () => {
  cookie = await loginCookie();
});
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM papers'),
    env.DB.prepare('DELETE FROM edits'),
    env.DB.prepare('DELETE FROM people'),
    env.DB.prepare('DELETE FROM lookup_cache'),
    env.DB.prepare('DELETE FROM tags WHERE id > 8'),
  ]);
});
afterEach(() => {
  vi.restoreAllMocks();
});

function post(path: string, entries: [string, string][]): Promise<Response> {
  return call(path, {
    method: 'POST',
    body: new URLSearchParams(entries).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN, Cookie: cookie },
  });
}

async function tagId(name: string): Promise<number> {
  const row = await env.DB.prepare('SELECT id FROM tags WHERE name = ?').bind(name).first<{ id: number }>();
  if (!row) throw new Error(`no tag ${name}`);
  return row.id;
}

async function addPerson(name: string): Promise<number> {
  const r = await env.DB.prepare("INSERT INTO people (name, name_key, colour) VALUES (?, lower(?), '#6D4C7D') RETURNING id").bind(name, name).first<{ id: number }>();
  return r!.id;
}

describe('share step 1: paste and preview', () => {
  it('refuses input that is not a DOI or PMID, keeping what was typed', async () => {
    mockApis();
    const res = await post('/share', [['input', 'not a doi']]);
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('does not look like a DOI');
    expect(html).toContain('value="not a doi"');
  });

  it('shows the fetched reference with links, people and tags', async () => {
    mockApis();
    await addPerson('Sara');
    const res = await post('/share', [['input', `https://doi.org/${DOI.toUpperCase()}.`]]);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Precision Balance Assessment in Parkinson&#39;s Disease');
    expect(html).toContain(`https://pubmed.ncbi.nlm.nih.gov/${PMID}/`);
    expect(html).toContain(`https://doi.org/${DOI}`);
    expect(html).toContain('https://www.mdpi.com/1424-8220/24/11/3673/pdf');
    expect(html).toContain('Free full text (download)');
    expect(html).toContain('>Sara</option>');
    expect(html).toContain('Psychometrics');
    expect(html).toContain(`name="doi" value="${DOI}"`);
    expect(html).not.toContain('name="title"'); // a fetched title is not editable
  });

  it('an open copy that is a web page, not a PDF, is labelled without "(download)"', async () => {
    mockApis({ unpaywall: { doi: DOI, best_oa_location: { url: 'https://europepmc.org/article/MED/38894463', url_for_pdf: null } } });
    const html = await (await post('/share', [['input', DOI]])).text();
    expect(html).toContain('>Free full text ↗</a>');
    expect(html).not.toContain('(download)');
  });

  it('a PMID that PubMed does not know is refused', async () => {
    mockApis({ esummary: { header: {}, result: { uids: ['999'], '999': { error: 'cannot get document summary' } } } });
    const res = await post('/share', [['input', 'PMID: 999']]);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('PubMed has no paper with that ID');
  });

  it('when the lookups fail, the preview says so and asks for the title', async () => {
    mockApis({ crossref: { status: 503 }, esearch: { status: 503 }, unpaywall: 'timeout' });
    const res = await post('/share', [['input', DOI]]);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('We could not reach Crossref, PubMed, Unpaywall just now');
    expect(html).toContain('Try the lookup again');
    expect(html).toContain('name="title"');
  }, 20000);

  it('escapes text from the outside world', async () => {
    const evil = structuredClone(crossrefWork);
    evil.message.title = ['Safe &lt;script&gt;alert(1)&lt;/script&gt; title'];
    mockApis({ crossref: evil });
    const html = await (await post('/share', [['input', DOI]])).text();
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('Safe &lt;script&gt;alert(1)&lt;/script&gt; title');
  });
});

describe('share step 2: save', () => {
  async function preview() {
    mockApis();
    expect((await post('/share', [['input', DOI]])).status).toBe(200);
  }

  it('needs a name and a topic', async () => {
    await preview();
    const res = await post('/share/save', [['doi', DOI], ['pmid', PMID]]);
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain('Choose your name');
    expect(html).toContain('Pick at least one topic');
  });

  it('saves with metadata from the server, a new person and a new coloured tag', async () => {
    await preview();
    const pd = await tagId("Parkinson's disease");
    const res = await post('/share/save', [
      ['doi', DOI], ['pmid', PMID], ['title', 'IGNORED: the fetched title wins'],
      ['person', 'new'], ['new_person', '  Nora  '],
      ['tag', String(pd)], ['new_method', 'Pose tracking'], ['new_type', 'Original article'],
      ['note', 'Nice open dataset.'],
    ]);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toMatch(/^\/\?saved=\d+&me=\d+#paper-\d+$/);

    const paper = await env.DB.prepare('SELECT * FROM papers').first<Record<string, unknown>>();
    expect(paper).toMatchObject({ doi: DOI, pmid: PMID, title: TITLE, journal: 'Sensors', year: 2024, note: 'Nice open dataset.', oa_is_pdf: 1 });
    expect(JSON.parse(paper!.authors_json as string)[0]).toEqual({ given: 'Nils', family: 'Ellrich' });
    expect(paper!.oa_url).toBe('https://www.mdpi.com/1424-8220/24/11/3673/pdf');
    const person = await env.DB.prepare('SELECT name, name_key FROM people').first();
    expect(person).toEqual({ name: 'Nora', name_key: 'nora' });
    const tags = await env.DB.prepare('SELECT t.name, t.kind, t.colour_light, t.colour_dark FROM paper_tags pt JOIN tags t ON t.id = pt.tag_id ORDER BY t.kind').all();
    expect(tags.results).toEqual([
      { name: 'Pose tracking', kind: 'method', colour_light: '#7A4A2A', colour_dark: '#E8B48F' }, // first unused palette colour
      { name: "Parkinson's disease", kind: 'topic', colour_light: '#6D4C7D', colour_dark: '#C9B3E6' },
      { name: 'Original article', kind: 'type', colour_light: null, colour_dark: null },
    ]);

    const home = await (await call('/', { headers: { Cookie: cookie } })).text();
    expect(home).toContain(TITLE.replace("'", '&#39;'));
    expect(home).toContain('<strong>Nora</strong>');
    expect(home).toContain('Ellrich N, Example K, Sample AL et al.');
    expect(home).toContain('Free full text (download)');
  });

  it('"+ Add me" with a name that is taken shows a message and keeps the choices', async () => {
    await preview();
    await addPerson('Hampus');
    const res = await post('/share/save', [['doi', DOI], ['person', 'new'], ['new_person', 'hampus'], ['tag', String(await tagId('Stroke'))], ['note', 'Keep me']]);
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain('The name \u201CHampus\u201D is already taken. If that is you, choose it in the list. Otherwise, try another name.');
    expect(html).toContain('value="hampus"');
    expect(html).toContain('>Keep me</textarea>');
    expect((await env.DB.prepare('SELECT count(*) AS n FROM papers').first<{ n: number }>())!.n).toBe(0);
  });

  it('a typed tag that matches an existing one apart from punctuation is reused', async () => {
    await preview();
    const sara = await addPerson('Sara');
    const res = await post('/share/save', [['doi', DOI], ['person', String(sara)], ['new_topic', 'parkinsons disease, STROKE']]);
    expect(res.status).toBe(303);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM tags').first<{ n: number }>())!.n).toBe(8);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM paper_tags').first<{ n: number }>())!.n).toBe(2);
  });

  it('asks "Did you mean" for a near miss, then uses the chosen tag', async () => {
    await preview();
    const sara = await addPerson('Sara');
    const base: [string, string][] = [['doi', DOI], ['person', String(sara)], ['new_topic', 'Storke']];
    const first = await post('/share/save', base);
    expect(first.status).toBe(422);
    const html = await first.text();
    expect(html).toContain('looks like an existing topic');
    const stroke = await tagId('Stroke');
    expect(html).toContain(`value="use:topic:${stroke}:Storke"`);

    const second = await post('/share/save', [...base, ['resolve', `use:topic:${stroke}:Storke`]]);
    expect(second.status).toBe(303);
    const linked = await env.DB.prepare('SELECT tag_id FROM paper_tags').all<{ tag_id: number }>();
    expect(linked.results.map((r) => r.tag_id)).toEqual([stroke]);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM tags WHERE name = 'Storke'").first<{ n: number }>())!.n).toBe(0);
  });

  it('"No, create" makes the new tag after all', async () => {
    await preview();
    const sara = await addPerson('Sara');
    const res = await post('/share/save', [['doi', DOI], ['person', String(sara)], ['new_topic', 'Storke'], ['resolve', 'new:topic:Storke']]);
    expect(res.status).toBe(303);
    expect((await env.DB.prepare("SELECT kind FROM tags WHERE name = 'Storke'").first())).toEqual({ kind: 'topic' });
  });

  it('a note longer than 280 characters is refused', async () => {
    await preview();
    const sara = await addPerson('Sara');
    const res = await post('/share/save', [['doi', DOI], ['person', String(sara)], ['tag', String(await tagId('Stroke'))], ['note', 'x'.repeat(281)]]);
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('at most 280 characters');
  });

  it('after failed lookups the poster types the title; a later lookup fills in the rest', async () => {
    mockApis({ crossref: { status: 503 }, esearch: { status: 503 }, unpaywall: { status: 503 } });
    await post('/share', [['input', DOI]]);
    const sara = await addPerson('Sara');
    const fields: [string, string][] = [['doi', DOI], ['person', String(sara)], ['tag', String(await tagId('Stroke'))]];
    expect((await post('/share/save', fields)).status).toBe(422); // title missing
    const saved = await post('/share/save', [...fields, ['title', 'My typed title']]);
    expect(saved.status).toBe(303);
    const id = Number(saved.headers.get('Location')!.match(/saved=(\d+)/)![1]);
    expect(await env.DB.prepare('SELECT title, pmid, journal FROM papers').first()).toEqual({ title: 'My typed title', pmid: null, journal: null });

    vi.restoreAllMocks();
    mockApis();
    const again = await post(`/papers/${id}/lookup`, []);
    expect(again.status).toBe(303);
    expect(await env.DB.prepare('SELECT title, pmid, journal, year FROM papers').first()).toEqual({ title: 'My typed title', pmid: PMID, journal: 'Sensors', year: 2024 });
    const edits = await env.DB.prepare('SELECT field FROM edits ORDER BY id').all<{ field: string }>();
    expect(edits.results.map((e) => e.field)).toEqual(['lookup:pmid', 'lookup:authors_json', 'lookup:journal', 'lookup:year', 'lookup:abstract', 'lookup:oa_url', 'lookup:oa_is_pdf']);
  });

  it('saving needs the identifiers from the preview', async () => {
    mockApis();
    const res = await post('/share/save', [['person', 'new'], ['new_person', 'X']]);
    expect(res.status).toBe(400);
  });
});

describe('duplicates', () => {
  async function shared(): Promise<number> {
    mockApis();
    await post('/share', [['input', DOI]]);
    const sara = await addPerson('Sara');
    const res = await post('/share/save', [['doi', DOI], ['person', String(sara)], ['tag', String(await tagId('Stroke'))]]);
    vi.restoreAllMocks();
    return Number(res.headers.get('Location')!.match(/saved=(\d+)/)![1]);
  }

  it('the same DOI, in any form, shows "Already shared" without asking the APIs', async () => {
    await shared();
    const m = mockApis();
    for (const input of [DOI, `https://doi.org/${DOI.toUpperCase()}`, `doi:${DOI}.`]) {
      const res = await post('/share', [['input', input]]);
      expect(res.status).toBe(409);
      expect(await res.text()).toMatch(/Already shared by Sara on \d{1,2} \w+ \d{4}/);
    }
    expect(m.calls).toEqual([]);
  });

  it('the same paper by its PubMed link is found too', async () => {
    await shared();
    mockApis();
    const res = await post('/share', [['input', `https://pubmed.ncbi.nlm.nih.gov/${PMID}/`]]);
    expect(res.status).toBe(409);
  });

  it('a save racing another save of the same paper ends on the duplicate page', async () => {
    await shared();
    mockApis();
    const sara = (await env.DB.prepare('SELECT id FROM people').first<{ id: number }>())!.id;
    const res = await post('/share/save', [['doi', DOI], ['person', String(sara)], ['tag', String(await tagId('Stroke'))]]);
    expect(res.status).toBe(409);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM papers').first<{ n: number }>())!.n).toBe(1);
  });

  it('tags and a note can be added to the existing paper, with history', async () => {
    const id = await shared();
    const jonas = await addPerson('Jonas');
    const rct = await tagId('RCT');
    const res = await post(`/papers/${id}/add`, [['person', String(jonas)], ['tag', String(rct)], ['new_type', 'Meta-analysis'], ['note', 'Read section 3.']]);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`/?updated=${id}&me=${jonas}#paper-${id}`);
    expect((await env.DB.prepare('SELECT note FROM papers').first())).toEqual({ note: 'Read section 3.' });
    const edits = await env.DB.prepare('SELECT person_id, field, old_value, new_value FROM edits ORDER BY id').all();
    expect(edits.results).toEqual([
      { person_id: jonas, field: 'tag_added', old_value: null, new_value: 'RCT' },
      { person_id: jonas, field: 'tag_added', old_value: null, new_value: 'Meta-analysis' },
      { person_id: jonas, field: 'note', old_value: null, new_value: 'Read section 3.' },
    ]);
  });

  it('adding needs a name, and nothing changed is reported as such', async () => {
    const id = await shared();
    expect((await post(`/papers/${id}/add`, [['note', 'x']])).status).toBe(422);
    const sara = (await env.DB.prepare("SELECT id FROM people WHERE name = 'Sara'").first<{ id: number }>())!.id;
    const res = await post(`/papers/${id}/add`, [['person', String(sara)], ['tag', String(await tagId('Stroke'))]]);
    expect(res.headers.get('Location')).toMatch(/^\/\?updated=none/);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM edits').first<{ n: number }>())!.n).toBe(0);
  });
});

describe('not found anywhere', () => {
  it('a DOI nobody knows can still be shared with a typed title', async () => {
    mockApis({ crossref: { status: 404 }, esearch: esearchNone, unpaywall: { status: 404 } });
    const html = await (await post('/share', [['input', '10.9999/unknown']])).text();
    expect(html).toContain('We could not find this DOI');
    const sara = await addPerson('Sara');
    const res = await post('/share/save', [['doi', '10.9999/unknown'], ['person', String(sara)], ['tag', String(await tagId('Stroke'))], ['title', 'A grey-literature report']]);
    expect(res.status).toBe(303);
  });
});
