import type { AiCallRecord } from '../telemetry/telemetry-sink.js';
import { MemoryTelemetrySink } from '../telemetry/telemetry-sink.js';
import { DEFAULT_PROMPTS } from '../prompts/prompt-source.js';
import { DEFAULT_SETTINGS } from '../provider-settings/settings-source.js';
import type { PrismaService } from './prisma.service.js';
import { PrismaPromptSource } from './prisma-prompt-source.js';
import { PrismaSettingsSource } from './prisma-settings-source.js';
import { PrismaTelemetrySink } from './prisma-telemetry-sink.js';

const db = (parts: object) => parts as unknown as PrismaService;
const row = (provider: string, priority: number, model: string) => ({ provider, enabled: true, priority, model });

describe('PrismaSettingsSource', () => {
  const read = (findMany: () => Promise<unknown>) =>
    new PrismaSettingsSource(db({ providerSetting: { findMany } })).get();

  it.each([
    ['the database fails', () => Promise.reject(new Error('down'))],
    ['the table is empty', () => Promise.resolve([])],
  ])('uses the settings in the code when %s', async (_, findMany) => {
    expect(await read(findMany)).toEqual(DEFAULT_SETTINGS);
  });

  it('returns the rows, without a provider the code does not know', async () => {
    const rows = [
      row('cloudflare', 1, '@cf/openai/gpt-oss-20b'),
      row('mystery', 2, 'x'),
      row('groq', 3, 'openai/gpt-oss-20b'),
    ];
    expect(await read(async () => rows)).toEqual([rows[0], rows[2]]);
  });

  it('replaces a model that is not allowed by the default of that provider', async () => {
    expect(await read(async () => [row('groq', 1, 'some/other-model')])).toEqual([
      row('groq', 1, 'openai/gpt-oss-120b'),
    ]);
  });
});

describe('PrismaPromptSource', () => {
  const source = (findFirst: (args: unknown) => Promise<unknown>) =>
    new PrismaPromptSource(db({ promptVersion: { findFirst } }));

  it('returns the active version of the asked kind, reading each kind once', async () => {
    const findFirst = vi.fn(async (args: any) => ({ id: `id-${args.where.kind}`, body: `body-${args.where.kind}` }));
    const prompts = source(findFirst);
    expect(await prompts.getActive('review')).toEqual({ id: 'id-review', body: 'body-review' });
    expect(await prompts.getActive('chat')).toEqual({ id: 'id-chat', body: 'body-chat' });
    await prompts.getActive('review');
    expect(findFirst.mock.calls.map(([args]) => (args as any).where)).toEqual([
      { kind: 'review', isActive: true },
      { kind: 'chat', isActive: true },
    ]);
  });

  it.each([
    ['there is no active version', () => Promise.resolve(null)],
    ['the database fails', () => Promise.reject(new Error('down'))],
  ])('uses the prompt in the code when %s', async (_, findFirst) => {
    expect(await source(findFirst).getActive('chat')).toEqual({ id: null, body: DEFAULT_PROMPTS.chat });
  });
});

describe('PrismaTelemetrySink', () => {
  const record: AiCallRecord = {
    requestId: 'r1',
    kind: 'chat',
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    promptVersionId: null,
    attempt: 2,
    outcome: 'ok',
    httpStatus: 200,
    latencyMs: 1234.6,
    ttftMs: 87.2,
    usage: { inputTokens: 10, cachedTokens: null, outputTokens: 30 },
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('stores one row per attempt, field by field', async () => {
    const create = vi.fn<(args: unknown) => Promise<object>>(async () => ({}));
    const fallback = new MemoryTelemetrySink();
    new PrismaTelemetrySink(db({ aiCall: { create } }), fallback).record({ ...record, cvText: 'no' } as AiCallRecord);
    await settle();
    expect(create.mock.calls[0]![0]).toEqual({
      data: {
        requestId: 'r1',
        kind: 'chat',
        provider: 'groq',
        model: 'openai/gpt-oss-120b',
        promptVersionId: null,
        attempt: 2,
        outcome: 'ok',
        httpStatus: 200,
        latencyMs: 1235,
        ttftMs: 87,
        inputTokens: 10,
        cachedTokens: null,
        outputTokens: 30,
      },
    });
    expect(fallback.rows).toEqual([]);
  });

  it.each([
    ['rejects', async () => Promise.reject(new Error('down'))],
    [
      'throws at once',
      () => {
        throw new Error('down');
      },
    ],
  ])('keeps the record in the log when the database %s', async (_, create) => {
    const fallback = new MemoryTelemetrySink();
    expect(() => new PrismaTelemetrySink(db({ aiCall: { create } }), fallback).record(record)).not.toThrow();
    await settle();
    expect(fallback.rows).toEqual([record]);
  });
});
