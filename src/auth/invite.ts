import type { Env } from '../env.ts';
import { toBase64Url } from '../lib/bytes.ts';

/** The invite token in use: the one rotated on the admin page, otherwise the INVITE_TOKEN secret. */
export async function activeInviteToken(env: Env): Promise<string> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'invite_token'").first<{ value: string }>();
  return row?.value ?? env.INVITE_TOKEN ?? '';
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
