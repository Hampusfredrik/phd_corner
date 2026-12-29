import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from './env.ts';
import { t } from './strings.ts';
import { describeHashProblem, verifyPassword } from './auth/password.ts';
import { COOKIE_NAMES, cookieOptions, createSessionValue, verifySessionValue, type SessionKind } from './auth/session.ts';
import { clientIp, isLimited, recordFailure, type AttemptKind } from './auth/ratelimit.ts';
import { stringsEqual } from './lib/bytes.ts';
import { activeInviteToken } from './auth/invite.ts';
import { LoginPage, MessagePage } from './pages/login.tsx';
import { adminRoutes } from './admin/routes.tsx';
import { shareRoutes } from './share/routes.tsx';
import { apiRoutes } from './share/api.ts';
import { extrasRoutes } from './extras/routes.tsx';

export const ROBOTS_TXT = 'User-agent: *\nDisallow: /\n';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

/** Paths that work without a session. Everything else needs a valid group session cookie. */
export function isPublicPath(method: string, path: string): boolean {
  if (path === '/login') return method === 'GET' || method === 'HEAD' || method === 'POST';
  if (path === '/robots.txt') return method === 'GET' || method === 'HEAD';
  // The theme script is also used on the login page. It holds no data.
  if (path === '/theme.js') return method === 'GET' || method === 'HEAD';
  if (/^\/join\/[^/]+$/.test(path)) return method === 'GET' || method === 'HEAD';
  // RSS readers cannot log in: the secret feed token in the address is checked by the route.
  if (/^\/rss\/[^/]+$/.test(path)) return method === 'GET' || method === 'HEAD';
  return false;
}

/** Only same-site relative paths may be used as a redirect target after login. */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  return next;
}

/** True if a state-changing request comes from this site's own pages. */
export function isSameSiteRequest(req: Request): boolean {
  const site = req.headers.get('Sec-Fetch-Site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = req.headers.get('Origin');
  return !origin || origin === new URL(req.url).origin;
}

function wantsHtml(c: Context): boolean {
  const method = c.req.method;
  return (method === 'GET' || method === 'HEAD') && !c.req.path.startsWith('/api/');
}

async function hasSession(c: Context<AppEnv>, kind: SessionKind): Promise<boolean> {
  return verifySessionValue(c.env, kind, getCookie(c, COOKIE_NAMES[kind]));
}

async function startSession(c: Context<AppEnv>, kind: SessionKind): Promise<void> {
  setCookie(c, COOKIE_NAMES[kind], await createSessionValue(c.env, kind), cookieOptions(c.req.url, kind));
}

export function createApp() {
  const app = new Hono<AppEnv>();

  // 1. Headers on every response: no indexing, no framing, strict content policy.
  app.use('*', async (c, next) => {
    await next();
    const res = new Response(c.res.body, c.res);
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    // same-origin: other sites (publishers, PubMed) never see our address. Not no-referrer,
    // because then browsers send `Origin: null` on our own form posts.
    res.headers.set('Referrer-Policy', 'same-origin');
    res.headers.set('Content-Security-Policy', CSP);
    if (!res.headers.has('Cache-Control')) res.headers.set('Cache-Control', 'private, no-store');
    c.res = res;
  });

  // 2. Block cross-site form posts and API calls (on top of SameSite=Lax cookies).
  //    Modern browsers send Sec-Fetch-Site; older ones only Origin.
  app.use('*', async (c, next) => {
    const m = c.req.method;
    if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS' && !isSameSiteRequest(c.req.raw)) {
      return c.text(t.errors.forbidden, 403);
    }
    await next();
  });

  // 3. Group session required for everything except the public paths.
  app.use('*', async (c, next) => {
    if (isPublicPath(c.req.method, c.req.path) || (await hasSession(c, 'group'))) return next();
    if (wantsHtml(c)) {
      const next_ = c.req.path === '/' ? '' : `?next=${encodeURIComponent(c.req.path + new URL(c.req.url).search)}`;
      return c.redirect(`/login${next_}`, 302);
    }
    return c.json({ error: t.errors.unauthorized }, 401);
  });

  // 4. Admin session required for /admin and /admin/*, except the admin login itself.
  app.use('/admin/*', async (c, next) => {
    if (c.req.path === '/admin/login' || (await hasSession(c, 'admin'))) return next();
    if (wantsHtml(c)) return c.redirect('/admin/login', 302);
    return c.json({ error: t.errors.unauthorized }, 401);
  });
  app.use('/admin', async (c, next) => {
    if (await hasSession(c, 'admin')) return next();
    return wantsHtml(c) ? c.redirect('/admin/login', 302) : c.json({ error: t.errors.unauthorized }, 401);
  });

  app.get('/robots.txt', (c) => c.text(ROBOTS_TXT, 200, { 'Cache-Control': 'public, max-age=86400' }));

  // --- Group login -------------------------------------------------------------------------
  app.get('/login', async (c) => {
    if (await hasSession(c, 'group')) return c.redirect(safeNext(c.req.query('next')), 302);
    return c.html(<LoginPage kind="group" action="/login" next={c.req.query('next')} />);
  });

  app.post('/login', async (c) => passwordLogin(c, 'group'));

  // --- Invite link -------------------------------------------------------------------------
  app.get('/join/:token', async (c) => {
    const ip = clientIp(c.req.raw);
    if (await isLimited(c.env.DB, ip, 'invite')) {
      return c.html(<MessagePage title={t.login.title} message={t.login.tooManyAttempts} linkHref="/login" linkText={t.login.submit} />, 429);
    }
    const expected = await activeInviteToken(c.env);
    const ok = expected.length >= 32 && (await stringsEqual(c.req.param('token'), expected));
    if (!ok) {
      await recordFailure(c.env.DB, ip, 'invite');
      return c.html(<MessagePage title={t.login.title} message={t.login.inviteInvalid} linkHref="/login" linkText={t.login.submit} />, 403);
    }
    await startSession(c, 'group');
    return c.redirect('/', 303);
  });

  app.post('/logout', (c) => {
    deleteCookie(c, COOKIE_NAMES.group, { path: '/' });
    deleteCookie(c, COOKIE_NAMES.admin, { path: '/' });
    return c.redirect('/login', 303);
  });

  // --- Admin login -------------------------------------------------------------------------
  app.get('/admin/login', async (c) => {
    if (await hasSession(c, 'admin')) return c.redirect('/admin', 302);
    return c.html(<LoginPage kind="admin" action="/admin/login" />);
  });
  app.post('/admin/login', async (c) => passwordLogin(c, 'admin'));

  // --- Pages ---------------------------------------------------------------------------------
  shareRoutes(app);
  apiRoutes(app);
  extrasRoutes(app);
  adminRoutes(app);

  // Static files (CSS, JS, icons). Reached only after the session check above.
  app.get('*', (c) => c.env.ASSETS.fetch(c.req.raw));

  app.notFound((c) => (wantsHtml(c) ? c.text(t.errors.notFound, 404) : c.json({ error: t.errors.notFound }, 404)));
  app.onError((err, c) => {
    console.error(err);
    return c.text('Something went wrong on the server.', 500);
  });

  return app;
}

async function passwordLogin(c: Context<AppEnv>, kind: 'group' | 'admin') {
  const attemptKind: AttemptKind = kind;
  const action = kind === 'group' ? '/login' : '/admin/login';
  const ip = clientIp(c.req.raw);
  const body = await c.req.parseBody();
  const next = typeof body.next === 'string' ? body.next : undefined;

  if (await isLimited(c.env.DB, ip, attemptKind)) {
    return c.html(<LoginPage kind={kind} action={action} next={next} error={t.login.tooManyAttempts} />, 429);
  }
  const password = typeof body.password === 'string' ? body.password : '';
  const stored = kind === 'group' ? c.env.GROUP_PASSWORD_HASH : c.env.ADMIN_PASSWORD_HASH;
  const secretName = kind === 'group' ? 'GROUP_PASSWORD_HASH' : 'ADMIN_PASSWORD_HASH';
  const problem = describeHashProblem(stored);
  if (problem) console.error(`Login refused: ${secretName} is ${problem}. Fix it under Settings > Variables and Secrets.`);

  if (!(await verifyPassword(password, stored))) {
    if (!problem) {
      const spaces = password !== password.trim() ? ' The typed password starts or ends with a space.' : '';
      console.warn(`Login refused: the password does not match ${secretName}.${spaces}`);
    }
    await recordFailure(c.env.DB, ip, attemptKind);
    const error = kind === 'group' ? t.login.wrongPassword : t.admin.wrongPassword;
    return c.html(<LoginPage kind={kind} action={action} next={next} error={error} />, 401);
  }
  await startSession(c, kind);
  return c.redirect(kind === 'group' ? safeNext(next) : '/admin', 303);
}
