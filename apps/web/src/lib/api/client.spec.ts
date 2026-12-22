import { ERROR_META, type ChatEvent, type ChatRequest } from '@cvf/shared';
import { ApiClientError, getPublicConfig, requestReview, streamChat, uploadCv } from './client';

const encoder = new TextEncoder();
const request = { question: 'q' } as ChatRequest;
const json = (status: number, body: unknown) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

/** A response whose body the test writes; aborting the request errors it, as fetch does. */
function openStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  const fetchStub = vi.fn((_url: string, init?: RequestInit) => {
    init?.signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
    return Promise.resolve(new Response(body, { status: 200 }));
  });
  vi.stubGlobal('fetch', fetchStub);
  return {
    send: (text: string) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
    fail: () => controller.error(new TypeError('network')),
    signal: () => fetchStub.mock.calls[0]![1]!.signal!,
  };
}

function read(signal = new AbortController().signal) {
  const events: ChatEvent[] = [];
  const finished = (async () => {
    for await (const event of streamChat(request, { signal })) events.push(event);
  })();
  return { events, finished };
}

const delta = 'event: delta\ndata: {"text":"a"}\n\n';
const done =
  'event: done\ndata: {"usage":{"inputTokens":null,"cachedTokens":null,"outputTokens":null},"truncated":false}\n\n';
const interrupted = {
  event: 'error',
  code: 'STREAM_INTERRUPTED',
  message: ERROR_META.STREAM_INTERRUPTED.message,
  retryable: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('streamChat', () => {
  it('yields the events up to done', async () => {
    const server = openStream();
    const chat = read();
    server.send(delta);
    server.send(done);
    await chat.finished;
    expect(chat.events.map((e) => e.event)).toEqual(['delta', 'done']);
    expect(server.signal().aborted).toBe(true);
  });

  it.each([
    ['ends', (s: ReturnType<typeof openStream>) => s.end()],
    ['breaks', (s: ReturnType<typeof openStream>) => s.fail()],
  ])('reports a stream that %s without done or error as interrupted', async (_, finish) => {
    const server = openStream();
    const chat = read();
    server.send(delta);
    await vi.waitFor(() => expect(chat.events).toHaveLength(1));
    finish(server);
    await chat.finished;
    expect(chat.events.at(-1)).toEqual(interrupted);
  });

  it('keeps a stream alive as long as pings arrive', async () => {
    vi.useFakeTimers();
    const server = openStream();
    const chat = read();
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(10_000);
      server.send(': ping\n\n');
    }
    server.send(done);
    await vi.advanceTimersByTimeAsync(0);
    await chat.finished;
    expect(chat.events.map((e) => e.event)).toEqual(['done']);
  });

  it('gives up after 30 seconds of silence', async () => {
    vi.useFakeTimers();
    const server = openStream();
    const chat = read();
    server.send(delta);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(chat.events).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await chat.finished;
    expect(chat.events.at(-1)).toEqual(interrupted);
    expect(server.signal().aborted).toBe(true);
  });

  it('throws when the caller aborts, and yields nothing more', async () => {
    const server = openStream();
    const caller = new AbortController();
    const chat = read(caller.signal);
    server.send(delta);
    await vi.waitFor(() => expect(chat.events).toHaveLength(1));
    caller.abort();
    await expect(chat.finished).rejects.toMatchObject({ name: 'AbortError' });
    expect(chat.events).toHaveLength(1);
  });

  it.each([
    [
      'an API error',
      json(429, { error: { code: 'TOO_MANY_REQUESTS', message: 'm', retryable: true } }),
      'TOO_MANY_REQUESTS',
    ],
    ['the error page of a proxy that could not reach the API', json(502, '<html>'), 'STREAM_INTERRUPTED'],
  ])('turns %s into one error event', async (_, response, code) => {
    vi.stubGlobal('fetch', () => Promise.resolve(response));
    const chat = read();
    await chat.finished;
    expect(chat.events).toMatchObject([{ event: 'error', code }]);
  });
});

describe('requestReview and getPublicConfig', () => {
  it('sends the body with the idempotency key', async () => {
    const fetchStub = vi.fn(() => Promise.resolve(json(500, {})));
    vi.stubGlobal('fetch', fetchStub);
    const body = { cvText: 'cv', consentedProviders: ['groq' as const] };
    await requestReview(body, { idempotencyKey: 'key-1', signal: new AbortController().signal }).catch(() => {});
    expect(fetchStub).toHaveBeenCalledWith(
      '/api/review',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
    expect(
      new Headers((fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get('idempotency-key'),
    ).toBe('key-1');
  });

  it('throws the API error as it is', async () => {
    const error = { code: 'RATE_LIMITED', message: 'busy', retryable: true, retryAfterSeconds: 12 };
    vi.stubGlobal('fetch', () => Promise.resolve(json(503, { error })));
    const failure = await getPublicConfig().catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiClientError);
    expect((failure as ApiClientError).body).toEqual(error);
  });

  it.each([
    ['a lost connection', () => Promise.reject(new TypeError('fetch failed')), 'STREAM_INTERRUPTED'],
    ['a body that is not JSON', () => Promise.resolve(json(200, '<html>')), 'INTERNAL_ERROR'],
    // A restart or a deploy of the API looks like this: worth another try, so the visitor keeps their CV.
    ['a proxy error page', () => Promise.resolve(json(500, 'Internal Server Error')), 'STREAM_INTERRUPTED'],
    ['a refusal that is not from the API', () => Promise.resolve(json(413, '<html>')), 'INTERNAL_ERROR'],
  ])('turns %s into %s', async (_, fetchStub, code) => {
    vi.stubGlobal('fetch', fetchStub);
    await expect(getPublicConfig()).rejects.toMatchObject({ body: { code } });
  });
});

describe('uploadCv', () => {
  class FakeXhr {
    static last: FakeXhr;
    upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
    onload?: () => void;
    onerror?: () => void;
    onabort?: () => void;
    status = 0;
    responseText = '';
    sent?: FormData;
    opened = '';
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.opened = `${method} ${url}`;
    }
    send(form: FormData) {
      this.sent = form;
    }
    abort() {
      this.onabort?.();
    }
    reply(status: number, body: unknown) {
      this.status = status;
      this.responseText = JSON.stringify(body);
      this.onload?.();
    }
  }

  const start = (signal = new AbortController().signal) => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const percents: number[] = [];
    const file = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' });
    const result = uploadCv(file, { onProgress: (p) => percents.push(p), signal });
    return { result, percents, xhr: FakeXhr.last };
  };

  it('reports a proxy error page as a dropped connection', async () => {
    const { result, xhr } = start();
    xhr.reply(502, '<html>');
    await expect(result).rejects.toMatchObject({ body: { code: 'STREAM_INTERRUPTED' } });
  });

  it('posts the file, reports progress and returns the parsed CV', async () => {
    const { result, percents, xhr } = start();
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 63, total: 100 });
    xhr.reply(200, { text: 't', pages: 1, estimatedTokens: 1 });
    await expect(result).resolves.toEqual({ text: 't', pages: 1, estimatedTokens: 1 });
    expect([xhr.opened, percents]).toEqual(['POST /api/cv/parse', [63]]);
    expect((xhr.sent!.get('file') as File).name).toBe('cv.pdf');
  });

  it('rejects with the API error', async () => {
    const { result, xhr } = start();
    xhr.reply(422, { error: { code: 'CV_NO_TEXT', message: 'm', retryable: false } });
    await expect(result).rejects.toMatchObject({ body: { code: 'CV_NO_TEXT' } });
  });

  it('rejects a lost connection as interrupted', async () => {
    const { result, xhr } = start();
    xhr.onerror?.();
    await expect(result).rejects.toMatchObject({ body: { code: 'STREAM_INTERRUPTED' } });
  });

  it('stops the request when the caller aborts', async () => {
    const caller = new AbortController();
    const { result } = start(caller.signal);
    caller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });
});
