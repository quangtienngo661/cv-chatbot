import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import request from 'supertest';
import { Passwords } from '../src/admin/passwords.js';
import { signSession } from '../src/admin/session-cookie.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

const EMAIL = 'admin@example.com';
const PASSWORD = 'correct horse battery staple';
const SESSION_SECRET = 'session-secret-0123456789';
const ORIGIN = 'http://localhost:3000';

type App = Awaited<ReturnType<typeof startApp>>;

const post = (app: App, path: string, o: { origin?: string | null; ip?: string; cookie?: string } = {}) => {
  const call = request(app.getHttpServer())
    .post(path)
    .set('x-origin-secret', SECRET)
    .set('x-client-ip', o.ip ?? randomUUID());
  if (o.origin !== null) call.set('origin', o.origin ?? ORIGIN);
  if (o.cookie) call.set('cookie', o.cookie);
  return call;
};

const credentials = { email: EMAIL, password: PASSWORD };

describe('admin sign-in', () => {
  let app: App;
  let logs: ReturnType<typeof captureLogs>;

  beforeAll(async () => {
    logs = captureLogs();
    // Cheap settings keep the test fast; the parameters are part of the hash.
    const hash = await argon2.hash(PASSWORD, { memoryCost: 1024, timeCost: 2, parallelism: 1 });
    app = await startApp({ env: { ADMIN_EMAIL: EMAIL, ADMIN_PASSWORD_HASH: hash, SESSION_SECRET } });
  });

  afterAll(async () => {
    logs.restore();
    await app.close();
  });

  it('sets a cookie that only HTTPS requests from this site carry, for two hours', async () => {
    const res = await post(app, '/admin/login').send(credentials);
    expect(res.status).toBe(204);
    const [cookie] = res.headers['set-cookie'] as unknown as string[];
    expect(cookie).toMatch(/^admin_session=[\w-]+\.[\w-]+; Max-Age=7200; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
  });

  it('accepts the email in any case', async () => {
    const res = await post(app, '/admin/login').send({ ...credentials, email: 'Admin@Example.com' });
    expect(res.status).toBe(204);
  });

  it('gives the same answer for a wrong email and a wrong password, after checking a hash either way', async () => {
    const verify = vi.spyOn(app.get(Passwords), 'matches');
    const unknown = await post(app, '/admin/login').send({ ...credentials, email: 'who@example.com' });
    const wrong = await post(app, '/admin/login').send({ ...credentials, password: 'no' });
    expect(unknown.body).toEqual(wrong.body);
    expect([unknown.status, wrong.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual({
      error: { code: 'BAD_CREDENTIALS', message: 'Wrong email or password.', retryable: false },
    });
    expect(wrong.headers['set-cookie']).toBeUndefined();
    expect(verify).toHaveBeenCalledTimes(2);
    verify.mockRestore();
  });

  it.each([
    ['a password over the limit', { ...credentials, password: 'x'.repeat(201) }],
    ['no password', { email: EMAIL }],
    ['an extra field', { ...credentials, role: 'admin' }],
  ])('gives that same answer to %s', async (_, body) => {
    const res = await post(app, '/admin/login').send(body);
    expect([res.status, (res.body as { error: { code: string } }).error.code]).toEqual([401, 'BAD_CREDENTIALS']);
  });

  it('never logs the password', () => {
    expect(logs.text()).not.toContain(PASSWORD);
  });

  it.each([
    ['another site', 'https://evil.example'],
    ['no origin', null],
  ])('refuses a post from %s', async (_, origin) => {
    for (const path of ['/admin/login', '/admin/logout']) {
      const res = await post(app, path, { origin }).send(credentials);
      expect([res.status, (res.body as { error: { code: string } }).error.code]).toEqual([403, 'FORBIDDEN']);
    }
  });

  it('allows five attempts in fifteen minutes from one address', async () => {
    const ip = randomUUID();
    for (let i = 0; i < 5; i++) {
      expect((await post(app, '/admin/login', { ip }).send({ ...credentials, password: 'no' })).status).toBe(401);
    }
    expect((await post(app, '/admin/login', { ip }).send(credentials)).status).toBe(429);
  });

  it('signs out by clearing the cookie, for a signed-in visitor only', async () => {
    const signedIn = await post(app, '/admin/login').send(credentials);
    const cookie = (signedIn.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    const out = await post(app, '/admin/logout', { cookie: `theme=dark; ${cookie}` });
    expect(out.status).toBe(204);
    expect((out.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^admin_session=; Max-Age=0; Path=\/;/);

    const expired = `admin_session=${signSession({ sub: EMAIL, exp: Date.now() - 1 }, SESSION_SECRET)}`;
    for (const bad of [undefined, expired, `${cookie}x`]) {
      expect((await post(app, '/admin/logout', { cookie: bad })).status).toBe(401);
    }
  });
});

describe('admin routes without the admin variables', () => {
  it('answer 401, even with a cookie signed with some secret', async () => {
    const app = await startApp();
    const login = await post(app, '/admin/login').send(credentials);
    const forged = `admin_session=${signSession({ sub: EMAIL, exp: Date.now() + 60_000 }, SESSION_SECRET)}`;
    const logout = await post(app, '/admin/logout', { cookie: forged });
    await app.close();
    expect([login.status, logout.status]).toEqual([401, 401]);
  });
});
