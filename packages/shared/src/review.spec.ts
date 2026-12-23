import { describe, expect, it } from 'vitest';
import { ReviewSchema, type Review } from './index.js';
import { validReview } from './test-data.spec-helper.js';

const rejects = (change: (r: Review) => unknown) => {
  const review = validReview();
  return ReviewSchema.safeParse(change(review) ?? review).success === false;
};

describe('ReviewSchema', () => {
  it('accepts a complete review', () => {
    expect(ReviewSchema.parse(validReview())).toEqual(validReview());
  });

  it('requires exactly 3 strengths, 3 fixes and 3 questions', () => {
    expect(rejects((r) => void r.strengths.pop())).toBe(true);
    expect(rejects((r) => void r.fixes.push({ title: 't', detail: 'd' }))).toBe(true);
    expect(rejects((r) => void r.suggestedQuestions.pop())).toBe(true);
  });

  it('allows 2 or 3 rewrites', () => {
    const rewrite = { original: 'a', improved: 'b', why: 'c' };
    expect(rejects((r) => void r.rewrites.push(rewrite))).toBe(false);
    expect(rejects((r) => void r.rewrites.push(rewrite, rewrite))).toBe(true);
    expect(rejects((r) => void r.rewrites.pop())).toBe(true);
  });

  it('rejects an extra top-level key', () => {
    expect(rejects((r) => ({ ...r, extra: 'x' }))).toBe(true);
  });

  it('enforces the maximum lengths', () => {
    expect(rejects((r) => void (r.strengths[0]!.detail = 'x'.repeat(600)))).toBe(false);
    expect(rejects((r) => void (r.strengths[0]!.detail = 'x'.repeat(601)))).toBe(true);
    expect(rejects((r) => void (r.fixes[0]!.title = 'x'.repeat(121)))).toBe(true);
    expect(rejects((r) => void (r.verdict = 'x'.repeat(401)))).toBe(true);
    expect(rejects((r) => void (r.verdict = ''))).toBe(true);
    expect(rejects((r) => void (r.rewrites[0]!.improved = 'x'.repeat(601)))).toBe(true);
    expect(rejects((r) => void (r.suggestedQuestions[0] = 'x'.repeat(121)))).toBe(true);
  });

  const texts: [string, (r: Review, text: string) => void][] = [
    ['verdict', (r, text) => (r.verdict = text)],
    ['strengths.0.title', (r, text) => (r.strengths[0]!.title = text)],
    ['strengths.0.detail', (r, text) => (r.strengths[0]!.detail = text)],
    ['fixes.0.title', (r, text) => (r.fixes[0]!.title = text)],
    ['fixes.0.detail', (r, text) => (r.fixes[0]!.detail = text)],
    ['rewrites.0.original', (r, text) => (r.rewrites[0]!.original = text)],
    ['rewrites.0.improved', (r, text) => (r.rewrites[0]!.improved = text)],
    ['rewrites.0.why', (r, text) => (r.rewrites[0]!.why = text)],
    ['suggestedQuestions.0', (r, text) => (r.suggestedQuestions[0] = text)],
  ];

  // The message goes into the repair prompt, so it has to say what is wrong.
  it.each(texts)('rejects an empty %s, and says why', (path, set) => {
    for (const text of ['', '  ', '\n\t']) {
      const review = validReview();
      set(review, text);
      const result = ReviewSchema.safeParse(review);
      expect(result.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([[path, 'must not be empty']]);
    }
  });
});
