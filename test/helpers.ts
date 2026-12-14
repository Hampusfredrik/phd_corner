import { exports } from 'cloudflare:workers';

export const ORIGIN = 'https://phd.example';
export const GROUP_PASSWORD = 'test-group-password';
export const ADMIN_PASSWORD = 'test-admin-password';

let ipCounter = 0;
/** A fresh fake client IP per call, so rate-limit counts do not leak between tests. */
export function freshIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter % 250}-${Date.now()}-${ipCounter}`;
}

export function call(path: string, init: RequestInit & { ip?: string } = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('CF-Connecting-IP', init.ip ?? freshIp());
  return exports.default.fetch(new Request(ORIGIN + path, { ...init, headers, redirect: 'manual' }));
}

export function form(data: Record<string, string>): { body: string; headers: Record<string, string> } {
  return {
    body: new URLSearchParams(data).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN },
  };
}

/** Extracts "name=value" of a cookie from a response's Set-Cookie headers. */
export function cookieFrom(res: Response, name: string): string | undefined {
  for (const line of res.headers.getSetCookie()) {
    if (line.startsWith(`${name}=`)) return line.split(';')[0];
  }
  return undefined;
}

export async function loginCookie(): Promise<string> {
  const res = await call('/login', { method: 'POST', ...form({ password: GROUP_PASSWORD }) });
  const c = cookieFrom(res, 'pc_session');
  if (!c) throw new Error(`login failed with ${res.status}`);
  return c;
}
