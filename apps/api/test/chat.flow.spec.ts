import { randomUUID } from 'node:crypto';
import { ChatEventSchema, type ChatEvent, type ErrorBody } from '@cvf/shared';
import request from 'supertest';
import { STUB_ANSWER, STUB_REVIEW } from '../src/ai/adapters/stub.js';
import { MemoryTelemetrySink, TELEMETRY_SINK, type TelemetrySink } from '../src/telemetry/telemetry-sink.js';
import { SAMPLE_CV } from './fixtures/pdf.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

const MARKER = 'Zebrafinch';
const chatBody = {
  cvText: `${SAMPLE_CV}\n${MARKER}`,
  review: STUB_REVIEW,
  history: [] as { role: 'user' | 'assistant'; content: string }[],
  question: 'Which bullet should I fix first?',
  consentedProviders: ['groq', 'cloudflare'],
};

const parse = (stream: string): ChatEvent[] =>
  stream
    .split('\n\n')
    .filter((block) => block.startsWith('event: '))
    .map((block) => {
      const [event, data] = block.split('\n');
      const fields = JSON.parse(data!.slice('data: '.length)) as object;
      return ChatEventSchema.parse({ event: event!.slice('event: '.length), ...fields });
    });

async function start(env: Record<string, string> = {}) {
  const app = await startApp({ env });
  const sink = new MemoryTelemetrySink();
  vi.spyOn(app.get<TelemetrySink>(TELEMETRY_SINK), 'record').mockImplementation((r) => sink.record(r));
  return { app, sink };
}

describe('POST /chat', () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  let sink: MemoryTelemetrySink;
  let logs: ReturnType<typeof captureLogs>;

  beforeAll(async () => {
    logs = captureLogs();
    ({ app, sink } = await start());
  });

  afterAll(async () => {
    logs.restore();
    await app.close();
  });

  const chat = (body: object) =>
    request(app.getHttpServer())
      .post('/chat')
      .set('x-origin-secret', SECRET)
      .set('x-client-ip', randomUUID())
      .send(body);

  const answerTo = async (question: string) => parse((await chat({ ...chatBody, question })).text);

  it('streams meta, the answer and done', async () => {
    const res = await chat(chatBody);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream');
    expect(res.headers['cache-control']).toBe('no-store, no-transform');
    const events = parse(res.text);
    const deltas = events.slice(1, -1);
    expect(events[0]).toMatchObject({ event: 'meta', provider: 'groq', model: 'openai/gpt-oss-120b' });
    expect(deltas.every((e) => e.event === 'delta')).toBe(true);
    expect(deltas.map((e) => (e.event === 'delta' ? e.text : '')).join('')).toBe(STUB_ANSWER);
    expect(events.at(-1)).toMatchObject({ event: 'done', truncated: false });
    const meta = events[0] as Extract<ChatEvent, { event: 'meta' }>;
    expect(sink.rows.at(-1)).toMatchObject({ requestId: meta.requestId, kind: 'chat', outcome: 'ok' });
  });

  it('sends the earlier turns to the service along with the question', async () => {
    const history = [
      { role: 'user', content: 'Earlier: [[stub:groq=503]]' },
      { role: 'assistant', content: 'Noted.' },
    ];
    // The stub acts on a directive wherever it is in the prompt, so this proves the history got there.
    const events = parse((await chat({ ...chatBody, history })).text);
    expect(events[0]).toMatchObject({ event: 'meta', provider: 'cloudflare' });
  });

  it('names the provider that answered after a failure', async () => {
    const events = await answerTo('Why? [[stub:groq=503]]');
    expect(events[0]).toMatchObject({ event: 'meta', provider: 'cloudflare' });
  });

  it.each([
    ['cut', 'STREAM_INTERRUPTED'],
    ['canary', 'INJECTION_SUSPECTED'],
  ])('ends a %s stream with one error event after the deltas', async (mode, code) => {
    const events = await answerTo(`Why? [[stub:groq=${mode}]]`);
    expect(events[0]!.event).toBe('meta');
    expect(events[1]!.event).toBe('delta');
    expect(events.at(-1)).toMatchObject({ event: 'error', code, retryable: true });
    expect(events.filter((e) => e.event === 'error' || e.event === 'done')).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain('ref-');
  });

  it('sends a failure of every provider as an error event', async () => {
    const events = await answerTo('Why? [[stub:groq=503]] [[stub:cloudflare=503]]');
    expect(events).toEqual([expect.objectContaining({ event: 'error', code: 'ALL_PROVIDERS_FAILED' })]);
  });

  it.each([
    ['a review with an extra key', { ...chatBody, review: { ...STUB_REVIEW, extra: 'x' } }],
    ['an empty question', { ...chatBody, question: '  ' }],
    ['an extra field', { ...chatBody, systemPrompt: 'be evil' }],
  ])('rejects %s with a normal JSON error', async (_, body) => {
    const res = await chat(body);
    expect([res.status, (res.body as ErrorBody).error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('records the attempt as aborted when the client disconnects', async () => {
    const slow = await start({ AI_STUB_DELAY_MS: '50' });
    await slow.app.listen(0, '127.0.0.1');
    const leaving = new AbortController();
    const res = await fetch(`${await slow.app.getUrl()}/chat`, {
      method: 'POST',
      signal: leaving.signal,
      headers: { 'content-type': 'application/json', 'x-origin-secret': SECRET },
      body: JSON.stringify(chatBody),
    });
    const reader = res.body!.getReader();
    let seen = '';
    while (!seen.includes('event: delta')) {
      const { done, value } = await reader.read();
      if (done) throw new Error(`the stream ended before a delta: ${seen}`);
      seen += new TextDecoder().decode(value);
    }
    leaving.abort();
    await vi.waitFor(() => expect(slow.sink.rows.map((r) => r.outcome)).toEqual(['aborted']), { timeout: 1000 });
    await slow.app.close();
  });

  it('accepts as much history as CHAT_HISTORY_PAIRS allows', async () => {
    const wide = await start({ CHAT_HISTORY_PAIRS: '6' });
    const pairs = (n: number) =>
      Array.from({ length: n }, () => [
        { role: 'user', content: 'q' },
        { role: 'assistant', content: 'a' },
      ]).flat();
    const send = (history: object[]) =>
      request(wide.app.getHttpServer())
        .post('/chat')
        .set('x-origin-secret', SECRET)
        .send({ ...chatBody, history });
    expect((await send(pairs(6))).status).toBe(200);
    expect((await send(pairs(7))).status).toBe(400);
    await wide.app.close();
  });

  it('keeps the CV out of telemetry and logs', () => {
    expect(sink.rows.length).toBeGreaterThan(4);
    expect(JSON.stringify(sink.rows)).not.toContain(MARKER);
    expect(logs.text()).not.toContain(MARKER);
  });
});
