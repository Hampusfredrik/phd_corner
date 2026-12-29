import type { Context, Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from '../env.ts';
import { t } from '../strings.ts';
import { allPapers, getPaper, listFeedback, listGroups, listPeople, listTags } from '../db/queries.ts';
import { cleanName, fuzzyKey, nameKey } from '../lib/names.ts';
import { TAG_PALETTE } from '../design/palette.ts';
import { AdminPage } from '../pages/admin.tsx';
import { activeInviteToken, rotateInviteToken } from '../auth/invite.ts';
import { COOKIE_NAMES, cookieOptions, createSessionValue } from '../auth/session.ts';
import { NAME_MAX, NOTE_MAX, TITLE_MAX } from '../share/form.ts';
import { GROUP_MAX } from '../share/api.ts';

/** Everything here sits behind the admin session check in app.tsx (and the group session check). */

const ERRORS = { nameTaken: t.admin.nameTaken, nameEmpty: t.admin.nameEmpty, mergeSame: t.admin.mergeSame, yearInvalid: t.admin.yearInvalid } as const;
const DONE = { saved: t.admin.saved, deleted: t.admin.deleted, rotated: t.admin.rotated } as const;

function back(c: Context<AppEnv>, anchor: string, result: { done?: keyof typeof DONE; error?: keyof typeof ERRORS }) {
  const q = result.error ? `error=${result.error}` : `done=${result.done ?? 'saved'}`;
  return c.redirect(`/admin?${q}#${anchor}`, 303);
}

function idParam(c: Context<AppEnv>): number | null {
  const id = Number(c.req.param('id'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

function text(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function isUnique(err: unknown): boolean {
  return /UNIQUE constraint failed/.test(String(err));
}

export function adminRoutes(app: Hono<AppEnv>): void {
  app.get('/admin', async (c) => {
    const db = c.env.DB;
    const [tags, people, papers, uses, posted, invite, setting, groups, feedback] = await Promise.all([
      listTags(db),
      listPeople(db),
      allPapers(db),
      db.prepare('SELECT tag_id, count(*) AS n FROM paper_tags GROUP BY tag_id').all<{ tag_id: number; n: number }>(),
      db.prepare('SELECT added_by, count(*) AS n FROM papers WHERE added_by IS NOT NULL GROUP BY added_by').all<{ added_by: number; n: number }>(),
      activeInviteToken(c.env),
      db.prepare("SELECT updated_at FROM settings WHERE key = 'invite_token'").first<{ updated_at: number }>(),
      listGroups(db),
      listFeedback(db),
    ]);
    const useMap = new Map(uses.results.map((r) => [r.tag_id, r.n]));
    const postMap = new Map(posted.results.map((r) => [r.added_by, r.n]));
    const error = ERRORS[c.req.query('error') as keyof typeof ERRORS];
    const flash = DONE[c.req.query('done') as keyof typeof DONE];
    return c.html(
      <AdminPage
        tags={tags.map((x) => ({ ...x, uses: useMap.get(x.id) ?? 0 }))}
        people={people.map((p) => ({ ...p, papers: postMap.get(p.id) ?? 0 }))}
        papers={papers}
        groups={groups}
        feedback={feedback}
        inviteLink={`${new URL(c.req.url).origin}/join/${invite}`}
        inviteChangedAt={setting?.updated_at ?? null}
        flash={flash}
        error={error}
      />,
    );
  });

  app.post('/admin/logout', (c) => {
    deleteCookie(c, COOKIE_NAMES.admin, { path: '/' });
    return c.redirect('/', 303);
  });

  // --- Tags ----------------------------------------------------------------------------------
  app.post('/admin/tags/:id/rename', async (c) => {
    const id = idParam(c);
    const name = cleanName(text((await c.req.parseBody()).name));
    if (!id) return c.text(t.errors.notFound, 404);
    if (!name || name.length > NAME_MAX) return back(c, `tag-${id}`, { error: 'nameEmpty' });
    try {
      await c.env.DB.prepare('UPDATE tags SET name = ?, name_key = ? WHERE id = ?').bind(name, nameKey(name), id).run();
    } catch (err) {
      if (isUnique(err)) return back(c, `tag-${id}`, { error: 'nameTaken' });
      throw err;
    }
    return back(c, `tag-${id}`, {});
  });

  app.post('/admin/tags/:id/colour', async (c) => {
    const id = idParam(c);
    const colour = TAG_PALETTE[Number(text((await c.req.parseBody()).colour))];
    if (!id || !colour) return back(c, 'tags', {});
    // Paper types have no colour (they are shown as plain text).
    await c.env.DB.prepare("UPDATE tags SET colour_light = ?, colour_dark = ? WHERE id = ? AND kind <> 'type'").bind(colour.light, colour.dark, id).run();
    return back(c, `tag-${id}`, {});
  });

  app.post('/admin/tags/:id/merge', async (c) => {
    const id = idParam(c);
    const into = Number(text((await c.req.parseBody()).into));
    if (!id) return c.text(t.errors.notFound, 404);
    const db = c.env.DB;
    const [from, to] = await Promise.all([
      db.prepare('SELECT id, kind FROM tags WHERE id = ?').bind(id).first<{ id: number; kind: string }>(),
      db.prepare('SELECT id, kind FROM tags WHERE id = ?').bind(into).first<{ id: number; kind: string }>(),
    ]);
    if (!from || !to || from.id === to.id || from.kind !== to.kind) return back(c, `tag-${id}`, { error: 'mergeSame' });
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO paper_tags (paper_id, tag_id) SELECT paper_id, ? FROM paper_tags WHERE tag_id = ?').bind(to.id, from.id),
      // Removing the tag also removes its paper_tags rows (ON DELETE CASCADE; D1 enforces foreign keys).
      db.prepare('DELETE FROM tags WHERE id = ?').bind(from.id),
    ]);
    return back(c, `tag-${to.id}`, {});
  });

  // --- People --------------------------------------------------------------------------------
  app.post('/admin/people/:id/rename', async (c) => {
    const id = idParam(c);
    const name = cleanName(text((await c.req.parseBody()).name));
    if (!id) return c.text(t.errors.notFound, 404);
    if (!name || name.length > NAME_MAX) return back(c, `person-${id}`, { error: 'nameEmpty' });
    try {
      await c.env.DB.prepare('UPDATE people SET name = ?, name_key = ? WHERE id = ?').bind(name, nameKey(name), id).run();
    } catch (err) {
      if (isUnique(err)) return back(c, `person-${id}`, { error: 'nameTaken' });
      throw err;
    }
    return back(c, `person-${id}`, {});
  });

  app.post('/admin/people/:id/merge', async (c) => {
    const id = idParam(c);
    const into = Number(text((await c.req.parseBody()).into));
    if (!id) return c.text(t.errors.notFound, 404);
    const db = c.env.DB;
    const [from, to] = await Promise.all([
      db.prepare('SELECT id FROM people WHERE id = ?').bind(id).first<{ id: number }>(),
      db.prepare('SELECT id FROM people WHERE id = ?').bind(into).first<{ id: number }>(),
    ]);
    if (!from || !to || from.id === to.id) return back(c, `person-${id}`, { error: 'mergeSame' });
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO reads (paper_id, person_id, created_at) SELECT paper_id, ?, created_at FROM reads WHERE person_id = ?').bind(to.id, from.id),
      db.prepare('INSERT OR IGNORE INTO read_later (paper_id, person_id, created_at) SELECT paper_id, ?, created_at FROM read_later WHERE person_id = ?').bind(to.id, from.id),
      db.prepare('UPDATE papers SET added_by = ? WHERE added_by = ?').bind(to.id, from.id),
      db.prepare('UPDATE edits SET person_id = ? WHERE person_id = ?').bind(to.id, from.id),
      db.prepare('UPDATE comments SET person_id = ? WHERE person_id = ?').bind(to.id, from.id),
      // The person's remaining read marks go with it (ON DELETE CASCADE).
      db.prepare('DELETE FROM people WHERE id = ?').bind(from.id),
    ]);
    return back(c, `person-${to.id}`, {});
  });

  // --- Papers --------------------------------------------------------------------------------
  app.post('/admin/papers/:id/edit', async (c) => {
    const id = idParam(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    if (!paper) return c.text(t.errors.notFound, 404);
    const body = await c.req.parseBody();
    const title = text(body.title).trim().replace(/\s+/g, ' ').slice(0, TITLE_MAX);
    const journal = text(body.journal).trim().replace(/\s+/g, ' ').slice(0, 300) || null;
    const yearText = text(body.year).trim();
    const year = yearText ? Number(yearText) : null;
    const note = text(body.note).trim().slice(0, NOTE_MAX) || null;
    if (!title) return back(c, `paper-${paper.id}`, { error: 'nameEmpty' });
    if (year !== null && !(Number.isInteger(year) && year >= 1000 && year <= 2999)) return back(c, `paper-${paper.id}`, { error: 'yearInvalid' });

    const now = Date.now();
    const changes: [string, string | number | null, string | number | null][] = [];
    if (title !== paper.title) changes.push(['title', paper.title, title]);
    if (journal !== paper.journal) changes.push(['journal', paper.journal, journal]);
    if (year !== paper.year) changes.push(['year', paper.year, year]);
    if (note !== paper.note) changes.push(['note', paper.note, note]);
    if (changes.length) {
      const db = c.env.DB;
      await db.batch(
        changes.flatMap(([field, oldV, newV]) => [
          db.prepare(`UPDATE papers SET ${field} = ?, updated_at = ? WHERE id = ?`).bind(newV, now, paper.id),
          db
            .prepare('INSERT INTO edits (paper_id, person_id, field, old_value, new_value, created_at) VALUES (?, NULL, ?, ?, ?, ?)')
            .bind(paper.id, `admin:${field}`, oldV === null ? null : String(oldV), newV === null ? null : String(newV), now),
        ]),
      );
    }
    return back(c, `paper-${paper.id}`, {});
  });

  // --- Research groups ---------------------------------------------------------------------------
  app.post('/admin/groups/add', async (c) => {
    const name = cleanName(text((await c.req.parseBody()).name));
    if (!name || name.length > GROUP_MAX || !fuzzyKey(name)) return back(c, 'groups', { error: 'nameEmpty' });
    const same = (await listGroups(c.env.DB)).some((g) => fuzzyKey(g.name) === fuzzyKey(name));
    if (same) return back(c, 'groups', { error: 'nameTaken' });
    await c.env.DB.prepare('INSERT INTO research_groups (name, name_key) VALUES (?, ?)').bind(name, nameKey(name)).run();
    return back(c, 'groups', {});
  });

  app.post('/admin/people/:id/group', async (c) => {
    const id = idParam(c);
    if (!id) return c.text(t.errors.notFound, 404);
    const raw = text((await c.req.parseBody()).group);
    const groupId = raw ? Number(raw) : null;
    if (groupId !== null && !(await c.env.DB.prepare('SELECT id FROM research_groups WHERE id = ?').bind(groupId).first())) {
      return c.text(t.errors.notFound, 404);
    }
    await c.env.DB.prepare('UPDATE people SET group_id = ? WHERE id = ?').bind(groupId, id).run();
    return back(c, `person-${id}`, {});
  });

  app.post('/admin/groups/:id/rename', async (c) => {
    const id = idParam(c);
    const name = cleanName(text((await c.req.parseBody()).name));
    if (!id) return c.text(t.errors.notFound, 404);
    if (!name || name.length > GROUP_MAX) return back(c, `group-${id}`, { error: 'nameEmpty' });
    try {
      await c.env.DB.prepare('UPDATE research_groups SET name = ?, name_key = ? WHERE id = ?').bind(name, nameKey(name), id).run();
    } catch (err) {
      if (isUnique(err)) return back(c, `group-${id}`, { error: 'nameTaken' });
      throw err;
    }
    return back(c, `group-${id}`, {});
  });

  app.post('/admin/groups/:id/delete', async (c) => {
    const id = idParam(c);
    if (!id) return c.text(t.errors.notFound, 404);
    // ON DELETE SET NULL on people.group_id: members keep their names, without a group.
    await c.env.DB.prepare('DELETE FROM research_groups WHERE id = ?').bind(id).run();
    return back(c, 'groups', { done: 'deleted' });
  });

  // --- Feedback ------------------------------------------------------------------------------------
  app.post('/admin/feedback/:id/delete', async (c) => {
    const id = idParam(c);
    if (!id) return c.text(t.errors.notFound, 404);
    await c.env.DB.prepare('DELETE FROM feedback WHERE id = ?').bind(id).run();
    return back(c, 'feedback', { done: 'deleted' });
  });

  app.post('/admin/papers/:id/delete', async (c) => {
    const id = idParam(c);
    const body = await c.req.parseBody();
    if (!id) return c.text(t.errors.notFound, 404);
    if (body.confirm !== 'yes') return back(c, `paper-${id}`, {});
    // Tags links, read marks and history go with it (ON DELETE CASCADE).
    await c.env.DB.prepare('DELETE FROM papers WHERE id = ?').bind(id).run();
    return back(c, 'papers', { done: 'deleted' });
  });

  // --- Comments ----------------------------------------------------------------------------------
  app.post('/admin/comments/:id/delete', async (c) => {
    const id = idParam(c);
    const row = id ? await c.env.DB.prepare('DELETE FROM comments WHERE id = ? RETURNING paper_id').bind(id).first<{ paper_id: number }>() : null;
    if (!row) return c.text(t.errors.notFound, 404);
    return c.redirect(`/papers/${row.paper_id}?commentDeleted=1#comments`, 303);
  });

  // --- Invite link -----------------------------------------------------------------------------
  app.post('/admin/invite/rotate', async (c) => {
    const body = await c.req.parseBody();
    if (body.confirm !== 'yes') return back(c, 'invite', {});
    await rotateInviteToken(c.env);
    // Every group session is now invalid. Give the admin a new one, so they can see and copy the new link.
    setCookie(c, COOKIE_NAMES.group, await createSessionValue(c.env, 'group'), cookieOptions(c.req.url, 'group'));
    return back(c, 'invite', { done: 'rotated' });
  });
}
