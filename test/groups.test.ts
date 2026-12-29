import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_PASSWORD, ORIGIN, call, cookieFrom, form, loginCookie } from './helpers.ts';

let group = '';
let both = '';
beforeAll(async () => {
  group = await loginCookie();
  const res = await call('/admin/login', { method: 'POST', body: form({ password: ADMIN_PASSWORD }).body, headers: { ...form({}).headers, Cookie: group } });
  both = `${group}; ${cookieFrom(res, 'pc_admin')!}`;
});

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM papers'),
    env.DB.prepare('DELETE FROM people'),
    env.DB.prepare('DELETE FROM research_groups'),
    env.DB.prepare('DELETE FROM feedback'),
    env.DB.prepare("INSERT INTO people (id, name, name_key, colour) VALUES (1, 'Sara', 'sara', '#6D4C7D'), (2, 'Jonas', 'jonas', '#A2492F')"),
    env.DB.prepare(`INSERT INTO papers (id, doi, title, authors_json, added_by, added_at) VALUES (1, '10.1/a', 'First', '[]', 1, 1000), (2, '10.1/b', 'Second', '[]', 2, 2000)`),
    env.DB.prepare('INSERT INTO paper_tags (paper_id, tag_id) VALUES (1, 1), (2, 1)'),
  ]);
});

function api(path: string, body: unknown, cookie = group) {
  return call(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie } });
}
function post(path: string, data: Record<string, string>, cookie = both) {
  return call(path, { method: 'POST', body: new URLSearchParams(data).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN, Cookie: cookie } });
}
const page = async (path: string, cookie = group) => (await call(path, { headers: { Cookie: cookie } })).text();

describe('research groups', () => {
  it('a new group is created once; the same name written differently joins it', async () => {
    const a = await (await api('/api/people/1/group', { group: 'new', newGroup: 'Neuro Lab' })).json<{ group: { id: number; name: string } }>();
    expect(a.group.name).toBe('Neuro Lab');
    const b = await (await api('/api/people/2/group', { group: 'new', newGroup: 'neuro-lab' })).json<{ group: { id: number } }>();
    expect(b.group.id).toBe(a.group.id);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM research_groups').first<{ n: number }>())!.n).toBe(1);
  });

  it('can be chosen, changed and removed; bad input is refused', async () => {
    const { group: g } = await (await api('/api/people/1/group', { group: 'new', newGroup: 'Gait group' })).json<{ group: { id: number } }>();
    expect((await api('/api/people/2/group', { group: g.id })).status).toBe(200);
    expect((await env.DB.prepare('SELECT group_id FROM people WHERE id = 2').first<{ group_id: number }>())!.group_id).toBe(g.id);
    expect(await (await api('/api/people/2/group', { group: null })).json()).toEqual({ group: null });
    expect((await api('/api/people/2/group', { group: 999 })).status).toBe(404);
    expect((await api('/api/people/99/group', { group: null })).status).toBe(404);
    expect((await api('/api/people/1/group', { group: 'new', newGroup: '   ' })).status).toBe(400);
    expect((await api('/api/people/1/group', { group: 'new', newGroup: 'x'.repeat(61) })).status).toBe(400);
  });

  it('shows on the card and the paper page, and filters the feed and exports', async () => {
    await api('/api/people/1/group', { group: 'new', newGroup: 'Gait group' });
    const id = (await env.DB.prepare('SELECT id FROM research_groups').first<{ id: number }>())!.id;
    const html = await page('/');
    expect(html).toContain('<strong>Sara</strong><span class="grp"> (Gait group)</span>');
    expect(html).toContain(`data-tag="g${id}" data-name="Gait group"`);
    expect(html).toContain(`data-group="${id}"`);
    expect(await page('/papers/1')).toContain('Shared by Sara (Gait group) on');
    const ris = await page(`/export.ris?tag=g${id}`);
    expect(ris).toContain('TI  - First');
    expect(ris).not.toContain('TI  - Second');
  });

  it('admin can rename and delete; members keep their names', async () => {
    await api('/api/people/1/group', { group: 'new', newGroup: 'Gait group' });
    const id = (await env.DB.prepare('SELECT id FROM research_groups').first<{ id: number }>())!.id;
    expect(await page('/admin', both)).toContain('Gait group <span class="muted">· 1 person</span>');
    await post(`/admin/groups/${id}/rename`, { name: 'Balance group' });
    expect(await page('/papers/1')).toContain('Shared by Sara (Balance group) on');
    expect((await post(`/admin/groups/${id}/delete`, {}, group)).status).toBe(401);
    await post(`/admin/groups/${id}/delete`, {});
    expect(await env.DB.prepare('SELECT group_id, name FROM people WHERE id = 1').first()).toEqual({ group_id: null, name: 'Sara' });
  });
});

describe('admin: add a group and set a person\'s group', () => {
  it('adds a group once, refuses empty or taken names, and sets or clears a person\'s group', async () => {
    let res = await post('/admin/groups/add', { name: '  Motor control lab ' });
    expect(res.headers.get('Location')).toBe('/admin?done=saved#groups');
    expect((await post('/admin/groups/add', { name: 'motor-control LAB' })).headers.get('Location')).toBe('/admin?error=nameTaken#groups');
    expect((await post('/admin/groups/add', { name: '  ' })).headers.get('Location')).toBe('/admin?error=nameEmpty#groups');
    expect((await post('/admin/groups/add', { name: 'x' }, group)).status).toBe(401);
    const id = (await env.DB.prepare("SELECT id FROM research_groups WHERE name = 'Motor control lab'").first<{ id: number }>())!.id;
    res = await post('/admin/people/2/group', { group: String(id) });
    expect(res.headers.get('Location')).toBe('/admin?done=saved#person-2');
    expect(await page('/admin', both)).toContain(`<option value="${id}" selected="">Motor control lab</option>`);
    expect(await page('/')).toContain('<strong>Jonas</strong><span class="grp"> (Motor control lab)</span>');
    await post('/admin/people/2/group', { group: '' });
    expect((await env.DB.prepare('SELECT group_id FROM people WHERE id = 2').first<{ group_id: number | null }>())!.group_id).toBeNull();
    expect((await post('/admin/people/2/group', { group: '999' })).status).toBe(404);
  });
});

describe('filter by who shared', () => {
  it('lists people who shared, and filters exports by person', async () => {
    const html = await page('/');
    expect(html).toContain('data-tag="p1" data-name="Shared by Sara"');
    expect(html).toContain('data-tag="p2" data-name="Shared by Jonas"');
    const ris = await page('/export.ris?tag=p2');
    expect(ris).toContain('TI  - Second');
    expect(ris).not.toContain('TI  - First');
  });
});

describe('feedback', () => {
  it('is saved with or without a name and listed for the admin only', async () => {
    expect((await api('/api/feedback', { body: '  The search is great.\r\nMore filters?  ', name: 'Sara' })).status).toBe(201);
    expect((await api('/api/feedback', { body: 'Anonymous <b>idea</b>' })).status).toBe(201);
    const admin = await page('/admin', both);
    expect(admin).toContain('The search is great.\nMore filters?');
    expect(admin).toContain('<strong>Sara</strong>');
    expect(admin).toContain('<strong>No name given</strong>');
    expect(admin).toContain('Anonymous &lt;b&gt;idea&lt;/b&gt;');
    expect(admin).toContain('Feedback (2)');
    expect(await page('/')).not.toContain('The search is great.');
  });

  it('refuses empty or too long text, and needs a session', async () => {
    expect((await api('/api/feedback', { body: '   ' })).status).toBe(400);
    expect((await api('/api/feedback', { body: 'x'.repeat(2001) })).status).toBe(400);
    expect((await api('/api/feedback', { body: 'ok', name: 'x'.repeat(41) })).status).toBe(400);
    const res = await call('/api/feedback', { method: 'POST', body: '{"body":"x"}', headers: { 'Content-Type': 'application/json', Origin: ORIGIN } });
    expect(res.status).toBe(401);
  });

  it('admin can delete it', async () => {
    await api('/api/feedback', { body: 'Delete me' });
    const id = (await env.DB.prepare('SELECT id FROM feedback').first<{ id: number }>())!.id;
    expect((await post(`/admin/feedback/${id}/delete`, {}, group)).status).toBe(401);
    await post(`/admin/feedback/${id}/delete`, {});
    expect(await env.DB.prepare('SELECT id FROM feedback').first()).toBeNull();
  });

  it('the feed has the Feedback button and box', async () => {
    const html = await page('/');
    expect(html).toContain('id="feedback-open" hidden');
    expect(html).toContain('<dialog id="feedback"');
  });
});
