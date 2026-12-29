/**
 * Signed session cookies (HMAC-SHA256 with SESSION_SECRET). No server-side session store.
 *
 * Cookie value:  v1.<kind>.<expires, unix seconds>.<version>.<signature>
 *
 * <version> is a short fingerprint of the secrets that grant access. For the group session it is
 * derived from GROUP_PASSWORD_HASH and the invite token in use (see invite.ts), for the admin session
 * from ADMIN_PASSWORD_HASH.
 * Changing the password or rotating the invite token therefore changes the version, and every
 * existing cookie stops working. Changing SESSION_SECRET also invalidates every cookie.
 */
import type { Env } from '../env.ts';
import { fromBase64Url, toBase64Url, utf8 } from '../lib/bytes.ts';
import { activeInviteToken } from './invite.ts';

export type SessionKind = 'group' | 'admin';

export const COOKIE_NAMES: Record<SessionKind, string> = { group: 'pc_session', admin: 'pc_admin' };
export const SESSION_TTL_SECONDS: Record<SessionKind, number> = {
  group: 90 * 24 * 60 * 60, // about 90 days
  admin: 12 * 60 * 60, // 12 hours
};

const KIND_CODES: Record<SessionKind, string> = { group: 'g', admin: 'a' };

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function sessionVersion(env: Env, kind: SessionKind): Promise<string> {
  const material = kind === 'group'
    ? `group|${env.GROUP_PASSWORD_HASH ?? ''}|${await activeInviteToken(env)}`
    : `admin|${env.ADMIN_PASSWORD_HASH ?? ''}`;
  const digest = await crypto.subtle.digest('SHA-256', utf8(material));
  return toBase64Url(new Uint8Array(digest)).slice(0, 16);
}

function requireSecret(env: Env): string {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET is missing or shorter than 32 characters');
  }
  return env.SESSION_SECRET;
}

export async function createSessionValue(env: Env, kind: SessionKind, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const expires = nowSeconds + SESSION_TTL_SECONDS[kind];
  const payload = `v1.${KIND_CODES[kind]}.${expires}.${await sessionVersion(env, kind)}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(requireSecret(env)), utf8(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

/** Returns true only for an untampered, unexpired cookie of the right kind and the current version. */
export async function verifySessionValue(
  env: Env,
  kind: SessionKind,
  value: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 5) return false;
  const [v, k, exp, ver, sig] = parts as [string, string, string, string, string];
  if (v !== 'v1' || k !== KIND_CODES[kind]) return false;
  const sigBytes = fromBase64Url(sig);
  if (!sigBytes) return false;
  // crypto.subtle.verify compares in constant time.
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(requireSecret(env)), sigBytes, utf8(`${v}.${k}.${exp}.${ver}`));
  if (!ok) return false;
  const expires = Number(exp);
  if (!Number.isInteger(expires) || expires <= nowSeconds) return false;
  return ver === (await sessionVersion(env, kind));
}

/** Cookie attributes. `Secure` is left out only for plain-http localhost during local development. */
export function cookieOptions(requestUrl: string, kind: SessionKind) {
  const url = new URL(requestUrl);
  const isLocalHttp = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  return {
    path: '/',
    httpOnly: true,
    secure: !isLocalHttp,
    sameSite: 'Lax' as const,
    maxAge: SESSION_TTL_SECONDS[kind],
  };
}
