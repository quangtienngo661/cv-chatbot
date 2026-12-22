import { configuredProviders, loadAiLimits, loadEnv } from './env.js';

const base = { PROXY_SHARED_SECRET: 'test-secret-0123456789', WEB_ORIGIN: 'http://localhost:3000' };
const free = { maxOutputTokens: 1500, maxInputTokens: 5000 };

describe('loadEnv', () => {
  it('fills the defaults', () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(3001);
    expect(env.NODE_ENV).toBe('development');
    expect(env.AI_STUB).toBeUndefined();
  });

  it('treats an empty string as absent', () => {
    expect(loadEnv({ ...base, GROQ_API_KEY: '', DATABASE_URL: '' }).GROQ_API_KEY).toBeUndefined();
  });

  it('refuses the stub in production', () => {
    expect(() => loadEnv({ ...base, AI_STUB: '1', NODE_ENV: 'production' })).toThrow(/AI_STUB/);
  });

  it('names a missing or short shared secret, without its value', () => {
    expect(() => loadEnv({ WEB_ORIGIN: base.WEB_ORIGIN })).toThrow(/PROXY_SHARED_SECRET/);
    let message = '';
    try {
      loadEnv({ ...base, PROXY_SHARED_SECRET: 'tooshort-VALUE' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('PROXY_SHARED_SECRET');
    expect(message).not.toContain('VALUE');
  });

  it('accepts only an argon2id admin hash', () => {
    expect(() => loadEnv({ ...base, ADMIN_PASSWORD_HASH: '$2b$10$abc' })).toThrow(/ADMIN_PASSWORD_HASH/);
    expect(loadEnv({ ...base, ADMIN_PASSWORD_HASH: '$argon2id$v=19$x' }).ADMIN_PASSWORD_HASH).toBe('$argon2id$v=19$x');
  });
});

describe('configuredProviders', () => {
  it('counts a provider when its credentials are complete', () => {
    expect([...configuredProviders(loadEnv(base))]).toEqual([]);
    expect([...configuredProviders(loadEnv({ ...base, GROQ_API_KEY: 'k' }))]).toEqual(['groq']);
    expect([...configuredProviders(loadEnv({ ...base, CLOUDFLARE_API_TOKEN: 't' }))]).toEqual([]);
    expect([
      ...configuredProviders(loadEnv({ ...base, CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' })),
    ]).toEqual(['cloudflare']);
  });

  it('counts all three with the stub', () => {
    expect([...configuredProviders(loadEnv({ ...base, AI_STUB: '1' }))]).toEqual(['groq', 'cloudflare', 'gemini']);
  });
});

describe('loadAiLimits', () => {
  const all = new Set(['groq', 'cloudflare', 'gemini'] as const);

  it('uses the free-plan defaults when nothing is set', () => {
    expect(loadAiLimits({}, all)).toEqual({
      providers: {
        groq: { ...free, dailyRequests: 90 },
        cloudflare: { ...free, dailyRequests: 59 },
        gemini: { ...free, dailyRequests: 20 },
      },
      runtime: { maxCvTokens: 3000, maxHistoryPairs: 4 },
    });
  });

  it('changes one provider only', () => {
    const limits = loadAiLimits({ GROQ_MAX_OUTPUT_TOKENS: '4000', GROQ_DAILY_REQUESTS: 'unlimited' }, all);
    expect(limits.providers.groq).toEqual({ maxOutputTokens: 4000, maxInputTokens: 5000, dailyRequests: null });
    expect(limits.providers.cloudflare).toEqual({ ...free, dailyRequests: 59 });
  });

  it.each([
    ['GROQ_MAX_OUTPUT_TOKENS', '299'],
    ['GROQ_MAX_OUTPUT_TOKENS', 'abc'],
    ['CLOUDFLARE_MAX_INPUT_TOKENS', '1999'],
    ['GEMINI_DAILY_REQUESTS', '-1'],
    ['GEMINI_DAILY_REQUESTS', '0'],
    ['CV_MAX_TOKENS', '20001'],
    ['CHAT_HISTORY_PAIRS', '11'],
  ])('refuses %s=%s and names it', (name, value) => {
    expect(() => loadAiLimits({ [name]: value }, all)).toThrow(name);
  });

  it('keeps room for the prompt next to the longest CV', () => {
    expect(() => loadAiLimits({ CV_MAX_TOKENS: '3001' }, all)).toThrow(/CV_MAX_TOKENS.*MAX_INPUT_TOKENS/);
    expect(() => loadAiLimits({ CV_MAX_TOKENS: '6000' }, all)).toThrow('CV_MAX_TOKENS');
    expect(loadAiLimits({ CV_MAX_TOKENS: '6000', GROQ_MAX_INPUT_TOKENS: '8000' }, all).runtime.maxCvTokens).toBe(6000);
  });

  it('counts only configured providers for that room', () => {
    const only = new Set(['cloudflare'] as const);
    expect(() => loadAiLimits({ CV_MAX_TOKENS: '6000', GROQ_MAX_INPUT_TOKENS: '8000' }, only)).toThrow('CV_MAX_TOKENS');
  });
});
