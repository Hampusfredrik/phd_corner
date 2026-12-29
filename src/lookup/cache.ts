const DAY = 24 * 60 * 60 * 1000;
/** Found records are stable; "not found" can change (PubMed indexes papers weeks after they appear). */
export const FOUND_TTL = 30 * DAY;
export const NOT_FOUND_TTL = 1 * DAY;

export type Cached<T> = { hit: true; value: T | null } | { hit: false };

export async function readCache<T>(db: D1Database, key: string, now = Date.now()): Promise<Cached<T>> {
  const row = await db.prepare('SELECT value, fetched_at FROM lookup_cache WHERE key = ?').bind(key).first<{ value: string; fetched_at: number }>();
  if (!row) return { hit: false };
  const value = JSON.parse(row.value) as T | null;
  const ttl = value === null ? NOT_FOUND_TTL : FOUND_TTL;
  if (now - row.fetched_at > ttl) return { hit: false };
  return { hit: true, value };
}

export async function writeCache(db: D1Database, key: string, value: unknown, now = Date.now()): Promise<void> {
  await db
    .prepare('INSERT INTO lookup_cache (key, value, fetched_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at')
    .bind(key, JSON.stringify(value ?? null), now)
    .run();
}

/** Reads from the cache, or calls `load`. `load` returns undefined on failure, which is not cached. */
export async function cached<T>(db: D1Database, key: string, load: () => Promise<T | null | undefined>): Promise<{ value: T | null; failed: boolean }> {
  const c = await readCache<T>(db, key);
  if (c.hit) return { value: c.value, failed: false };
  const value = await load();
  if (value === undefined) return { value: null, failed: true };
  await writeCache(db, key, value);
  return { value, failed: false };
}
