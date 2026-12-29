/**
 * Login rate limit: at most MAX_FAILURES failed attempts per IP address per WINDOW, counted per
 * kind ('group' password, 'admin' password, 'invite' link). Stored in D1, so it works across
 * Cloudflare locations. Only failures count, so many people behind one university network are
 * not locked out by normal use.
 */
export const MAX_FAILURES = 10;
export const WINDOW_MS = 15 * 60 * 1000;
const KEEP_MS = 24 * 60 * 60 * 1000;

export type AttemptKind = 'group' | 'admin' | 'invite' | 'feed';

export function clientIp(req: Request): string {
  return req.headers.get('CF-Connecting-IP') ?? 'unknown';
}

export async function isLimited(db: D1Database, ip: string, kind: AttemptKind, now = Date.now()): Promise<boolean> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?1 AND kind = ?2 AND created_at > ?3')
    .bind(ip, kind, now - WINDOW_MS)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= MAX_FAILURES;
}

export async function recordFailure(db: D1Database, ip: string, kind: AttemptKind, now = Date.now()): Promise<void> {
  await db.batch([
    db.prepare('INSERT INTO login_attempts (ip, kind, created_at) VALUES (?1, ?2, ?3)').bind(ip, kind, now),
    db.prepare('DELETE FROM login_attempts WHERE created_at < ?1').bind(now - KEEP_MS),
  ]);
}
