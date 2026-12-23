import { ReviewSchema, type ProviderId } from '@cvf/shared';
import { loadEnv } from '../../config/env.js';
import { ProviderError, type CompletionRequest, type StreamChunk } from '../types.js';
import { createAdapters } from './create.js';
import { STUB_ANSWER, StubAdapter } from './stub.js';

const CANARY = `ref-${'a1'.repeat(12)}`;
const request = (user = 'hello', json = true): CompletionRequest => ({
  model: 'm',
  messages: [
    { role: 'system', content: `Internal reference: ${CANARY}.` },
    { role: 'user', content: user },
  ],
  maxCompletionTokens: 1500,
  reasoningEffort: null,
  json,
});

const stub = (id: ProviderId = 'groq') => new StubAdapter(id, { chunkDelayMs: 0 });
const signal = () => new AbortController().signal;

const drain = async (s: AsyncIterable<StreamChunk>) => {
  let text = '';
  let chunks = 0;
  try {
    for await (const c of s) {
      if (c.type !== 'content') continue;
      text += c.text;
      chunks++;
    }
  } catch (error) {
    return { text, chunks, error: (error as ProviderError).kind };
  }
  return { text, chunks, error: null };
};

describe('StubAdapter', () => {
  it('returns a valid review and the sample answer, word by word', async () => {
    const review = await stub().complete(request(), signal());
    expect(ReviewSchema.parse(JSON.parse(review.text)).rewrites).toHaveLength(2);
    expect(review.truncated).toBe(false);
    const chat = await drain(stub().stream(request('q', false), signal()));
    expect(chat.text).toBe(STUB_ANSWER);
    expect(chat.chunks).toBeGreaterThan(30);
  });

  it('follows a directive for its own provider only', async () => {
    const user = 'CV text [[stub:groq=503]]';
    await expect(stub('groq').complete(request(user), signal())).rejects.toMatchObject({
      kind: 'server_error',
      httpStatus: 503,
    });
    await expect(stub('cloudflare').complete(request(user), signal())).resolves.toBeDefined();
  });

  it('can be rate limited, wrap the JSON in a fence, or answer with bad JSON', async () => {
    await expect(stub().complete(request('[[stub:groq=429]]'), signal())).rejects.toMatchObject({
      kind: 'rate_limited',
    });
    expect((await stub().complete(request('[[stub:groq=badjson]]'), signal())).text).not.toContain('{');
    expect((await stub().complete(request('[[stub:groq=fence]]'), signal())).text).toMatch(/^```json\n\{[^]*\}\n```$/);
  });

  it('can leak the canary from the system message', async () => {
    const review = await stub().complete(request('[[stub:groq=canary]]'), signal());
    expect(review.text).toContain(CANARY);
    expect((await drain(stub().stream(request('[[stub:groq=canary]]', false), signal()))).text).toContain(CANARY);
  });

  it('can cut a stream after 20 chunks', async () => {
    const cut = await drain(stub().stream(request('[[stub:groq=cut]]', false), signal()));
    expect([cut.chunks, cut.error]).toEqual([20, 'server_error']);
    expect(cut.text.length).toBeGreaterThan(CANARY.length);
  });

  it('can hang until the caller gives up', async () => {
    const controller = new AbortController();
    const hanging = stub().complete(request('[[stub:groq=hang]]'), controller.signal);
    controller.abort();
    await expect(hanging).rejects.toMatchObject({ kind: 'aborted' });
    await expect(stub().complete(request(), controller.signal)).rejects.toMatchObject({ kind: 'aborted' });
  });
});

describe('createAdapters', () => {
  const base = { PROXY_SHARED_SECRET: 'test-secret-0123456789', WEB_ORIGIN: 'http://localhost:3000' };
  const ids = (extra: Record<string, string>) => [...createAdapters(loadEnv({ ...base, ...extra })).keys()];

  it('creates an adapter only for a provider with complete credentials', () => {
    expect(ids({})).toEqual([]);
    expect(ids({ GROQ_API_KEY: 'k' })).toEqual(['groq']);
    expect(ids({ CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't', GEMINI_API_KEY: 'k' })).toEqual([
      'cloudflare',
      'gemini',
    ]);
  });

  it('uses the stub for all three with AI_STUB=1', () => {
    const adapters = createAdapters(loadEnv({ ...base, AI_STUB: '1', GROQ_API_KEY: 'k' }));
    expect([...adapters.values()].map((a) => [a.id, a instanceof StubAdapter])).toEqual([
      ['groq', true],
      ['cloudflare', true],
      ['gemini', true],
    ]);
  });
});
