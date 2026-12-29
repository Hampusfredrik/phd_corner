import { describe, expect, it } from 'vitest';
import { hashPassword, parseHash, verifyPassword } from '../src/auth/password.ts';

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const h = await hashPassword('correct horse battery', 1000);
    expect(h).toMatch(/^pbkdf2_sha256\$1000\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(await verifyPassword('correct horse battery', h)).toBe(true);
    expect(await verifyPassword('correct horse batterY', h)).toBe(false);
    expect(await verifyPassword('', h)).toBe(false);
  });

  it('uses a new random salt every time', async () => {
    const a = await hashPassword('same password', 1000);
    const b = await hashPassword('same password', 1000);
    expect(a).not.toBe(b);
  });

  it('never matches a missing or malformed stored hash', async () => {
    expect(await verifyPassword('x', undefined)).toBe(false);
    expect(await verifyPassword('x', '')).toBe(false);
    expect(await verifyPassword('x', 'plain-text-password')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2_sha256$abc$AAAA$BBBB')).toBe(false);
    expect(parseHash('md5$1$a$b')).toBeNull();
  });

  it('rejects an empty password when hashing', async () => {
    await expect(hashPassword('')).rejects.toThrow();
  });
});

import { describeHashProblem } from '../src/auth/password.ts';

describe('describeHashProblem', () => {
  const good = 'pbkdf2_sha256$1000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  it('says why a stored hash cannot be used, without showing it', () => {
    expect(describeHashProblem(undefined)).toBe('not set');
    expect(describeHashProblem('  ')).toBe('empty');
    expect(describeHashProblem(good)).toBeNull();
    expect(describeHashProblem(`"${good}"`)).toContain('quote marks');
    expect(describeHashProblem('pbkdf2_sha256Z-8Ndkh5')).toContain('1 parts');
    expect(describeHashProblem('hunter2')).not.toContain('hunter2');
  });
});
