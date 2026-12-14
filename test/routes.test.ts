import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, isPublicPath, safeNext } from '../src/app.tsx';
import { MAX_FAILURES } from '../src/auth/ratelimit.ts';
import { ADMIN_PASSWORD, GROUP_PASSWORD, ORIGIN, call, cookieFrom, form, freshIp, loginCookie } from './helpers.ts';

/** Every concrete route the app registers (middleware excluded), with path parameters filled in. */
function registeredRoutes(): { method: string; path: string }[] {
  const seen = new Set<string>();
  const out: { method: string; path: string }[] = [];
  for (const r of createApp().routes) {
    if (r.method === 'ALL') continue; // middleware
    const path = r.path === '/*' || r.path === '*' ? '/favicon.svg' : r.path.replace(/:[^/]+/g, 'x');
    const key = `${r.method} ${path}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ method: r.method, path });
    }
  }
  return out;
}

describe('every route needs a session', () => {
  const routes = registeredRoutes();

  it('finds the routes to check', () => {
    expect(routes.length).toBeGreaterThan(5);
  });

  for (const { method, path } of routes) {
    if (isPublicPath(method, path)) continue;
    it(`${method} ${path} → 401 or redirect to login`, async () => {
      const res = await call(path, { method, headers: { Origin: ORIGIN } });
      if (res.status === 302) {
        expect(res.headers.get('Location')).toMatch(/^\/login/);
      } else {
        expect(res.status).toBe(401);
      }
    });
  }

  it('also protects unknown paths and static files', async () => {
    for (const p of ['/favicon.svg', '/nope', '/api/papers', '/static/app.js']) {
      const res = await call(p);
      expect([302, 401]).toContain(res.status);
    }
  });

  it('rejects a forged cookie', async () => {
    const res = await call('/', { headers: { Cookie: 'pc_session=v1.g.9999999999.abc.def' } });
    expect(res.status).toBe(302);
  });
});

describe('group login', () => {
  it('shows the login page', async () => {
    const res = await call('/login');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('name="robots" content="noindex');
    expect(html).toMatch(/<label for="password">/);
  });

  it('logs in with the right password and sets a safe cookie', async () => {
    const res = await call('/login', { method: 'POST', ...form({ password: GROUP_PASSWORD, next: '/admin' }) });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/admin');
    const line = res.headers.getSetCookie().find((l) => l.startsWith('pc_session='))!;
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/Secure/i);
    expect(line).toMatch(/SameSite=Lax/i);
    expect(line).toMatch(/Max-Age=7776000/);

    const home = await call('/', { headers: { Cookie: cookieFrom(res, 'pc_session')! } });
    expect(home.status).toBe(200);
  });

  it('refuses a wrong password with 401 and no cookie', async () => {
    const res = await call('/login', { method: 'POST', ...form({ password: 'wrong' }) });
    expect(res.status).toBe(401);
    expect(cookieFrom(res, 'pc_session')).toBeUndefined();
  });

  it(`blocks an IP after ${MAX_FAILURES} failed attempts, even with the right password`, async () => {
    const ip = freshIp();
    for (let i = 0; i < MAX_FAILURES; i++) {
      const r = await call('/login', { method: 'POST', ip, ...form({ password: `wrong-${i}` }) });
      expect(r.status).toBe(401);
    }
    const blocked = await call('/login', { method: 'POST', ip, ...form({ password: GROUP_PASSWORD }) });
    expect(blocked.status).toBe(429);
    // Another IP is not affected.
    const other = await call('/login', { method: 'POST', ...form({ password: GROUP_PASSWORD }) });
    expect(other.status).toBe(303);
  });

  it('refuses a login form posted from another site', async () => {
    const res = await call('/login', {
      method: 'POST',
      body: new URLSearchParams({ password: GROUP_PASSWORD }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
  });

  it('accepts a real browser form post (Sec-Fetch-Site same-origin, Origin null)', async () => {
    const res = await call('/login', {
      method: 'POST',
      body: new URLSearchParams({ password: GROUP_PASSWORD }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'null', 'Sec-Fetch-Site': 'same-origin' },
    });
    expect(res.status).toBe(303);
  });

  it('refuses a cross-site post even when Origin is missing', async () => {
    const res = await call('/login', {
      method: 'POST',
      body: new URLSearchParams({ password: GROUP_PASSWORD }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(res.status).toBe(403);
  });

  it('only redirects to paths on this site after login', () => {
    expect(safeNext('/papers?tag=1')).toBe('/papers?tag=1');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext(undefined)).toBe('/');
  });

  it('logs out', async () => {
    const cookie = await loginCookie();
    const res = await call('/logout', { method: 'POST', headers: { Cookie: cookie, Origin: ORIGIN } });
    expect(res.status).toBe(303);
    expect(res.headers.getSetCookie().join()).toMatch(/pc_session=;/);
  });
});

describe('invite link', () => {
  it('logs in with the right token', async () => {
    const res = await call(`/join/${env.INVITE_TOKEN}`);
    expect(res.status).toBe(303);
    expect(cookieFrom(res, 'pc_session')).toBeDefined();
  });

  it('refuses a wrong token', async () => {
    const res = await call('/join/not-the-token');
    expect(res.status).toBe(403);
    expect(cookieFrom(res, 'pc_session')).toBeUndefined();
  });

  it('rate-limits wrong tokens per IP', async () => {
    const ip = freshIp();
    for (let i = 0; i < MAX_FAILURES; i++) await call(`/join/guess-${i}`, { ip });
    expect((await call(`/join/${env.INVITE_TOKEN}`, { ip })).status).toBe(429);
  });
});

describe('admin', () => {
  it('needs the group session first, then the admin password', async () => {
    expect((await call('/admin/login')).status).toBe(302);

    const group = await loginCookie();
    const adminPage = await call('/admin', { headers: { Cookie: group } });
    expect(adminPage.status).toBe(302);
    expect(adminPage.headers.get('Location')).toBe('/admin/login');

    const wrong = await call('/admin/login', { method: 'POST', ...form({ password: GROUP_PASSWORD }), headers: { ...form({}).headers, Cookie: group } });
    expect(wrong.status).toBe(401);

    const ok = await call('/admin/login', { method: 'POST', body: form({ password: ADMIN_PASSWORD }).body, headers: { ...form({}).headers, Cookie: group } });
    expect(ok.status).toBe(303);
    const admin = cookieFrom(ok, 'pc_admin')!;
    expect((await call('/admin', { headers: { Cookie: `${group}; ${admin}` } })).status).toBe(200);
    // An admin cookie alone (without the group session) is not enough.
    expect((await call('/admin', { headers: { Cookie: admin } })).status).toBe(302);
  });
});

describe('no indexing', () => {
  it('serves robots.txt that disallows everything, without a session', async () => {
    const res = await call('/robots.txt');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('User-agent: *\nDisallow: /\n');
  });

  it('sends X-Robots-Tag and security headers on every response', async () => {
    for (const res of [await call('/login'), await call('/'), await call('/robots.txt'), await call('/join/x')]) {
      expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    }
  });
});
