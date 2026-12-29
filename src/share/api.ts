import type { Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { t } from '../strings.ts';
import { cleanName, fuzzyKey, nameKey } from '../lib/names.ts';
import { personColour } from '../design/palette.ts';
import { listPeople } from '../db/queries.ts';
import { NAME_MAX } from './form.ts';

/** Small JSON endpoints used by the feed's script. Behind the same session and same-site checks as everything else. */
export function apiRoutes(app: Hono<AppEnv>): void {
  // "Read it" and "Read later": one mark per person per paper in each list.
  // Marking a paper as read also takes it off that person's read-later list.
  const LISTS = { read: 'reads', later: 'read_later' } as const;
  app.post('/api/papers/:id/:list{read|later}', async (c) => {
    const list = c.req.param('list') as keyof typeof LISTS;
    const table = LISTS[list];
    const failed = list === 'read' ? t.feed.readFailed : t.feed.client.laterFailed;
    const paperId = Number(c.req.param('id'));
    const body = (await c.req.json().catch(() => null)) as { person?: unknown; on?: unknown; read?: unknown } | null;
    const personId = Number(body?.person);
    const on = list === 'read' ? body?.read : body?.on;
    if (!Number.isInteger(paperId) || !Number.isInteger(personId) || typeof on !== 'boolean') {
      return c.json({ error: failed }, 400);
    }
    const [paper, person] = await Promise.all([
      c.env.DB.prepare('SELECT id FROM papers WHERE id = ?').bind(paperId).first(),
      c.env.DB.prepare('SELECT id FROM people WHERE id = ?').bind(personId).first(),
    ]);
    if (!paper || !person) return c.json({ error: t.errors.notFound }, 404);
    const db = c.env.DB;
    await db.batch([
      db.prepare(on ? `INSERT OR IGNORE INTO ${table} (paper_id, person_id) VALUES (?, ?)` : `DELETE FROM ${table} WHERE paper_id = ? AND person_id = ?`).bind(paperId, personId),
      ...(list === 'read' && on ? [db.prepare('DELETE FROM read_later WHERE paper_id = ? AND person_id = ?').bind(paperId, personId)] : []),
    ]);
    const count = await db.prepare(`SELECT count(*) AS n FROM ${table} WHERE paper_id = ?`).bind(paperId).first<{ n: number }>();
    return c.json(list === 'read' ? { read: on, count: count?.n ?? 0 } : { on, count: count?.n ?? 0 });
  });

  // "+ Add me": a new display name. A name that is already taken (also written differently) is refused.
  app.post('/api/people', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { name?: unknown } | null;
    const name = cleanName(typeof body?.name === 'string' ? body.name : '');
    if (!name || name.length > NAME_MAX || !fuzzyKey(name)) return c.json({ error: t.share.errors.person }, 400);
    const people = await listPeople(c.env.DB);
    const same = people.find((p) => fuzzyKey(p.name) === fuzzyKey(name));
    if (same) return c.json({ error: t.share.errors.personTaken(same.name), taken: same.name }, 409);
    const row = await c.env.DB.prepare('INSERT INTO people (name, name_key, colour) VALUES (?, ?, ?) ON CONFLICT (name_key) DO UPDATE SET name = name RETURNING id, name')
      .bind(name, nameKey(name), personColour(people.length))
      .first<{ id: number; name: string }>();
    return c.json(row, 201);
  });
}
