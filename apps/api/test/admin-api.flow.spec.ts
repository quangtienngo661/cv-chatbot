// What the admin API refuses before it needs a database. test/db/admin.spec.ts covers it on a real one.
import { DEFAULT_SETTINGS } from '../src/provider-settings/settings-source.js';
import { captureLogs, startApp } from './helpers.js';
import { ADMIN_ENV, admin } from './admin.helpers.js';

const all = (change: (s: (typeof DEFAULT_SETTINGS)[number]) => object = () => ({})) => ({
  providers: DEFAULT_SETTINGS.map((s) => ({ ...s, ...change(s) })),
});

describe('admin API without a database', () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  let logs: ReturnType<typeof captureLogs>;

  beforeAll(async () => {
    logs = captureLogs();
    app = await startApp({ env: ADMIN_ENV });
  });

  afterAll(async () => {
    logs.restore();
    await app.close();
  });

  it.each([
    ['get', '/admin/providers'],
    ['put', '/admin/providers'],
    ['get', '/admin/stats'],
    ['get', '/admin/calls'],
  ] as const)('keeps %s %s from a visitor without a session', async (method, path) => {
    const res = await admin(app, { session: false })[method](path);
    expect(res.status).toBe(401);
  });

  it('refuses a change sent from another site', async () => {
    const res = await admin(app, { origin: 'https://evil.example' }).put('/admin/providers').send(all());
    expect(res.status).toBe(403);
  });

  it.each([
    ['only two services', { providers: all().providers.slice(1) }],
    ['one service twice', all((s) => (s.provider === 'gemini' ? { provider: 'groq' } : {}))],
    ['two equal priorities', all(() => ({ priority: 1 }))],
    ['every service off', all(() => ({ enabled: false }))],
    ['a model that is not on the list', all((s) => (s.provider === 'groq' ? { model: 'gpt-4' } : {}))],
    ["another service's model", all((s) => (s.provider === 'groq' ? { model: 'gemini-3.8-flash' } : {}))],
    ['an extra field', all(() => ({ apiKey: 'x' }))],
  ])('rejects settings with %s', async (_, body) => {
    const res = await admin(app).put('/admin/providers').send(body);
    expect([res.status, (res.body as { error: { code: string } }).error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it.each(['0', '201', 'ten', '1.5'])('rejects limit=%s', async (limit) => {
    expect((await admin(app).get(`/admin/calls?limit=${limit}`)).status).toBe(400);
  });

  it.each([
    ['get', '/admin/providers'],
    ['get', '/admin/stats'],
    ['get', '/admin/calls'],
    ['put', '/admin/providers'],
  ] as const)('says that %s %s needs the database', async (method, path) => {
    const call = admin(app)[method](path);
    const res = await (method === 'put' ? call.send(all()) : call);
    expect([res.status, (res.body as { error: { code: string } }).error.code]).toEqual([503, 'DATABASE_UNAVAILABLE']);
  });
});
