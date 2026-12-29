import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_PASSWORD, ORIGIN, call, cookieFrom, form, loginCookie } from './helpers.ts';
import { DOI, EFETCH_ABSTRACT, PMID, crossrefWork, mockApis } from './mock-apis.ts';

let group = '';
let both = '';
beforeAll(async () => {
  group = await loginCookie();
  const res = await call('/admin/login', { method: 'POST', body: form({ password: ADMIN_PASSWORD }).body, headers: { ...form({}).headers, Cookie: group } });
  both = `${group}; ${cookieFrom(res, 'pc_admin')!}`;
});

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM lookup_cache'),
    env.DB.prepare('DELETE FROM papers'),
    env.DB.prepare('DELETE FROM people'),
    env.DB.prepare("INSERT INTO people (id, name, name_key, colour) VALUES (1, 'Sara', 'sara', '#6D4C7D'), (2, 'Jonas', 'jonas', '#A2492F')"),
    env.DB.prepare(`INSERT INTO papers (id, doi, pmid, title, authors_json, journal, year, added_by, added_at) VALUES (1, '${DOI}', '${PMID}', 'First', '[{"family":"A"}]', 'J', 2024, 1, 1000)`),
    env.DB.prepare('INSERT INTO paper_tags (paper_id, tag_id) VALUES (1, 1)'),
  ]);
});
afterEach(() => vi.restoreAllMocks());

function post(path: string, data: Record<string, string>, cookie = group) {
  return call(path, { method: 'POST', body: new URLSearchParams(data).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN, Cookie: cookie } });
}
const page = async (path: string, cookie = group) => (await call(path, { headers: { Cookie: cookie } })).text();

describe('comments', () => {
  it('posts a comment with a name, shows it on the paper page and counts it on the feed', async () => {
    const res = await post('/papers/1/comments', { person: '2', body: '  Good  methods <b>section</b>.\r\nSecond line ' });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/papers/1?commented=1&me=2#comments');
    const html = await page('/papers/1?commented=1&me=2');
    expect(html).toContain('Your comment is posted.');
    expect(html).toContain('<strong>Jonas</strong>');
    expect(html).toContain('Good  methods &lt;b&gt;section&lt;/b&gt;.\nSecond line</p>');
    expect(await page('/')).toContain('<a class="lp press" href="/papers/1#comments">1 comment</a>');
  });

  it('a new name is created once; the same name again is refused with a message', async () => {
    await post('/papers/1/comments', { person: 'new', new_person: 'Amira', body: 'Hi' });
    const res = await post('/papers/1/comments', { person: 'new', new_person: 'amira', body: 'Again' });
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain('The name \u201CAmira\u201D is already taken. If that is you, choose it in the list. Otherwise, try another name.');
    expect(html).toContain('>Again</textarea>'); // the comment is kept, so nothing is lost
    expect((await env.DB.prepare("SELECT count(*) AS n FROM people WHERE name_key = 'amira'").first<{ n: number }>())!.n).toBe(1);
    expect(await page('/')).toContain('1 comment');
  });

  it('needs a name and a text of at most 2000 characters', async () => {
    let res = await post('/papers/1/comments', { person: '', body: '' });
    expect(res.status).toBe(422);
    let html = await res.text();
    expect(html).toContain('id="comment-person-error"');
    expect(html).toContain('Write a comment first.');
    res = await post('/papers/1/comments', { person: '1', body: 'x'.repeat(2001) });
    html = await res.text();
    expect(html).toContain('The comment is too long');
    expect(html).toContain('<option value="1" selected="">Sara</option>');
    expect((await env.DB.prepare('SELECT count(*) AS n FROM comments').first<{ n: number }>())!.n).toBe(0);
  });

  it('only the admin sees and uses the delete button', async () => {
    await post('/papers/1/comments', { person: '1', body: 'Delete me' });
    const id = (await env.DB.prepare('SELECT id FROM comments').first<{ id: number }>())!.id;
    expect(await page('/papers/1')).not.toContain('Delete comment');
    expect((await post(`/admin/comments/${id}/delete`, {})).status).toBe(401);
    expect(await page('/papers/1', both)).toContain(`action="/admin/comments/${id}/delete"`);
    const res = await post(`/admin/comments/${id}/delete`, {}, both);
    expect(res.headers.get('Location')).toBe('/papers/1?commentDeleted=1#comments');
    expect(await env.DB.prepare('SELECT id FROM comments').first()).toBeNull();
  });

  it('go with the paper when it is deleted, and move with a merged person', async () => {
    await post('/papers/1/comments', { person: '2', body: 'x' });
    await env.DB.prepare('INSERT INTO read_later (paper_id, person_id) VALUES (1, 2)').run();
    await post('/admin/people/2/merge', { into: '1' }, both);
    expect((await env.DB.prepare('SELECT person_id FROM comments').first<{ person_id: number }>())!.person_id).toBe(1);
    expect((await env.DB.prepare('SELECT person_id FROM read_later').first<{ person_id: number }>())!.person_id).toBe(1);
    await post('/admin/papers/1/delete', { confirm: 'yes' }, both);
    expect(await env.DB.prepare('SELECT id FROM comments').first()).toBeNull();
  });

  it('404 for an unknown paper', async () => {
    expect((await post('/papers/99/comments', { person: '1', body: 'x' })).status).toBe(404);
  });
});

describe('looking up a missing abstract from the paper page', () => {
  it('fills in the PubMed abstract and returns to the paper page', async () => {
    const w = structuredClone(crossrefWork) as { message: Record<string, unknown> };
    delete w.message.abstract;
    mockApis({ crossref: w });
    expect(await page('/papers/1')).toContain('name="back" value="paper"');
    const res = await post('/papers/1/lookup', { back: 'paper' });
    expect(res.headers.get('Location')).toMatch(/^\/papers\/1\?looked=\d+$/);
    const html = await page(res.headers.get('Location')!);
    expect(html).toContain(EFETCH_ABSTRACT.split('\n')[0]!.replace('<', '&lt;'));
    expect(html).toContain('New details were added.');
  });
});
