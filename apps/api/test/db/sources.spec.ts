import request from 'supertest';
import { PrismaPromptSource } from '../../src/db/prisma-prompt-source.js';
import { PrismaSettingsSource } from '../../src/db/prisma-settings-source.js';
import { PrismaTelemetrySink } from '../../src/db/prisma-telemetry-sink.js';
import { MemoryTelemetrySink } from '../../src/telemetry/telemetry-sink.js';
import { startApp } from '../helpers.js';
import { startDatabase, type TestDatabase } from './database.spec-helper.js';

let database: TestDatabase;

beforeAll(async () => {
  database = await startDatabase();
  database.prisma('migrate', 'deploy');
  database.prisma('db', 'seed');
});
afterAll(() => database?.stop());

it('stores a call with every column', async () => {
  const promptVersionId = (await new PrismaPromptSource(database.db).getActive('review')).id;
  const fallback = new MemoryTelemetrySink();
  new PrismaTelemetrySink(database.db, fallback).record({
    requestId: 'r1',
    kind: 'review',
    provider: 'cloudflare',
    model: '@cf/openai/gpt-oss-120b',
    promptVersionId,
    attempt: 1,
    outcome: 'server_error',
    httpStatus: 503,
    latencyMs: 812,
    ttftMs: null,
    usage: { inputTokens: 100, cachedTokens: 64, outputTokens: null },
  });
  const rows = await vi.waitFor(async () => {
    const found = await database.db.aiCall.findMany({ where: { requestId: 'r1' } });
    expect(found).toHaveLength(1);
    return found;
  });
  const { id, createdAt, ...stored } = rows[0]!;
  expect(id).toBeGreaterThan(0n);
  expect(stored).toEqual({
    requestId: 'r1',
    kind: 'review',
    provider: 'cloudflare',
    model: '@cf/openai/gpt-oss-120b',
    promptVersionId,
    attempt: 1,
    outcome: 'server_error',
    httpStatus: 503,
    latencyMs: 812,
    ttftMs: null,
    inputTokens: 100,
    cachedTokens: 64,
    outputTokens: null,
  });
  expect(createdAt).toBeInstanceOf(Date);
  expect(fallback.rows).toEqual([]);
});

it('reads the settings in priority order', async () => {
  await database.db.$transaction([
    database.db.providerSetting.update({ where: { provider: 'groq' }, data: { priority: 2 } }),
    database.db.providerSetting.update({ where: { provider: 'cloudflare' }, data: { priority: 1 } }),
  ]);
  const settings = await new PrismaSettingsSource(database.db).get();
  expect(settings.map((s) => s.provider)).toEqual(['cloudflare', 'groq', 'gemini']);
});

it('serves the API from the database, and reports it as up', async () => {
  await database.db.providerSetting.update({ where: { provider: 'groq' }, data: { enabled: false } });
  const app = await startApp({ env: { DATABASE_URL: database.url } });
  try {
    const server = app.getHttpServer();
    expect((await request(server).get('/health')).body).toEqual({ status: 'ok', db: 'ok' });
    const config = await request(server).get('/config/public').set('x-origin-secret', 'test-secret-0123456789');
    expect(config.body.providers).toEqual(['cloudflare']);
  } finally {
    await app.close();
  }
});
