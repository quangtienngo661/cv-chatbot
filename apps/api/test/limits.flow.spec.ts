import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { TUNING } from '../src/config/tuning.js';
import { STUB_REVIEW } from '../src/ai/adapters/stub.js';
import { SAMPLE_CV } from './fixtures/pdf.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

const review = { cvText: SAMPLE_CV, consentedProviders: ['groq', 'cloudflare'] };
const chat = { ...review, review: STUB_REVIEW, history: [], question: 'What next?' };

describe('limits that the app applies to real requests', () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  let logs: ReturnType<typeof captureLogs>;

  beforeAll(async () => {
    logs = captureLogs();
    // The smallest limit allowed: a long CV does not fit it.
    app = await startApp({ env: { GROQ_MAX_INPUT_TOKENS: '2000' } });
  });

  afterAll(async () => {
    logs.restore();
    await app.close();
  });

  const post = (path: string, ip: string, body: object) =>
    request(app.getHttpServer())
      .post(path)
      .set('x-origin-secret', SECRET)
      .set('x-client-ip', ip)
      .set('idempotency-key', randomUUID())
      .send(body);

  it.each([
    ['/review', 10],
    ['/chat', 60],
  ])('refuses request number %s + 1 from one address: %i an hour', async (path, limit) => {
    const ip = randomUUID();
    // Invalid bodies count too, and are cheap.
    for (let i = 0; i < limit; i++) expect((await post(path, ip, {})).status).toBe(400);
    const refused = await post(path, ip, {});
    expect([refused.status, (refused.body as { error: { code: string } }).error.code]).toEqual([
      429,
      'TOO_MANY_REQUESTS',
    ]);
  });

  it('sends a review only to a service whose input limit fits it', async () => {
    const cvText = `${SAMPLE_CV}\n${'Built internal tools. '.repeat(300)}`;
    const res = await post('/review', randomUUID(), { ...review, cvText });
    expect(res.body).toMatchObject({ provider: 'cloudflare' });
  });

  it('keeps a slow stream alive with comments', async () => {
    const every = TUNING.ssePingMs;
    TUNING.ssePingMs = 5;
    try {
      // The stub waits before it answers, which leaves time for a ping.
      const slow = await startApp({ env: { AI_STUB_DELAY_MS: '5' } });
      const res = await request(slow.getHttpServer())
        .post('/chat')
        .set('x-origin-secret', SECRET)
        .set('x-client-ip', randomUUID())
        .send(chat);
      await slow.close();
      expect(res.text).toContain('\n\n: ping\n\n');
    } finally {
      TUNING.ssePingMs = every;
    }
  });
});
