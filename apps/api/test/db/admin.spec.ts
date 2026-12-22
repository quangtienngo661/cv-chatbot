import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DEFAULT_SETTINGS } from '../../src/provider-settings/settings-source.js';
import type { CallOutcome } from '../../src/generated/prisma/client.js';
import { ADMIN_ENV, admin } from '../admin.helpers.js';
import { SAMPLE_CV } from '../fixtures/pdf.js';
import { captureLogs, SECRET, startApp } from '../helpers.js';
import { startDatabase, type TestDatabase } from './database.spec-helper.js';

let database: TestDatabase;
let app: Awaited<ReturnType<typeof startApp>>;
let logs: ReturnType<typeof captureLogs>;

const HOUR = 60 * 60 * 1000;
const call = (o: {
  requestId: string;
  provider: string;
  outcome: CallOutcome;
  latencyMs: number;
  ago?: number;
  tokens?: number;
}) => ({
  requestId: o.requestId,
  kind: 'review' as const,
  provider: o.provider,
  model: 'm',
  attempt: 1,
  outcome: o.outcome,
  latencyMs: o.latencyMs,
  inputTokens: o.tokens ?? null,
  cachedTokens: o.tokens ? o.tokens / 2 : null,
  outputTokens: o.tokens ? o.tokens * 2 : null,
  createdAt: new Date(Date.now() - (o.ago ?? 0)),
});

beforeAll(async () => {
  logs = captureLogs();
  database = await startDatabase();
  database.prisma('migrate', 'deploy');
  database.prisma('db', 'seed');
  app = await startApp({ env: { ...ADMIN_ENV, DATABASE_URL: database.url, GROQ_DAILY_REQUESTS: '7' } });
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
  logs.restore();
});

const publicProviders = async () => {
  const res = await request(app.getHttpServer()).get('/config/public').set('x-origin-secret', SECRET);
  return (res.body as { providers: string[] }).providers;
};

it('returns the settings in priority order with the models to choose from', async () => {
  const res = await admin(app).get('/admin/providers');
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({
    providers: DEFAULT_SETTINGS,
    models: { gemini: ['gemini-3.8-flash'], groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'] },
  });
});

it('swaps two priorities, and the change is in use at once', async () => {
  expect(await publicProviders()).toEqual(['groq', 'cloudflare']);
  const providers = DEFAULT_SETTINGS.map((s) => ({
    ...s,
    priority: { groq: 2, cloudflare: 1, gemini: 3 }[s.provider],
  }));
  const res = await admin(app).put('/admin/providers').send({ providers });
  expect(res.status).toBe(200);
  expect((res.body as { providers: { provider: string }[] }).providers.map((s) => s.provider)).toEqual([
    'cloudflare',
    'groq',
    'gemini',
  ]);
  // Inside the 10 s the settings are cached for: saving cleared the cache.
  expect(await publicProviders()).toEqual(['cloudflare', 'groq']);
});

it('summarises the last 24 hours', async () => {
  await database.db.aiCall.createMany({
    data: [
      call({ requestId: 'a', provider: 'groq', outcome: 'ok', latencyMs: 100, tokens: 10 }),
      call({ requestId: 'b', provider: 'groq', outcome: 'ok', latencyMs: 200, tokens: 20 }),
      call({ requestId: 'c', provider: 'groq', outcome: 'ok', latencyMs: 300 }),
      call({ requestId: 'd', provider: 'groq', outcome: 'ok', latencyMs: 400 }),
      // A retry on the same service is not a fallback ...
      call({ requestId: 'retried', provider: 'groq', outcome: 'server_error', latencyMs: 9000 }),
      call({ requestId: 'retried', provider: 'groq', outcome: 'timeout', latencyMs: 9000 }),
      // ... a second service is.
      call({ requestId: 'fell-back', provider: 'groq', outcome: 'server_error', latencyMs: 9000 }),
      call({ requestId: 'fell-back', provider: 'cloudflare', outcome: 'ok', latencyMs: 700, tokens: 8 }),
      call({ requestId: 'old', provider: 'groq', outcome: 'ok', latencyMs: 9000, ago: 25 * HOUR }),
    ],
  });
  const res = await admin(app).get('/admin/stats');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    fallbackRequests: 1,
    providers: [
      {
        provider: 'groq',
        calls: 7,
        outcomes: { ok: 4, server_error: 2, timeout: 1 },
        p50Ms: 250,
        p95Ms: 385,
        inputTokens: 30,
        cachedTokens: 15,
        outputTokens: 60,
        remainingToday: 7,
      },
      {
        provider: 'cloudflare',
        calls: 1,
        outcomes: { ok: 1 },
        p50Ms: 700,
        p95Ms: 700,
        inputTokens: 8,
        cachedTokens: 4,
        outputTokens: 16,
        remainingToday: 59,
      },
      {
        provider: 'gemini',
        calls: 0,
        outcomes: {},
        p50Ms: null,
        p95Ms: null,
        inputTokens: 0,
        cachedTokens: 0,
        outputTokens: 0,
        remainingToday: 20,
      },
    ],
  });
});

it('lists the newest calls first, as many as asked for', async () => {
  const res = await admin(app).get('/admin/calls?limit=3');
  expect(res.status).toBe(200);
  const { calls } = res.body as { calls: { requestId: string; provider: string; createdAt: string }[] };
  expect(calls).toHaveLength(3);
  const times = calls.map((c) => c.createdAt);
  expect(times).toEqual(times.toSorted().reverse());
  expect(Object.keys(calls[0]!).sort()).toEqual(
    [
      'attempt',
      'cachedTokens',
      'createdAt',
      'httpStatus',
      'inputTokens',
      'kind',
      'latencyMs',
      'model',
      'outcome',
      'outputTokens',
      'provider',
      'requestId',
      'ttftMs',
    ].sort(),
  );
});

it('offers Gemini once it is enabled, and never to someone who consented before that', async () => {
  const providers = DEFAULT_SETTINGS.map((s) => ({ ...s, enabled: true }));
  expect((await admin(app).put('/admin/providers').send({ providers })).status).toBe(200);
  expect(await publicProviders()).toEqual(['groq', 'cloudflare', 'gemini']);

  const review = (consentedProviders: string[]) =>
    request(app.getHttpServer())
      .post('/review')
      .set('x-origin-secret', SECRET)
      .set('x-client-ip', randomUUID())
      .set('idempotency-key', randomUUID())
      // Both services that the older notice named are down.
      .send({ cvText: `${SAMPLE_CV}\n[[stub:groq=503]] [[stub:cloudflare=503]]`, consentedProviders });
  const sentToGemini = () => database.db.aiCall.count({ where: { provider: 'gemini' } });
  // Call records are written after the answer is sent, so a count has to wait for them.
  const recorded = () => database.db.aiCall.count();
  const before = await recorded();

  const refused = await review(['groq', 'cloudflare']);
  expect((refused.body as { error: { code: string } }).error.code).toBe('ALL_PROVIDERS_FAILED');
  // Each of the two services that are down is tried twice.
  await expect.poll(recorded).toBe(before + 4);
  expect(await sentToGemini()).toBe(0);
  expect((await review(['groq', 'cloudflare', 'gemini'])).status).toBe(200);
  await expect.poll(sentToGemini).toBe(1);
});

it('takes saves that arrive together, whatever order they list the services in', async () => {
  const providers = DEFAULT_SETTINGS.map((s) => ({ ...s, enabled: true }));
  const save = (list: typeof providers) => admin(app).put('/admin/providers').send({ providers: list });
  const statuses: number[] = [];
  for (let round = 0; round < 20; round++) {
    const answers = await Promise.all([save(providers), save(providers.toReversed())]);
    statuses.push(...answers.map((a) => a.status));
  }
  expect(statuses.filter((status) => status !== 200)).toEqual([]);
});

it('shows the model in use when the stored one is no longer offered, so that the row can be saved', async () => {
  await database.db.providerSetting.update({ where: { provider: 'gemini' }, data: { model: 'gemini-old-flash' } });
  const res = await admin(app).get('/admin/providers');
  const { providers } = res.body as { providers: { provider: string; model: string }[] };
  expect(providers.find((s) => s.provider === 'gemini')?.model).toBe('gemini-3.8-flash');
  expect((await admin(app).put('/admin/providers').send({ providers })).status).toBe(200);
});
