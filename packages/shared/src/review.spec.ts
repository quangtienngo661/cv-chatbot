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
});
