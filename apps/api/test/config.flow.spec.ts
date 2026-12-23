import { PublicConfigSchema } from '@cvf/shared';
import request from 'supertest';
import { SECRET, startApp } from './helpers.js';

const publicConfig = async (env: Record<string, string>) => {
  const app = await startApp({ env });
  const res = await request(app.getHttpServer()).get('/config/public').set('x-origin-secret', SECRET);
  await app.close();
  return res;
};

describe('GET /config/public', () => {
  it('lists the enabled providers in order, and the limits', async () => {
    const res = await publicConfig({});
    expect(res.status).toBe(200);
    expect(PublicConfigSchema.parse(res.body)).toEqual({
      providers: ['groq', 'cloudflare'],
      limits: { maxCvTokens: 3000, maxHistoryPairs: 4 },
    });
  });

  it('leaves out a provider without credentials and reports the configured limits', async () => {
    const res = await publicConfig({ AI_STUB: '', GROQ_API_KEY: 'test-key', CHAT_HISTORY_PAIRS: '6' });
    expect(res.body).toEqual({ providers: ['groq'], limits: { maxCvTokens: 3000, maxHistoryPairs: 6 } });
  });
});
