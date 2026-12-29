import type { Env } from '../env.ts';
import { toBase64Url } from '../lib/bytes.ts';

/** The invite token in use: the one rotated on the admin page, otherwise the INVITE_TOKEN secret. */
export async function activeInviteToken(env: Env): Promise<string> {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'invite_token'").first<{ value: string }>();
    return row?.value ?? env.INVITE_TOKEN ?? '';
  } catch (err) {
    // Every page checks the session, and the session depends on this. If the settings table is
    // missing (migration 0005 not applied yet), keep the site working with the secret.
    if (/no such table: settings/.test(String(err))) {
      console.error('The settings table is missing: run the database migrations (migrations/0005_settings.sql).');
      return env.INVITE_TOKEN ?? '';
    }
    throw err;
  }
}

/** Makes a new random invite token (32 random bytes, 43 characters) and stores it. */
export async function rotateInviteToken(env: Env): Promise<string> {
  const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES ('invite_token', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  )
    .bind(token, Date.now())
    .run();
  return token;
}
