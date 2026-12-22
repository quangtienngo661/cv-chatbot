import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SAMPLE_CV } from './fixtures/pdf.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

/** Nothing listens on this port, so every query fails at once. */
const DATABASE_URL = 'postgresql://nobody:nothing@127.0.0.1:1/none';

describe('with a database that cannot be reached', () => {
  let app: INestApplication;
  let logs: ReturnType<typeof captureLogs>;

  beforeAll(async () => {
    logs = captureLogs();
    app = await startApp({ env: { DATABASE_URL } });
  });
  afterAll(async () => {
    await app.close();
    logs.restore();
  });

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).set('x-origin-secret', SECRET).send(body);

  it('still reviews and chats, on the settings and prompts in the code', async () => {
    const config = await request(app.getHttpServer()).get('/config/public').set('x-origin-secret', SECRET);
    expect(config.body.providers).toEqual(['groq', 'cloudflare']);

    const review = await post('/review', { cvText: SAMPLE_CV, consentedProviders: ['groq'] }).set(
      'idempotency-key',
      '3b241101-e2bb-4255-8caf-4136c566a962',
    );
    expect([review.status, review.body.error]).toEqual([200, undefined]);
    expect(review.body.provider).toBe('groq');

    const chat = await post('/chat', {
      cvText: SAMPLE_CV,
      review: review.body.review,
      history: [],
      question: 'Why?',
      consentedProviders: ['groq'],
    });
    expect(chat.text).toContain('event: done');
  });

  it('answers /health with 200 and says the database is down', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect([res.status, res.body]).toEqual([200, { status: 'ok', db: 'down' }]);
  });

  it('logs the attempts and one warning per source, with no connection string and no CV', async () => {
    await vi.waitFor(() => expect(logs.text().match(/"outcome":"ok"/g)).toHaveLength(2), { timeout: 5000 });
    expect(logs.text().match(/"event":"db_unavailable","source":"provider_settings"/g)).toHaveLength(1);
    expect(logs.text()).not.toContain('nobody:nothing');
    expect(logs.text()).not.toContain(SAMPLE_CV.slice(0, 40));
  });
});
