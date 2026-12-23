import { describe, expect, it } from 'vitest';
import { estimateTokens, LIMITS, RuntimeLimitsSchema } from './index.js';

describe('estimateTokens', () => {
  it('counts one token per three characters, rounded up', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(2);
    expect(estimateTokens('a'.repeat(9000))).toBe(3000);
  });
});

describe('limits', () => {
  it('pins the fixed limits', () => {
    expect(LIMITS).toEqual({
      maxFileBytes: 4_194_304,
      maxPages: 10,
      minCvChars: 200,
      maxQuestionChars: 1000,
      maxHistoryMessageChars: 8000,
    });
  });

  it('bounds the limits the environment may set', () => {
    const ok = (maxCvTokens: number, maxHistoryPairs: number) =>
      RuntimeLimitsSchema.safeParse({ maxCvTokens, maxHistoryPairs }).success;
    expect(ok(500, 1)).toBe(true);
    expect(ok(20_000, 10)).toBe(true);
    expect(ok(499, 4)).toBe(false);
    expect(ok(20_001, 4)).toBe(false);
    expect(ok(3000, 0)).toBe(false);
    expect(ok(3000, 11)).toBe(false);
  });
});
