import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { signSession } from '../src/admin/session-cookie.js';
import { SECRET, type startApp } from './helpers.js';

export const ADMIN_ENV = {
  ADMIN_EMAIL: 'admin@example.com',
  // Sign-in is not under test where this is used, so the hash matches no password.
  ADMIN_PASSWORD_HASH: '$argon2id$unused',
  SESSION_SECRET: 'session-secret-0123456789',
};

/** Requests as the web app's proxy sends them for a signed-in admin. */
export function admin(app: Awaited<ReturnType<typeof startApp>>, o: { session?: boolean; origin?: string } = {}) {
  const session = signSession({ sub: ADMIN_ENV.ADMIN_EMAIL, exp: Date.now() + 60_000 }, ADMIN_ENV.SESSION_SECRET);
  const send = (method: 'get' | 'put' | 'post', path: string) => {
    const call = request(app.getHttpServer())
      [method](path)
      .set('x-origin-secret', SECRET)
      .set('x-client-ip', randomUUID())
      .set('origin', o.origin ?? 'http://localhost:3000');
    return o.session === false ? call : call.set('cookie', `admin_session=${session}`);
  };
  return {
    get: (path: string) => send('get', path),
    put: (path: string) => send('put', path),
    post: (path: string) => send('post', path),
  };
}
