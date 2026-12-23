import { ReviewSchema } from '@cvf/shared';
import { REVIEW_V1 } from './review.v1.js';

const { verdict, strengths, rewrites, suggestedQuestions } = ReviewSchema.shape;

describe('the lengths the review prompt asks for', () => {
  const asked = [...REVIEW_V1.matchAll(/at most (\d+) characters/g)].map((match) => Number(match[1]));

  it('are these, for the verdict, a title, the longer texts and a question', () => {
    expect(asked).toEqual([300, 80, 400, 90]);
  });

  // A model that writes slightly over what it was asked for must still pass the schema.
  it('leave a margin under the limits of the schema', () => {
    const allowed = [
      verdict.maxLength,
      strengths.element.shape.title.maxLength,
      rewrites.element.shape.why.maxLength,
      suggestedQuestions.element.maxLength,
    ];
    expect(asked.map((length, i) => length <= allowed[i]! * 0.75)).toEqual([true, true, true, true]);
  });
});
