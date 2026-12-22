import { DEFAULT_PROMPTS } from '../../src/prompts/prompt-source.js';
import { DEFAULT_SETTINGS } from '../../src/provider-settings/settings-source.js';
import { startDatabase, type TestDatabase } from './database.spec-helper.js';

let database: TestDatabase;

beforeAll(async () => {
  database = await startDatabase();
  database.prisma('migrate', 'deploy');
  database.prisma('db', 'seed');
});
afterAll(() => database?.stop());

const rows = <T>(sql: string) => database.db.$queryRawUnsafe<T[]>(sql);

describe('migrations', () => {
  it('leave one active prompt per kind enforced by the database', async () => {
    const [index] = await rows<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'prompt_versions_one_active'`,
    );
    expect(index!.indexdef).toContain('UNIQUE INDEX');
    expect(index!.indexdef).toContain('WHERE is_active');
    await expect(
      database.db.promptVersion.create({ data: { kind: 'review', version: 2, body: 'x', isActive: true } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('keep priorities unique, checked at the end of a transaction so that two can be swapped', async () => {
    const [constraint] = await rows<{ deferrable: boolean; deferred: boolean }>(
      `SELECT condeferrable AS deferrable, condeferred AS deferred FROM pg_constraint
       WHERE conname = 'provider_settings_priority_key' AND contype = 'u'`,
    );
    expect(constraint).toEqual({ deferrable: true, deferred: true });

    const swap = (provider: string, priority: number) =>
      database.db.providerSetting.update({ where: { provider }, data: { priority } });
    await database.db.$transaction([swap('groq', 2), swap('cloudflare', 1)]);
    await expect(swap('groq', 1)).rejects.toMatchObject({ code: 'P2002' });
    await database.db.$transaction([swap('groq', 1), swap('cloudflare', 2)]);
  });

  it('have no column that could hold a CV, a question or an answer', async () => {
    const columns = await rows<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_calls' ORDER BY ordinal_position`,
    );
    expect(columns.map((c) => c.column_name)).toEqual([
      'id',
      'request_id',
      'kind',
      'provider',
      'model',
      'prompt_version_id',
      'attempt',
      'outcome',
      'http_status',
      'latency_ms',
      'ttft_ms',
      'input_tokens',
      'cached_tokens',
      'output_tokens',
      'created_at',
    ]);
  });
});

describe('seed', () => {
  it('writes the code defaults, and a second run changes nothing', async () => {
    // An admin's change has to survive the seed that every deploy runs.
    await database.db.providerSetting.update({ where: { provider: 'gemini' }, data: { enabled: true } });
    database.prisma('db', 'seed');

    const settings = await database.db.providerSetting.findMany({
      orderBy: { priority: 'asc' },
      select: { provider: true, enabled: true, priority: true, model: true },
    });
    expect(settings).toEqual(DEFAULT_SETTINGS.map((s) => ({ ...s, enabled: s.enabled || s.provider === 'gemini' })));
    const prompts = await database.db.promptVersion.findMany({
      orderBy: { kind: 'asc' },
      select: { kind: true, version: true, isActive: true, body: true },
    });
    expect(prompts).toEqual([
      { kind: 'review', version: 1, isActive: true, body: DEFAULT_PROMPTS.review },
      { kind: 'chat', version: 1, isActive: true, body: DEFAULT_PROMPTS.chat },
    ]);
  });

  it('adds a missing provider without taking a priority that is in use', async () => {
    await database.db.providerSetting.delete({ where: { provider: 'groq' } });
    await database.db.providerSetting.update({ where: { provider: 'cloudflare' }, data: { priority: 1 } });
    database.prisma('db', 'seed');

    const [groq] = await rows<{ priority: number }>(`SELECT priority FROM provider_settings WHERE provider = 'groq'`);
    expect(groq!.priority).toBe(4);
  });
});
