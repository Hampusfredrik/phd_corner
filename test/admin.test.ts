import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_PASSWORD, ORIGIN, call, cookieFrom, form, loginCookie } from './helpers.ts';
import { TAG_PALETTE } from '../src/design/palette.ts';

let group = '';
let both = '';
let startTags: Record<string, unknown>[] = [];
beforeAll(async () => {
  startTags = (await env.DB.prepare('SELECT id, name, name_key, kind, colour_light, colour_dark FROM tags WHERE id <= 8').all<Record<string, unknown>>()).results;
  group = await loginCookie();
  const res = await call('/admin/login', { method: 'POST', body: form({ password: ADMIN_PASSWORD }).body, headers: { ...form({}).headers, Cookie: group } });
  both = `${group}; ${cookieFrom(res, 'pc_admin')!}`;
});

async function seed() {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM settings"),
    env.DB.prepare('DELETE FROM papers'),
    env.DB.prepare('DELETE FROM people'),
    env.DB.prepare('DELETE FROM tags'),
    // The starting tags, as the migration made them (tests below rename and merge them).
    ...startTags.map((r) => env.DB.prepare('INSERT INTO tags (id, name, name_key, kind, colour_light, colour_dark) VALUES (?, ?, ?, ?, ?, ?)').bind(r.id, r.name, r.name_key, r.kind, r.colour_light, r.colour_dark)),
    env.DB.prepare("INSERT INTO people (id, name, name_key, colour) VALUES (1, 'Sara', 'sara', '#6D4C7D'), (2, 'Sarah', 'sarah', '#A2492F'), (3, 'Jonas', 'jonas', '#2F6B4F')"),
    env.DB.prepare("INSERT INTO tags (id, name, name_key, kind) VALUES (20, 'Review', 'review', 'type')"),
    env.DB.prepare(`INSERT INTO papers (id, doi, title, journal, year, note, added_by, added_at)
      VALUES (1, '10.1/a', 'First', 'J', 2025, 'n', 1, 1000), (2, '10.1/b', 'Second', NULL, NULL, NULL, 2, 2000)`),
    env.DB.prepare('INSERT INTO paper_tags (paper_id, tag_id) VALUES (1, 1), (1, 2), (2, 2), (2, 5)'),
    env.DB.prepare('INSERT INTO reads (paper_id, person_id) VALUES (1, 1), (1, 2), (2, 2)'),
    env.DB.prepare("INSERT INTO edits (paper_id, person_id, field, new_value) VALUES (2, 2, 'note', 'x')"),
  ]);
}
beforeEach(seed);
afterEach(async () => {
  // A rotated invite token would log out the other test files' sessions.
  await env.DB.prepare('DELETE FROM settings').run();
});

function post(path: string, data: Record<string, string> = {}, cookie = both) {
  return call(path, { method: 'POST', body: new URLSearchParams(data).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN, Cookie: cookie } });
}
const q = <T,>(sql: string) => env.DB.prepare(sql).all<T>().then((r) => r.results);

describe('admin access', () => {
  it('every admin action needs the admin session, not only the group session', async () => {
    for (const path of ['/admin/tags/1/rename', '/admin/tags/1/colour', '/admin/tags/1/merge', '/admin/people/1/rename', '/admin/people/1/merge', '/admin/papers/1/edit', '/admin/papers/1/delete', '/admin/invite/rotate', '/admin/logout']) {
      const res = await post(path, { name: 'x', confirm: 'yes' }, group);
      expect(res.status, path).toBe(401);
    }
    expect((await q<{ name: string }>('SELECT name FROM tags WHERE id = 1'))[0]!.name).not.toBe('x');
  });

  it('shows the admin page with every section', async () => {
    const html = await (await call('/admin', { headers: { Cookie: both } })).text();
    for (const id of ['tags', 'people', 'papers', 'invite', 'passwords']) expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`/join/${env.INVITE_TOKEN}`);
    expect(html).toContain('The link uses the INVITE_TOKEN secret.');
    expect(html).toContain('npm run hash-password');
  });
});

describe('tags', () => {
  it('renames, and refuses a name another tag of the same kind has', async () => {
    expect((await post('/admin/tags/1/rename', { name: '  Parkinson  disease ' })).headers.get('Location')).toBe('/admin?done=saved#tag-1');
    expect((await q<{ name: string }>('SELECT name FROM tags WHERE id = 1'))[0]!.name).toBe('Parkinson disease');
    expect((await post('/admin/tags/1/rename', { name: 'stroke' })).headers.get('Location')).toBe('/admin?error=nameTaken#tag-1');
    expect((await post('/admin/tags/1/rename', { name: ' ' })).headers.get('Location')).toBe('/admin?error=nameEmpty#tag-1');
  });

  it('recolours from the palette only, and never a paper type', async () => {
    await post('/admin/tags/1/colour', { colour: '12' });
    expect((await q<{ colour_light: string }>('SELECT colour_light FROM tags WHERE id = 1'))[0]!.colour_light).toBe(TAG_PALETTE[12]!.light);
    await post('/admin/tags/1/colour', { colour: '99' });
    expect((await q<{ colour_light: string }>('SELECT colour_light FROM tags WHERE id = 1'))[0]!.colour_light).toBe(TAG_PALETTE[12]!.light);
    await post('/admin/tags/20/colour', { colour: '1' });
    expect((await q<{ colour_light: string | null }>('SELECT colour_light FROM tags WHERE id = 20'))[0]!.colour_light).toBeNull();
  });

  it('merges a tag into another of the same kind, keeping one link per paper', async () => {
    await post('/admin/tags/1/merge', { into: '2' });
    expect(await q('SELECT id FROM tags WHERE id = 1')).toHaveLength(0);
    expect(await q<{ paper_id: number }>('SELECT paper_id FROM paper_tags WHERE tag_id = 2 ORDER BY paper_id')).toEqual([{ paper_id: 1 }, { paper_id: 2 }]);
    expect((await post('/admin/tags/2/merge', { into: '5' })).headers.get('Location')).toBe('/admin?error=mergeSame#tag-2');
    expect(await q('SELECT id FROM tags WHERE id = 2')).toHaveLength(1);
  });
});

describe('people', () => {
  it('renames, and refuses a taken name', async () => {
    await post('/admin/people/3/rename', { name: 'Jonas E' });
    expect((await q<{ name: string }>('SELECT name FROM people WHERE id = 3'))[0]!.name).toBe('Jonas E');
    expect((await post('/admin/people/3/rename', { name: 'SARA' })).headers.get('Location')).toBe('/admin?error=nameTaken#person-3');
  });

  it('merges a person: papers, read marks and history move over', async () => {
    await post('/admin/people/2/merge', { into: '1' });
    expect(await q('SELECT id FROM people WHERE id = 2')).toHaveLength(0);
    expect(await q<{ added_by: number }>('SELECT added_by FROM papers ORDER BY id')).toEqual([{ added_by: 1 }, { added_by: 1 }]);
    expect(await q('SELECT paper_id, person_id FROM reads ORDER BY paper_id')).toEqual([{ paper_id: 1, person_id: 1 }, { paper_id: 2, person_id: 1 }]);
    expect(await q<{ person_id: number }>('SELECT person_id FROM edits')).toEqual([{ person_id: 1 }]);
  });
});

describe('papers', () => {
  it('edits title, journal, year and note, and logs each change', async () => {
    await post('/admin/papers/2/edit', { title: 'Second, fixed', journal: 'J Two', year: '2024', note: '' });
    const row = (await q<Record<string, unknown>>('SELECT title, journal, year, note FROM papers WHERE id = 2'))[0];
    expect(row).toEqual({ title: 'Second, fixed', journal: 'J Two', year: 2024, note: null });
    const edits = await q<{ field: string }>("SELECT field FROM edits WHERE field LIKE 'admin:%' ORDER BY id");
    expect(edits.map((e) => e.field)).toEqual(['admin:title', 'admin:journal', 'admin:year']);
    const page = await (await call('/papers/2', { headers: { Cookie: group } })).text();
    expect(page).toContain('<strong>Admin</strong> changed the title to “Second, fixed”');
    expect((await post('/admin/papers/2/edit', { title: 'x', year: '20' })).headers.get('Location')).toBe('/admin?error=yearInvalid#paper-2');
  });

  it('deletes only with the confirm box ticked, and takes tags, reads and history with it', async () => {
    await post('/admin/papers/2/delete', {});
    expect(await q('SELECT id FROM papers WHERE id = 2')).toHaveLength(1);
    await post('/admin/papers/2/delete', { confirm: 'yes' });
    expect(await q('SELECT id FROM papers WHERE id = 2')).toHaveLength(0);
    expect(await q('SELECT * FROM paper_tags WHERE paper_id = 2')).toHaveLength(0);
    expect(await q('SELECT * FROM reads WHERE paper_id = 2')).toHaveLength(0);
    expect(await q('SELECT * FROM edits WHERE paper_id = 2')).toHaveLength(0);
  });
});

describe('invite link', () => {
  it('rotates: the old link and old sessions stop working, the admin keeps going', async () => {
    const other = await loginCookie();
    const res = await post('/admin/invite/rotate', { confirm: 'yes' });
    expect(res.headers.get('Location')).toBe('/admin?done=rotated#invite');
    const fresh = cookieFrom(res, 'pc_session')!;
    expect(fresh).toBeTruthy();

    const token = (await q<{ value: string }>("SELECT value FROM settings WHERE key = 'invite_token'"))[0]!.value;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await call(`/join/${env.INVITE_TOKEN}`)).status).toBe(403);
    expect((await call(`/join/${token}`)).status).toBe(303);
    expect((await call('/', { headers: { Cookie: other } })).status).toBe(302);

    const admin = both.split('; ')[1]!;
    const html = await (await call('/admin?done=rotated', { headers: { Cookie: `${fresh}; ${admin}` } })).text();
    expect(html).toContain(`/join/${token}`);
    expect(html).toContain('A new invite link was made.');
  });

  it('does nothing without the confirm box', async () => {
    await post('/admin/invite/rotate', {});
    expect(await q('SELECT * FROM settings')).toHaveLength(0);
  });
});

describe('without the settings table', () => {
  it('falls back to the INVITE_TOKEN secret, so the site keeps working', async () => {
    const { activeInviteToken } = await import('../src/auth/invite.ts');
    const broken = { ...env, DB: { prepare: () => ({ first: () => Promise.reject(new Error('D1_ERROR: no such table: settings: SQLITE_ERROR')) }) } as unknown as D1Database };
    expect(await activeInviteToken(broken)).toBe(env.INVITE_TOKEN);
  });
});
