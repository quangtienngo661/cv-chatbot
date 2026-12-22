import { randomUUID } from 'node:crypto';
import { LIMITS, ReviewResponseSchema, type ErrorBody } from '@cvf/shared';
import request from 'supertest';
import { MemoryTelemetrySink, TELEMETRY_SINK, type TelemetrySink } from '../src/telemetry/telemetry-sink.js';
import { makePdf, SAMPLE_CV } from './fixtures/pdf.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

const MARKER = 'Zebrafinch';
const BOTH = ['groq', 'cloudflare'];

describe('POST /review', () => {
  const sink = new MemoryTelemetrySink();
  let app: Awaited<ReturnType<typeof startApp>>;
  let captured: ReturnType<typeof captureLogs>;
  let cvText: string;

  beforeAll(async () => {
    captured = captureLogs();
    app = await startApp();
    vi.spyOn(app.get<TelemetrySink>(TELEMETRY_SINK), 'record').mockImplementation((r) => sink.record(r));
    const pdf = await makePdf({ text: `${SAMPLE_CV}\n${MARKER}` });
    const parsed = await post('/cv/parse').attach('file', pdf, 'cv.pdf');
    cvText = (parsed.body as { text: string }).text;
  });

  afterAll(async () => {
    captured.restore();
    await app.close();
  });

  const post = (path: string) =>
    request(app.getHttpServer()).post(path).set('x-origin-secret', SECRET).set('x-client-ip', randomUUID());

  const review = (body: object, key: string = randomUUID()) => post('/review').set('idempotency-key', key).send(body);

  const errorCode = (res: { body: unknown }) => (res.body as ErrorBody).error.code;

  it('reviews the text read from a PDF', async () => {
    expect(cvText).toContain(MARKER);
    const key = randomUUID();
    const res = await review({ cvText, consentedProviders: BOTH }, key);
    expect(res.status).toBe(200);
    const body = ReviewResponseSchema.parse(res.body);
    expect([body.provider, body.model, body.requestId]).toEqual(['groq', 'openai/gpt-oss-120b', key]);
    expect(sink.rows.at(-1)).toMatchObject({ requestId: key, kind: 'review', outcome: 'ok' });
  });

  it('falls back to the second provider', async () => {
    const res = await review({ cvText: `${cvText}\n[[stub:groq=503]]`, consentedProviders: BOTH });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ provider: 'cloudflare' });
  });

  it('refuses replies that leak the reference on every provider', async () => {
    const leak = `${cvText}\n[[stub:groq=canary]] [[stub:cloudflare=canary]]`;
    const res = await review({ cvText: leak, consentedProviders: BOTH });
    expect([res.status, errorCode(res)]).toEqual([502, 'INJECTION_SUSPECTED']);
  });

  it('asks for a new notice when the consented providers are not available', async () => {
    const res = await review({ cvText, consentedProviders: ['gemini'] });
    expect([res.status, errorCode(res)]).toEqual([409, 'NOTICE_CHANGED']);
  });

  it.each([
    ['a CV over the token limit', () => ({ cvText: 'a'.repeat(9001), consentedProviders: BOTH })],
    ['a CV that is too short', () => ({ cvText: 'a'.repeat(LIMITS.minCvChars - 1), consentedProviders: BOTH })],
    ['an extra field', () => ({ cvText, consentedProviders: BOTH, systemPrompt: 'be evil' })],
    ['no consent', () => ({ cvText })],
  ])('rejects %s', async (_, body) => {
    const before = sink.rows.length;
    const res = await review(body());
    expect([res.status, errorCode(res)]).toEqual([400, 'VALIDATION_FAILED']);
    expect(sink.rows).toHaveLength(before);
  });

  it.each([
    ['no key', ''],
    ['a key that is not a UUID', 'abc'],
  ])('rejects %s', async (_, key) => {
    const res = await review({ cvText, consentedProviders: BOTH }, key);
    expect([res.status, errorCode(res)]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('runs concurrent requests with one key once, and refuses another CV under it', async () => {
    const key = randomUUID();
    const slow = `${cvText}\n[[stub:groq=hang]]`;
    const before = sink.rows.length;
    const server = app.getHttpServer();
    if (!server.listening) await app.listen(0);
    const url = await app.getUrl();
    const send = (body: object, signal: AbortSignal) =>
      fetch(`${url.replace('[::1]', '127.0.0.1')}/review`, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          'x-origin-secret': SECRET,
          'x-client-ip': randomUUID(),
          'idempotency-key': key,
        },
        body: JSON.stringify(body),
      });
    const leaving = new AbortController();
    const requests = [1, 2].map(() => send({ cvText: slow, consentedProviders: BOTH }, leaving.signal));
    requests.forEach((r) => r.catch(() => {}));
    await new Promise((resolve) => setTimeout(resolve, 200));
    const other = await send({ cvText, consentedProviders: BOTH }, AbortSignal.timeout(5000));
    expect([other.status, ((await other.json()) as ErrorBody).error.code]).toEqual([409, 'IDEMPOTENCY_MISMATCH']);

    // Both callers leave: the provider call is aborted, and there was only one.
    leaving.abort();
    await vi.waitFor(() => expect(sink.rows.slice(before).map((r) => r.outcome)).toEqual(['aborted']));
  });

  it('keeps the CV out of telemetry and logs', () => {
    expect(sink.rows.length).toBeGreaterThan(4);
    expect(JSON.stringify(sink.rows)).not.toContain(MARKER);
    expect(captured.text()).not.toContain(MARKER);
  });
});
