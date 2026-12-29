import { nameKey } from '../lib/names.ts';
import { nextTagColour, personColour } from '../design/palette.ts';
import type { Reference } from '../lookup/types.ts';
import type { Plan } from './form.ts';

function personStatements(db: D1Database, plan: Plan, peopleCount: number): { stmts: D1PreparedStatement[]; idSql: string; idArgs: unknown[] } {
  if ('id' in plan.person) return { stmts: [], idSql: '?', idArgs: [plan.person.id] };
  const key = nameKey(plan.person.newName);
  return {
    stmts: [
      db
        .prepare('INSERT INTO people (name, name_key, colour) VALUES (?, ?, ?) ON CONFLICT (name_key) DO NOTHING')
        .bind(plan.person.newName, key, personColour(peopleCount)),
    ],
    idSql: '(SELECT id FROM people WHERE name_key = ?)',
    idArgs: [key],
  };
}

async function tagStatements(db: D1Database, plan: Plan): Promise<D1PreparedStatement[]> {
  if (plan.newTags.length === 0) return [];
  const { results } = await db.prepare('SELECT colour_light FROM tags WHERE colour_light IS NOT NULL').all<{ colour_light: string }>();
  const used = results.map((r) => r.colour_light);
  return plan.newTags.map((t) => {
    // Paper types are shown as plain text and get no colour (see migrations/0001_init.sql).
    const colour = t.kind === 'type' ? null : nextTagColour(used);
    if (colour) used.push(colour.light);
    return db
      .prepare('INSERT INTO tags (name, name_key, kind, colour_light, colour_dark) VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind, name_key) DO NOTHING')
      .bind(t.name, nameKey(t.name), t.kind, colour?.light ?? null, colour?.dark ?? null);
  });
}

function linkTags(db: D1Database, plan: Plan, paperSql: string, paperArgs: unknown[]): D1PreparedStatement[] {
  return [
    ...plan.tagIds.map((id) =>
      db.prepare(`INSERT OR IGNORE INTO paper_tags (paper_id, tag_id) SELECT ${paperSql}, id FROM tags WHERE id = ?`).bind(...paperArgs, id),
    ),
    ...plan.newTags.map((t) =>
      db
        .prepare(`INSERT OR IGNORE INTO paper_tags (paper_id, tag_id) SELECT ${paperSql}, id FROM tags WHERE kind = ? AND name_key = ?`)
        .bind(...paperArgs, t.kind, nameKey(t.name)),
    ),
  ];
}

export type SaveResult = { ok: true; id: number } | { ok: false; duplicate: true };

/** Saves a new paper with its poster and tags in one transaction (a D1 batch). */
export async function savePaper(db: D1Database, plan: Plan, ref: Reference, now = Date.now()): Promise<SaveResult> {
  const count = (await db.prepare('SELECT count(*) AS n FROM people').first<{ n: number }>())?.n ?? 0;
  const person = personStatements(db, plan, count);
  const paperSql = ref.doi ? '(SELECT id FROM papers WHERE doi = ?)' : '(SELECT id FROM papers WHERE pmid = ?)';
  const paperArgs = [ref.doi ?? ref.pmid];
  const title = ref.title ?? plan.title;
  if (!title) throw new Error('savePaper needs a title');
  const stmts = [
    ...person.stmts,
    ...(await tagStatements(db, plan)),
    db
      .prepare(
        `INSERT INTO papers (doi, pmid, title, authors_json, journal, year, abstract, oa_url, oa_is_pdf, note, added_by, added_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${person.idSql}, ?, ?)`,
      )
      .bind(ref.doi, ref.pmid, title, JSON.stringify(ref.authors), ref.journal, ref.year, ref.abstract, ref.oaUrl, ref.oaIsPdf ? 1 : 0, plan.note, ...person.idArgs, now, now),
    ...linkTags(db, plan, paperSql, paperArgs),
  ];
  try {
    await db.batch(stmts);
  } catch (err) {
    if (/UNIQUE constraint failed: papers\./.test(String(err))) return { ok: false, duplicate: true };
    throw err;
  }
  const row = await db.prepare(paperSql.slice(1, -1)).bind(...paperArgs).first<{ id: number }>();
  return { ok: true, id: row!.id };
}

/**
 * Adds tags and sets the note on an existing paper, and writes one row per change to `edits`.
 * Returns the number of changes.
 */
export async function addToPaper(db: D1Database, paperId: number, plan: Plan, oldNote: string | null, oldTagIds: number[], now = Date.now()): Promise<number> {
  const count = (await db.prepare('SELECT count(*) AS n FROM people').first<{ n: number }>())?.n ?? 0;
  const person = personStatements(db, plan, count);
  const newIds = plan.tagIds.filter((id) => !oldTagIds.includes(id));
  const p: Plan = { ...plan, tagIds: newIds };
  const changes = newIds.length + plan.newTags.length + (plan.note !== oldNote ? 1 : 0);
  if (changes === 0) return 0;

  const edit = (field: string, oldValue: string | null, newValueSql: string, newArgs: unknown[]) =>
    db
      .prepare(`INSERT INTO edits (paper_id, person_id, field, old_value, new_value, created_at) VALUES (?, ${person.idSql}, ?, ?, ${newValueSql}, ?)`)
      .bind(paperId, ...person.idArgs, field, oldValue, ...newArgs, now);

  const stmts: D1PreparedStatement[] = [
    ...person.stmts,
    ...(await tagStatements(db, p)),
    ...linkTags(db, p, '?', [paperId]),
    ...newIds.map((id) => edit('tag_added', null, '(SELECT name FROM tags WHERE id = ?)', [id])),
    ...p.newTags.map((t) => edit('tag_added', null, '?', [t.name])),
  ];
  if (plan.note !== oldNote) {
    stmts.push(db.prepare('UPDATE papers SET note = ?, updated_at = ? WHERE id = ?').bind(plan.note, now, paperId));
    stmts.push(edit('note', oldNote, '?', [plan.note]));
  } else {
    stmts.push(db.prepare('UPDATE papers SET updated_at = ? WHERE id = ?').bind(now, paperId));
  }
  await db.batch(stmts);
  return changes;
}

/** Fills in fields that are still empty after a later lookup, and logs each change. */
export async function fillMissing(db: D1Database, paperId: number, current: { title: string; authors: unknown[]; journal: string | null; year: number | null; abstract: string | null; oa_url: string | null; pmid: string | null; doi: string | null }, ref: Reference, now = Date.now()): Promise<string[]> {
  const updates: [string, unknown, string | null][] = [];
  if (!current.pmid && ref.pmid) updates.push(['pmid', ref.pmid, null]);
  if (!current.doi && ref.doi) updates.push(['doi', ref.doi, null]);
  if (current.authors.length === 0 && ref.authors.length) updates.push(['authors_json', JSON.stringify(ref.authors), null]);
  if (!current.journal && ref.journal) updates.push(['journal', ref.journal, null]);
  if (!current.year && ref.year) updates.push(['year', ref.year, null]);
  if (!current.abstract && ref.abstract) updates.push(['abstract', ref.abstract, null]);
  if (!current.oa_url && ref.oaUrl) updates.push(['oa_url', ref.oaUrl, null]);
  if (updates.length === 0) return [];
  if (!current.oa_url && ref.oaUrl && ref.oaIsPdf) updates.push(['oa_is_pdf', 1, null]);
  const stmts = updates.flatMap(([field, value]) => [
    db.prepare(`UPDATE papers SET ${field} = ?, updated_at = ? WHERE id = ?`).bind(value, now, paperId),
    db.prepare('INSERT INTO edits (paper_id, person_id, field, old_value, new_value, created_at) VALUES (?, NULL, ?, NULL, ?, ?)').bind(paperId, `lookup:${field}`, String(value), now),
  ]);
  try {
    await db.batch(stmts);
  } catch (err) {
    // Another paper already has this DOI or PMID: leave this one as it is.
    if (/UNIQUE constraint failed/.test(String(err))) return [];
    throw err;
  }
  return updates.map(([f]) => f);
}

/**
 * Sets a paper's tags and note to what the edit form chose: adds and removes tags, changes the
 * note, and writes one `edits` row per change. Returns the number of changes.
 */
export async function editPaper(db: D1Database, paperId: number, plan: Plan, oldNote: string | null, oldTags: { id: number; name: string }[], now = Date.now()): Promise<number> {
  const added = await addToPaper(db, paperId, plan, oldNote, oldTags.map((t) => t.id), now);
  const keep = new Set(plan.tagIds);
  const removed = oldTags.filter((t) => !keep.has(t.id));
  if (removed.length === 0) return added;
  const count = (await db.prepare('SELECT count(*) AS n FROM people').first<{ n: number }>())?.n ?? 0;
  // The person row exists by now if addToPaper created it; otherwise this inserts it.
  const person = personStatements(db, plan, count);
  await db.batch([
    ...person.stmts,
    ...removed.flatMap((t) => [
      db.prepare('DELETE FROM paper_tags WHERE paper_id = ? AND tag_id = ?').bind(paperId, t.id),
      db
        .prepare(`INSERT INTO edits (paper_id, person_id, field, old_value, new_value, created_at) VALUES (?, ${person.idSql}, 'tag_removed', ?, NULL, ?)`)
        .bind(paperId, ...person.idArgs, t.name, now),
    ]),
    db.prepare('UPDATE papers SET updated_at = ? WHERE id = ?').bind(now, paperId),
  ]);
  return added + removed.length;
}

export const COMMENT_MAX = 2000;

/** Adds a comment (creating the person first if the name is new). */
export async function addComment(db: D1Database, paperId: number, person: Plan['person'], body: string, now = Date.now()): Promise<void> {
  const count = (await db.prepare('SELECT count(*) AS n FROM people').first<{ n: number }>())?.n ?? 0;
  const p = personStatements(db, { person, tagIds: [], newTags: [], title: null, note: null }, count);
  await db.batch([
    ...p.stmts,
    db.prepare(`INSERT INTO comments (paper_id, person_id, body, created_at) VALUES (?, ${p.idSql}, ?, ?)`).bind(paperId, ...p.idArgs, body, now),
  ]);
}
