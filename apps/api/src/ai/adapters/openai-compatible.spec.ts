import { ProviderIdSchema, ReviewSchema, type ProviderId } from '@cvf/shared';
import { captureLogs } from '../../../test/helpers.js';
import { REVIEW_PROVIDER_SCHEMA } from '../provider-schema.js';
import { ProviderError, type CompletionRequest, type StreamChunk } from '../types.js';
import { createAdapter } from './create.js';

const request: CompletionRequest = {
  model: 'the-model',
  messages: [
    { role: 'system', content: 'rules' },
    { role: 'user', content: 'SECRET CV LINE' },
  ],
  maxCompletionTokens: 1500,
  reasoningEffort: 'low',
  json: false,
};

const signal = () => new AbortController().signal;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const completion = (content: string, finish = 'stop') =>
  json(200, {
    choices: [{ message: { role: 'assistant', content }, finish_reason: finish }],
    usage: { prompt_tokens: 10, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 3 } },
  });

const sse = (...events: unknown[]) =>
  new Response(events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join(''), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });

const delta = (d: object, finish: string | null = null) => ({ choices: [{ delta: d, finish_reason: finish }] });
const usageChunk = { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } };

/** An adapter whose HTTP calls are answered by the test; `calls` records what was sent. */
function adapter(respond: () => Response | Promise<Response>, id: ProviderId = 'groq') {
  const calls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  const fetchStub: typeof fetch = async (url, init) => {
    calls.push({
      url: typeof url === 'string' ? url : url instanceof URL ? url.href : url.url,
      body: JSON.parse(init?.body as string) as Record<string, unknown>,
      headers: new Headers(init?.headers),
    });
    return respond();
  };
  const credentials = { apiKey: 'test-key', accountId: 'acc123' };
  return { adapter: createAdapter(id, credentials, fetchStub), calls };
}

const failure = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    if (error instanceof ProviderError) return error;
    throw error;
  }
  throw new Error('expected a ProviderError');
};

const collect = async (chunks: AsyncIterable<StreamChunk>) => {
  const all: StreamChunk[] = [];
  for await (const chunk of chunks) all.push(chunk);
  return all;
};

describe('request', () => {
  it.each([
    ['groq', 'https://api.groq.com/openai/v1/chat/completions', 'max_completion_tokens'],
    ['cloudflare', 'https://api.cloudflare.com/client/v4/accounts/acc123/ai/v1/chat/completions', 'max_tokens'],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'max_completion_tokens'],
  ] as const)('calls %s at its address with its output cap', async (id, url, capName) => {
    const { adapter: a, calls } = adapter(() => completion('ok'), id);
    await a.complete(request, signal());
    expect(calls[0]!.url).toBe(url);
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer test-key');
    expect(calls[0]!.body).toEqual({
      model: 'the-model',
      messages: request.messages,
      temperature: 0.2,
      [capName]: 1500,
      reasoning_effort: 'low',
    });
  });

  it('leaves reasoning_effort out when the provider has none', async () => {
    const { adapter: a, calls } = adapter(() => completion('ok'));
    await a.complete({ ...request, reasoningEffort: null }, signal());
    expect(calls[0]!.body).not.toHaveProperty('reasoning_effort');
  });

  it('asks Groq for the review schema and Cloudflare for nothing special', async () => {
    const groq = adapter(() => completion('{}'));
    await groq.adapter.complete({ ...request, json: true }, signal());
    expect(groq.calls[0]!.body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'review', strict: true, schema: REVIEW_PROVIDER_SCHEMA },
    });
    const cloudflare = adapter(() => completion('{}'), 'cloudflare');
    await cloudflare.adapter.complete({ ...request, json: true }, signal());
    expect(cloudflare.calls[0]!.body).not.toHaveProperty('response_format');
  });

  it('asks for usage when streaming', async () => {
    const { adapter: a, calls } = adapter(() => sse(delta({ content: 'x' }, 'stop'), '[DONE]'));
    await collect(a.stream(request, signal()));
    expect(calls[0]!.body).toMatchObject({ stream: true, stream_options: { include_usage: true } });
  });
});

describe('answer', () => {
  it('returns the text, the usage and whether it was cut', async () => {
    expect(await adapter(() => completion('hello')).adapter.complete(request, signal())).toEqual({
      text: 'hello',
      usage: { inputTokens: 10, cachedTokens: 3, outputTokens: 5 },
      truncated: false,
    });
    expect((await adapter(() => completion('hel', 'length')).adapter.complete(request, signal())).truncated).toBe(true);
  });

  it('turns a stream into chunks, without the reasoning text', async () => {
    const { adapter: a } = adapter(() =>
      sse(
        delta({ role: 'assistant' }),
        delta({ reasoning: 'thinking about SECRET' }),
        delta({ reasoning_content: 'more' }),
        delta({ content: 'Hel' }),
        delta({ content: 'lo' }),
        delta({}, 'length'),
        usageChunk,
        '[DONE]',
      ),
    );
    expect(await collect(a.stream(request, signal()))).toEqual([
      { type: 'reasoning' },
      { type: 'reasoning' },
      { type: 'content', text: 'Hel' },
      { type: 'content', text: 'lo' },
      { type: 'usage', usage: { inputTokens: 10, cachedTokens: null, outputTokens: 5 } },
      { type: 'end', truncated: true },
    ]);
  });

  it.each([
    ['an error event', () => sse(delta({ content: 'a' }), { error: { message: 'boom SECRET' } })],
    ['no finish reason', () => sse(delta({ content: 'a' }), '[DONE]')],
  ])('reports a stream with %s as a server error', async (_, respond) => {
    const error = await failure(collect(adapter(respond).adapter.stream(request, signal())));
    expect(error.kind).toBe('server_error');
    expect(error.message).not.toContain('SECRET');
  });
});

describe('errors', () => {
  const errorOf = (
    status: number,
    body: unknown = { error: { message: 'x' } },
    id: ProviderId = 'groq',
    headers = {},
  ) => failure(adapter(() => json(status, body, headers), id).adapter.complete(request, signal()));

  it.each([
    [429, 'rate_limited'],
    [498, 'rate_limited'],
    [401, 'auth_error'],
    [403, 'auth_error'],
    [408, 'timeout'],
    [500, 'server_error'],
    [503, 'server_error'],
    [404, 'unavailable'],
    [410, 'unavailable'],
    [413, 'unavailable'],
    [422, 'unavailable'],
    [400, 'bad_request'],
  ])('maps status %i to %s', async (status, kind) => {
    const logs = captureLogs();
    const error = await errorOf(status);
    logs.restore();
    expect([error.kind, error.httpStatus]).toEqual([kind, status]);
  });

  it('warns when a model is gone or a request is refused', async () => {
    const logs = captureLogs();
    await errorOf(404);
    logs.restore();
    expect(logs.text()).toContain('"event":"provider_unavailable","provider":"groq","status":404');
  });

  it('reads retry-after in seconds', async () => {
    expect((await errorOf(429, {}, 'groq', { 'retry-after': '7' })).retryAfterMs).toBe(7000);
    expect((await errorOf(429, {}, 'groq', { 'retry-after': '2.5' })).retryAfterMs).toBe(2500);
    expect((await errorOf(429, {}, 'groq', { 'retry-after': 'Thu, 24 Dec 2026' })).retryAfterMs).toBeUndefined();
    expect((await errorOf(429)).retryAfterMs).toBeUndefined();
  });

  it.each([
    ['its own error shape', { success: false, errors: [{ code: 3036, message: 'limit reached' }] }],
    ['the message', { error: { message: 'you have used up your daily free allocation of neurons' } }],
    ['the code', { error: { code: 3036, message: 'limit' } }],
  ])('recognises the Cloudflare daily quota by %s', async (_, body) => {
    expect((await errorOf(429, body, 'cloudflare')).kind).toBe('quota_exhausted');
  });

  it('treats another Cloudflare 429 as a rate limit', async () => {
    const body = { success: false, errors: [{ code: 3040, message: 'capacity exceeded' }] };
    expect((await errorOf(429, body, 'cloudflare')).kind).toBe('rate_limited');
  });

  // Cloudflare answers a model it does not know with a 400, so the next service has to be tried.
  it('treats Cloudflare code 5007, an unknown model, as a service that cannot serve', async () => {
    const body = { success: false, errors: [{ code: 5007, message: 'No such model' }] };
    const error = await errorOf(400, body, 'cloudflare');
    expect([error.kind, error.httpStatus]).toEqual(['unavailable', 400]);
  });

  it('treats a 400 about the JSON schema as an invalid answer', async () => {
    const body = { error: { code: 'json_validate_failed', message: 'Failed to generate JSON' } };
    expect((await errorOf(400, body)).kind).toBe('invalid_output');
    expect((await errorOf(400, { error: { message: 'invalid response schema' } })).kind).toBe('invalid_output');
  });

  it('treats a lost connection as a server error', async () => {
    const { adapter: a } = adapter(() => Promise.reject(new TypeError('fetch failed')));
    const error = await failure(a.complete(request, signal()));
    expect([error.kind, error.httpStatus]).toEqual(['server_error', undefined]);
  });

  it('never retries by itself', async () => {
    const { adapter: a, calls } = adapter(() => json(503, {}));
    await failure(a.complete(request, signal()));
    expect(calls).toHaveLength(1);
  });

  it('keeps nothing of the provider message, which can quote the CV', async () => {
    const logs = captureLogs();
    const error = await errorOf(400, { error: { message: 'bad input: SECRET CV LINE' } });
    await errorOf(404, { error: { message: 'SECRET CV LINE' } });
    logs.restore();
    expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toContain('SECRET');
    expect(logs.text()).not.toContain('SECRET');
  });

  it('reports the caller leaving as aborted, before and during a stream', async () => {
    const before = new AbortController();
    before.abort();
    const never = adapter(() => completion('ok'));
    expect((await failure(never.adapter.complete(request, before.signal))).kind).toBe('aborted');

    const during = new AbortController();
    const { adapter: a } = adapter(() => sse(delta({ content: 'a' }), delta({ content: 'b' }, 'stop'), '[DONE]'));
    const error = await failure(
      (async () => {
        for await (const chunk of a.stream(request, during.signal)) if (chunk.type === 'content') during.abort();
      })(),
    );
    expect(error.kind).toBe('aborted');
  });
});

describe('REVIEW_PROVIDER_SCHEMA', () => {
  it('has no length or count keywords, which strict mode does not list', () => {
    expect(JSON.stringify(REVIEW_PROVIDER_SCHEMA)).not.toMatch(/minItems|maxItems|minLength|maxLength/);
  });

  it('asks for the same keys as ReviewSchema, all required, and what each bullet leaves open before its rewrite', () => {
    const shape = ReviewSchema.shape;
    const properties = REVIEW_PROVIDER_SCHEMA.properties;
    expect(Object.keys(properties)).toEqual(Object.keys(shape));
    expect(REVIEW_PROVIDER_SCHEMA.required).toEqual(Object.keys(shape));
    for (const key of ['strengths', 'fixes', 'rewrites'] as const) {
      const item = properties[key].items;
      const own = Object.keys(shape[key].element.shape);
      expect(Object.keys(item.properties)).toEqual(
        key === 'rewrites' ? ['original', 'unknown', 'improved', 'why'] : own,
      );
      expect(Object.keys(item.properties)).toEqual(expect.arrayContaining(own));
      expect([item.required, item.additionalProperties]).toEqual([Object.keys(item.properties), false]);
    }
  });

  it('covers every provider id', () => {
    expect(ProviderIdSchema.options.map((id) => createAdapter(id, { apiKey: 'k', accountId: 'a' }).id)).toEqual([
      'groq',
      'cloudflare',
      'gemini',
    ]);
  });
});

describe('the SDK keeps quiet', () => {
  it('writes nothing to the console, even when OPENAI_LOG asks for debug output', async () => {
    vi.stubEnv('OPENAI_LOG', 'debug');
    const written: unknown[][] = [];
    const spies = (['debug', 'info', 'log', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void written.push(args)),
    );
    try {
      const { adapter: a } = adapter(() => completion('ok'));
      await a.complete(request, signal());
      expect(written).toEqual([]);
    } finally {
      spies.forEach((spy) => spy.mockRestore());
      vi.unstubAllEnvs();
    }
  });
});
