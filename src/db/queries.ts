import type { Author } from '../lookup/types.ts';

export type TagKind = 'topic' | 'method' | 'type';
export const TAG_KINDS: readonly TagKind[] = ['topic', 'method', 'type'];

export interface Person {
  id: number;
  name: string;
  colour: string;
  /** Optional research group. */
  group_id: number | null;
}

export interface ResearchGroup {
  id: number;
  name: string;
  /** People in the group. */
  members: number;
}

export async function listGroups(db: D1Database): Promise<ResearchGroup[]> {
  const { results } = await db
    .prepare('SELECT g.id, g.name, (SELECT count(*) FROM people pe WHERE pe.group_id = g.id) AS members FROM research_groups g ORDER BY g.name COLLATE NOCASE')
    .all<ResearchGroup>();
  return results;
}

export interface Feedback {
  id: number;
  body: string;
  name: string | null;
  created_at: number;
}

export async function listFeedback(db: D1Database): Promise<Feedback[]> {
  const { results } = await db.prepare('SELECT id, body, name, created_at FROM feedback ORDER BY created_at DESC, id DESC').all<Feedback>();
  return results;
}

export interface Tag {
  id: number;
  name: string;
  kind: TagKind;
  colour_light: string | null;
  colour_dark: string | null;
}

export interface PaperRow {
  id: number;
  doi: string | null;
  pmid: string | null;
  title: string;
  authors_json: string;
  journal: string | null;
  year: number | null;
  abstract: string | null;
  oa_url: string | null;
  oa_is_pdf: number;
  note: string | null;
  added_by: number | null;
  added_at: number;
  updated_at: number;
  added_by_name: string | null;
  added_by_group: string | null;
  added_by_group_id: number | null;
}

export interface Paper extends Omit<PaperRow, 'authors_json'> {
  authors: Author[];
  tags: Tag[];
}

export async function listPeople(db: D1Database): Promise<Person[]> {
  const { results } = await db.prepare('SELECT id, name, colour, group_id FROM people ORDER BY name COLLATE NOCASE').all<Person>();
  return results;
}

export async function listTags(db: D1Database): Promise<Tag[]> {
  const { results } = await db
    .prepare('SELECT id, name, kind, colour_light, colour_dark FROM tags ORDER BY kind, name COLLATE NOCASE')
    .all<Tag>();
  return results;
}

const PAPER_SELECT = `SELECT p.id, p.doi, p.pmid, p.title, p.authors_json, p.journal, p.year, p.abstract, p.oa_url, p.oa_is_pdf, p.note,
  p.added_by, p.added_at, p.updated_at, pe.name AS added_by_name, rg.name AS added_by_group, rg.id AS added_by_group_id
  FROM papers p LEFT JOIN people pe ON pe.id = p.added_by LEFT JOIN research_groups rg ON rg.id = pe.group_id`;

function parseAuthors(json: string): Author[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

async function withTags(db: D1Database, rows: PaperRow[]): Promise<Paper[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const { results } = await db
    .prepare(
      `SELECT pt.paper_id, t.id, t.name, t.kind, t.colour_light, t.colour_dark FROM paper_tags pt JOIN tags t ON t.id = pt.tag_id
       WHERE pt.paper_id IN (${ids.map(() => '?').join(',')}) ORDER BY CASE t.kind WHEN 'topic' THEN 0 WHEN 'method' THEN 1 ELSE 2 END, t.name COLLATE NOCASE`,
    )
    .bind(...ids)
    .all<Tag & { paper_id: number }>();
  return rows.map(({ authors_json, ...r }) => ({
    ...r,
    authors: parseAuthors(authors_json),
    tags: results.filter((t) => t.paper_id === r.id).map(({ paper_id: _, ...t }) => t),
  }));
}

export async function findPaperByIds(db: D1Database, doi: string | null, pmid: string | null): Promise<Paper | null> {
  if (!doi && !pmid) return null;
  const row = await db
    .prepare(`${PAPER_SELECT} WHERE (?1 IS NOT NULL AND p.doi = ?1) OR (?2 IS NOT NULL AND p.pmid = ?2) LIMIT 1`)
    .bind(doi, pmid)
    .first<PaperRow>();
  return row ? ((await withTags(db, [row]))[0] ?? null) : null;
}

export async function getPaper(db: D1Database, id: number): Promise<Paper | null> {
  const row = await db.prepare(`${PAPER_SELECT} WHERE p.id = ?`).bind(id).first<PaperRow>();
  return row ? ((await withTags(db, [row]))[0] ?? null) : null;
}

export interface FeedPaper extends Paper {
  readers: number[];
  /** People who marked the paper "Read later". */
  later: number[];
  comments: number;
}

/** Every paper, newest first, with the ids of the people who marked it as read, or as read later. */
export async function feedPapers(db: D1Database): Promise<FeedPaper[]> {
  const { results } = await db
    .prepare(`${PAPER_SELECT} ORDER BY p.added_at DESC, p.id DESC`)
    .all<PaperRow>();
  const papers = await withTags(db, results);
  const reads = await db.prepare('SELECT paper_id, person_id FROM reads').all<{ paper_id: number; person_id: number }>();
  const byPaper = new Map<number, number[]>();
  for (const r of reads.results) byPaper.set(r.paper_id, [...(byPaper.get(r.paper_id) ?? []), r.person_id]);
  const laters = await db.prepare('SELECT paper_id, person_id FROM read_later').all<{ paper_id: number; person_id: number }>();
  const laterBy = new Map<number, number[]>();
  for (const r of laters.results) laterBy.set(r.paper_id, [...(laterBy.get(r.paper_id) ?? []), r.person_id]);
  const counts = await db.prepare('SELECT paper_id, count(*) AS n FROM comments GROUP BY paper_id').all<{ paper_id: number; n: number }>();
  const commentCount = new Map(counts.results.map((r) => [r.paper_id, r.n]));
  return papers.map((p) => ({ ...p, readers: byPaper.get(p.id) ?? [], later: laterBy.get(p.id) ?? [], comments: commentCount.get(p.id) ?? 0 }));
}

/** Every paper with its tags, newest first (for exports and RSS). */
export async function allPapers(db: D1Database, limit?: number): Promise<Paper[]> {
  const sql = `${PAPER_SELECT} ORDER BY p.added_at DESC, p.id DESC${limit ? ' LIMIT ?' : ''}`;
  const stmt = limit ? db.prepare(sql).bind(limit) : db.prepare(sql);
  return withTags(db, (await stmt.all<PaperRow>()).results);
}

export interface Edit {
  id: number;
  field: string;
  old_value: string | null;
  new_value: string | null;
  created_at: number;
  person_name: string | null;
}

/** A paper's change history, newest first. */
export async function paperHistory(db: D1Database, paperId: number): Promise<Edit[]> {
  const { results } = await db
    .prepare(
      `SELECT e.id, e.field, e.old_value, e.new_value, e.created_at, pe.name AS person_name
       FROM edits e LEFT JOIN people pe ON pe.id = e.person_id WHERE e.paper_id = ? ORDER BY e.created_at DESC, e.id DESC`,
    )
    .bind(paperId)
    .all<Edit>();
  return results;
}

export interface Comment {
  id: number;
  body: string;
  created_at: number;
  person_name: string | null;
}

/** A paper's comments, oldest first (a conversation reads top to bottom). */
export async function paperComments(db: D1Database, paperId: number): Promise<Comment[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.body, c.created_at, pe.name AS person_name FROM comments c LEFT JOIN people pe ON pe.id = c.person_id
       WHERE c.paper_id = ? ORDER BY c.created_at, c.id`,
    )
    .bind(paperId)
    .all<Comment>();
  return results;
}
