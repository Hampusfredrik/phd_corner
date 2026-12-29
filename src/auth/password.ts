/**
 * Password hashing with PBKDF2-HMAC-SHA256 (Web Crypto). Argon2 is not built into the Workers runtime.
 *
 * Stored format:  pbkdf2_sha256$<iterations>$<salt, base64url>$<hash, base64url>
 *
 * The iteration count is part of the stored string, so it can be changed later by creating a new
 * hash with `npm run hash-password`; no code change is needed.
 */
import { bytesEqual, fromBase64Url, toBase64Url, utf8 } from '../lib/bytes.ts';

const PREFIX = 'pbkdf2_sha256';
const KEY_BITS = 256;

/**
 * Default iteration count. Cloudflare's runtime refuses PBKDF2 above a fixed iteration cap, and the
 * free plan allows 10 ms CPU per request. Both are checked in phase 1; see README "Password hashing".
 */
export const DEFAULT_ITERATIONS = 100_000;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, KEY_BITS);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, iterations = DEFAULT_ITERATIONS): Promise<string> {
  if (!password) throw new Error('Password must not be empty');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return `${PREFIX}$${iterations}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

export interface ParsedHash {
  iterations: number;
  salt: Uint8Array<ArrayBuffer>;
  hash: Uint8Array<ArrayBuffer>;
}

export function parseHash(stored: string): ParsedHash | null {
  const parts = stored.trim().split('$');
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const iterations = Number(parts[1]);
  const salt = fromBase64Url(parts[2]!);
  const hash = fromBase64Url(parts[3]!);
  if (!Number.isInteger(iterations) || iterations < 1 || !salt || !hash || salt.length < 8 || hash.length !== KEY_BITS / 8) {
    return null;
  }
  return { iterations, salt, hash };
}

/** Returns true if the password matches. A malformed stored hash never matches. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  if (!password || !stored) return false;
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const candidate = await derive(password, parsed.salt, parsed.iterations);
  return bytesEqual(candidate, parsed.hash);
}

/**
 * Why a stored hash cannot be used, for the server log. Never includes the hash or any password.
 * Returns null when the hash is readable.
 */
export function describeHashProblem(stored: string | undefined): string | null {
  if (stored === undefined) return 'not set';
  if (!stored.trim()) return 'empty';
  if (parseHash(stored)) return null;
  const s = stored.trim();
  const parts = s.split('$');
  const hints = [`${s.length} characters`, `${parts.length} parts separated by $ (expected 4)`];
  if (/^["'“‘]|["'”’]$/.test(s)) hints.push('has quote marks around it');
  if (parts[0] !== PREFIX) hints.push(`does not start with ${PREFIX}$`);
  return `unreadable: ${hints.join(', ')}`;
}
