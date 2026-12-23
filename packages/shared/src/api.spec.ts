import { describe, expect, it } from 'vitest';
import { ProviderIdSchema, requestSchemas, type HistoryMessage } from './index.js';
import { validReview } from './test-data.spec-helper.js';

const { CvTextSchema, ReviewRequestSchema, ChatRequestSchema } = requestSchemas({
  maxCvTokens: 3000,
  maxHistoryPairs: 4,
});
const cvText = 'x'.repeat(200);

const user: HistoryMessage = { role: 'user', content: 'q' };
const assistant: HistoryMessage = { role: 'assistant', content: 'a' };
const pairs = (n: number) => Array.from({ length: n }, () => [user, assistant]).flat();

const chat = (change: Record<string, unknown> = {}) =>
  ChatRequestSchema.safeParse({
    cvText,
    review: validReview(),
    history: [],
    question: 'What should I fix?',
    consentedProviders: ['groq'],
    ...change,
  });

describe('CvTextSchema', () => {
  it('accepts 200 to 9000 characters at 3000 tokens', () => {
    expect(CvTextSchema.safeParse('x'.repeat(199)).success).toBe(false);
    expect(CvTextSchema.safeParse('x'.repeat(200)).success).toBe(true);
    expect(CvTextSchema.safeParse('x'.repeat(9000)).success).toBe(true);
    expect(CvTextSchema.safeParse('x'.repeat(9001)).success).toBe(false);
  });

  it('follows the configured token limit', () => {
    const wide = requestSchemas({ maxCvTokens: 6000, maxHistoryPairs: 4 }).CvTextSchema;
    expect(wide.safeParse('x'.repeat(18_000)).success).toBe(true);
    expect(wide.safeParse('x'.repeat(18_001)).success).toBe(false);
  });
});

describe('ReviewRequestSchema', () => {
  const parse = (consentedProviders: unknown, extra: object = {}) =>
    ReviewRequestSchema.safeParse({ cvText, consentedProviders, ...extra }).success;

  it('needs a non-empty set of known providers', () => {
    expect(parse(['groq', 'cloudflare', 'gemini'])).toBe(true);
    expect(parse([])).toBe(false);
    expect(parse(['openai'])).toBe(false);
    expect(parse(['groq', 'groq'])).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(parse(['groq'], { model: 'gpt-5' })).toBe(false);
  });
});

describe('ChatRequestSchema', () => {
  it('accepts alternating history of up to 4 pairs', () => {
    expect(chat({ history: pairs(4) }).success).toBe(true);
    expect(chat({ history: pairs(5) }).success).toBe(false);
  });

  it('rejects history that does not alternate from user to assistant', () => {
    expect(chat({ history: [assistant, user] }).success).toBe(false);
    expect(chat({ history: [user, user] }).success).toBe(false);
    expect(chat({ history: [user] }).success).toBe(false);
  });

  it('allows the incomplete mark on assistant messages only', () => {
    expect(chat({ history: [user, { ...assistant, incomplete: true }] }).success).toBe(true);
    expect(chat({ history: [{ ...user, incomplete: true }, assistant] }).success).toBe(false);
  });

  it('bounds each history message', () => {
    expect(chat({ history: [user, { role: 'assistant', content: 'x'.repeat(8000) }] }).success).toBe(true);
    expect(chat({ history: [user, { role: 'assistant', content: 'x'.repeat(8001) }] }).success).toBe(false);
    expect(chat({ history: [user, { role: 'assistant', content: '' }] }).success).toBe(false);
  });

  it('trims the question and keeps it between 1 and 1000 characters', () => {
    expect(chat({ question: '  hi  ' }).data?.question).toBe('hi');
    expect(chat({ question: 'x'.repeat(1000) }).success).toBe(true);
    expect(chat({ question: 'x'.repeat(1001) }).success).toBe(false);
    expect(chat({ question: '   ' }).success).toBe(false);
  });

  it('rejects a review with an extra key', () => {
    expect(chat({ review: { ...validReview(), extra: 'x' } }).success).toBe(false);
  });
});

describe('ProviderIdSchema', () => {
  it('knows the three providers', () => {
    expect(ProviderIdSchema.options).toEqual(['groq', 'cloudflare', 'gemini']);
  });
});
