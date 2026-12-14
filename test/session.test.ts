import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createSessionValue, verifySessionValue } from '../src/auth/session.ts';

describe('session cookie', () => {
  it('accepts its own fresh cookie', async () => {
    const v = await createSessionValue(env, 'group');
    expect(await verifySessionValue(env, 'group', v)).toBe(true);
  });

  it('rejects a tampered cookie', async () => {
    const v = await createSessionValue(env, 'group');
    const parts = v.split('.');
    parts[2] = String(Number(parts[2]) + 1000); // extend the expiry
    expect(await verifySessionValue(env, 'group', parts.join('.'))).toBe(false);
    expect(await verifySessionValue(env, 'group', v.slice(0, -2) + 'xx')).toBe(false);
    expect(await verifySessionValue(env, 'group', 'garbage')).toBe(false);
    expect(await verifySessionValue(env, 'group', undefined)).toBe(false);
  });

  it('rejects an expired cookie', async () => {
    const longAgo = Math.floor(Date.now() / 1000) - 91 * 24 * 60 * 60;
    const v = await createSessionValue(env, 'group', longAgo);
    expect(await verifySessionValue(env, 'group', v)).toBe(false);
  });

  it('does not accept a group cookie as an admin cookie, or the reverse', async () => {
    const g = await createSessionValue(env, 'group');
    const a = await createSessionValue(env, 'admin');
    expect(await verifySessionValue(env, 'admin', g)).toBe(false);
    expect(await verifySessionValue(env, 'group', a)).toBe(false);
  });

  it('stops working when the password hash, invite token or session secret changes', async () => {
    const v = await createSessionValue(env, 'group');
    expect(await verifySessionValue({ ...env, GROUP_PASSWORD_HASH: env.GROUP_PASSWORD_HASH + 'x' }, 'group', v)).toBe(false);
    expect(await verifySessionValue({ ...env, INVITE_TOKEN: env.INVITE_TOKEN + 'x' }, 'group', v)).toBe(false);
    expect(await verifySessionValue({ ...env, SESSION_SECRET: env.SESSION_SECRET + 'x' }, 'group', v)).toBe(false);
    // The admin password does not affect group sessions.
    expect(await verifySessionValue({ ...env, ADMIN_PASSWORD_HASH: 'other' }, 'group', v)).toBe(true);

    const a = await createSessionValue(env, 'admin');
    expect(await verifySessionValue({ ...env, ADMIN_PASSWORD_HASH: env.ADMIN_PASSWORD_HASH + 'x' }, 'admin', a)).toBe(false);
  });

  it('refuses to sign with a missing or short session secret', async () => {
    await expect(createSessionValue({ ...env, SESSION_SECRET: 'short' }, 'group')).rejects.toThrow();
  });
});
