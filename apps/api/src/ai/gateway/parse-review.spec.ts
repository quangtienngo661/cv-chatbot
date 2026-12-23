import { STUB_REVIEW } from '../adapters/stub.js';
import { parseReview } from './parse-review.js';

const json = JSON.stringify(STUB_REVIEW);

describe('parseReview', () => {
  it.each([
    ['bare JSON', json],
    ['a code fence around it', `\`\`\`json\n${json}\n\`\`\``],
    ['sentences around it', `Here is the review:\n${json}\nGood luck!`],
  ])('reads %s', (_, text) => {
    expect(parseReview(text)).toEqual({ ok: true, review: STUB_REVIEW });
  });

  it('drops the list of what a bullet leaves open, which only the model needs', () => {
    const rewrites = STUB_REVIEW.rewrites.map((r) => ({ ...r, unknown: ['how many'] }));
    expect(parseReview(JSON.stringify({ ...STUB_REVIEW, rewrites }))).toEqual({ ok: true, review: STUB_REVIEW });
  });

  it.each([
    ['no object', 'I cannot review this.', 'no JSON object'],
    ['broken JSON', '{"verdict": "a",', 'no JSON object'],
    ['unparsable JSON', '{"verdict": }', 'not valid JSON'],
  ])('refuses %s', (_, text, reason) => {
    expect(parseReview(text)).toEqual({ ok: false, reason });
  });

  it('names the failing fields without their values', () => {
    const bad = { ...STUB_REVIEW, verdict: 'SECRET'.repeat(100), strengths: [], 'SECRET-KEY': 1 };
    const result = parseReview(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('verdict: ');
    expect(result.reason).toContain('strengths: ');
    expect(result.reason).toContain('object: has unknown keys');
    expect(result.reason).not.toContain('SECRET');
  });
});
