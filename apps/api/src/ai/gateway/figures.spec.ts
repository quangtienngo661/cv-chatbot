import { ReviewSchema, type Review } from '@cvf/shared';
import { STUB_REVIEW } from '../adapters/stub.js';
import { figureProblem, hideInventedFigures, inventedFigures } from './figures.js';

const cv =
  'Intern in 06/2025. Built 120+ routes and 1,700+ tests for two teams. Search went from 1.3 s to 20ms. GPA 3.4.';

const review = (original: string, improved: string): Review => ({
  ...STUB_REVIEW,
  rewrites: [STUB_REVIEW.rewrites[0]!, { original, improved, why: 'c' }],
});

describe('inventedFigures', () => {
  it.each([
    ['', []],
    ['Built routes.', []],
    ['Built 120+ routes and 1700 tests, from 1.3 s to 20 ms.', []],
    ['Intern since June 2025, month 6.', []],
    ['Worked with 2 teams.', []],
    ['Used OAuth2 and S3.', []],
    ['Taught [for example 30] students.', []],
    ['Taught 30+ students.', ['30']],
    ['Built 12 routes.', ['12']],
    ['Built 0 routes.', ['0']],
    ['Saved $5,000, 5,000 in all, and 35.5%.', ['5,000', '35.5']],
  ])('%j has %j', (text, expected) => {
    expect(inventedFigures(text, cv)).toEqual(expected);
  });
});

describe('figureProblem', () => {
  it('is null for a review with nothing made up or left out', () => {
    expect(figureProblem(STUB_REVIEW, cv)).toBeNull();
    expect(figureProblem(review('Built 120+ routes for 2 teams.', 'Built 120+ routes for two teams.'), cv)).toBeNull();
  });

  it('names a figure that the CV does not have', () => {
    expect(figureProblem(review('Helped students.', 'Taught 30+ students.'), cv)).toBe(
      '"improved" used 30, which the CV does not contain: write a placeholder in square brackets instead',
    );
  });

  it('names a figure that the rewrite left out, also when a placeholder took its place', () => {
    expect(figureProblem(review('Built 120+ routes, 1,700+ tests.', 'Built [number] routes, 1,700+ tests.'), cv)).toBe(
      '"improved" left out 120, which "original" has: keep every figure',
    );
  });

  it('does not ask for a figure that "original" itself made up', () => {
    expect(figureProblem(review('Built 99 routes.', 'Built routes.'), cv)).toBeNull();
  });
});

describe('hideInventedFigures', () => {
  it('puts a placeholder over each invented figure and changes nothing else', () => {
    const { rewrites, ...rest } = hideInventedFigures(review('a', 'Taught 30+ students, 120 routes, up 35%.'), cv);
    expect(rewrites).toEqual([
      STUB_REVIEW.rewrites[0],
      { original: 'a', improved: 'Taught [number]+ students, 120 routes, up [number]%.', why: 'c' },
    ]);
    expect({ ...rest, rewrites: STUB_REVIEW.rewrites }).toEqual(STUB_REVIEW);
  });

  it('gives the original back when the placeholders make the text too long to be sent with a question', () => {
    const max = ReviewSchema.shape.rewrites.element.shape.improved.maxLength!;
    const text = '9 '.repeat(max / 2);
    expect(text).toHaveLength(max);
    const hidden = hideInventedFigures(review('Helped students.', text), cv);
    expect(hidden.rewrites[1]!.improved).toBe('Helped students.');
    expect(ReviewSchema.safeParse(hidden).success).toBe(true);
  });
});
