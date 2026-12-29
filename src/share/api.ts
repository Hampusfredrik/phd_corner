import type { Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { t } from '../strings.ts';
import { cleanName, fuzzyKey, nameKey } from '../lib/names.ts';
import { personColour } from '../design/palette.ts';
import { listPeople } from '../db/queries.ts';
import { NAME_MAX } from './form.ts';

/** Small JSON endpoints used by the feed's script. Behind the same session and same-site checks as everything else. */
export function apiRoutes(app: Hono<AppEnv>): void {
  // "Read it": one mark per person per paper.
  app.post('/api/papers/:id/read', async (c) => {
    const paperId = Number(c.req.param('id'));
    const body = (await c.req.json().catch(() => null)) as { person?: unknown; read?: unknown } | null;
    const personId = Number(body?.person);
    if (!Number.isInteger(paperId) || !Number.isInteger(personId) || typeof body?.read !== 'boolean') {
      return c.json({ error: t.feed.readFailed }, 400);
    }
    const [paper, person] = await Promise.all([
      c.env.DB.prepare('SELECT id FROM papers WHERE id = ?').bind(paperId).first(),
      c.env.DB.prepare('SELECT id FROM people WHERE id = ?').bind(personId).first(),
    ]);
    if (!paper || !person) return c.json({ error: t.errors.notFound }, 404);
    await c.env.DB.prepare(
      body.read
        ? 'INSERT OR IGNORE INTO reads (paper_id, person_id) VALUES (?, ?)'
        : 'DELETE FROM reads WHERE paper_id = ? AND person_id = ?',
    )
      .bind(paperId, personId)
      .run();
    const count = await c.env.DB.prepare('SELECT count(*) AS n FROM reads WHERE paper_id = ?').bind(paperId).first<{ n: number }>();
    return c.json({ read: body.read, count: count?.n ?? 0 });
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
