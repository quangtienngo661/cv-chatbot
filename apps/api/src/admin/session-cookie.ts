// A session is its own record: who and until when, signed. Nothing is stored; changing the secret ends every session.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'admin_session';
export const SESSION_SECONDS = 2 * 60 * 60;

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest('base64url');

/** `exp` is in milliseconds since 1970. */
export function signSession(p: { sub: string; exp: number }, secret: string): string {
  const payload = Buffer.from(JSON.stringify(p)).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySession(cookie: string, secret: string, now: number): { sub: string } | null {
  const [payload, signature, ...extra] = cookie.split('.');
  if (!payload || !signature || extra.length > 0) return null;
  const sent = Buffer.from(signature);
  const expected = Buffer.from(sign(payload, secret));
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) return null;
  // Signed by this server, so it is what signSession wrote.
  const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub: string; exp: number };
  return now < exp ? { sub } : null;
}
