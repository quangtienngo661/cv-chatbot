// What a review uses when the database goes away after the API has started. test/db/sources.spec.ts covers the
// reads on a real database.
import { captureLogs } from '../../test/helpers.js';
import { PrismaPromptSource } from './prisma-prompt-source.js';
import { PrismaSettingsSource } from './prisma-settings-source.js';
import type { PrismaService } from './prisma.service.js';

let logs: ReturnType<typeof captureLogs>;

beforeEach(() => {
  logs = captureLogs();
  vi.useFakeTimers({ now: 0 });
});
afterEach(() => {
  vi.useRealTimers();
  logs.restore();
});

/** A database that works until `stop` is called. */
function database<T>(answer: (query: { where?: { kind: string } }) => T) {
  let up = true;
  const read = async (query: { where?: { kind: string } }) => {
    if (!up) throw new Error('down');
    return answer(query);
  };
  return {
    db: { providerSetting: { findMany: read }, promptVersion: { findFirst: read } } as unknown as PrismaService,
    /** After the reads made at start-up have been answered, and before the cache runs out. */
    stop: async () => {
      await vi.advanceTimersByTimeAsync(0);
      up = false;
      await vi.advanceTimersByTimeAsync(10_000);
    },
  };
}

describe('with a database that goes away after start-up', () => {
  it('keeps a service off that the admin had turned off, though no request read it before', async () => {
    const stored = [{ provider: 'groq', enabled: false, priority: 1, model: 'openai/gpt-oss-120b' }];
    const { db, stop } = database(() => stored);
    const source = new PrismaSettingsSource(db);
    await stop();
    expect(await source.get()).toEqual(stored);
  });

  it('keeps the prompts that were active', async () => {
    const active = {
      review: { id: 'r2', body: 'second review prompt' },
      chat: { id: 'c3', body: 'third chat prompt' },
    };
    const { db, stop } = database((query) => active[query.where!.kind as keyof typeof active]);
    const source = new PrismaPromptSource(db);
    await stop();
    expect(await source.getActive('review')).toEqual(active.review);
    expect(await source.getActive('chat')).toEqual(active.chat);
  });
});
