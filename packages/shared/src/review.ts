import { z } from 'zod';

/** At least one character that shows: a card or a suggested question must never be blank. */
const text = (maxLength: number) => z.string().max(maxLength).regex(/\S/, 'must not be empty');

const point = z.object({ title: text(120), detail: text(600) });
const rewrite = z.object({
  original: text(600),
  improved: text(600),
  why: text(600),
});

/**
 * The maximum lengths also protect /chat, where the browser sends the review back:
 * without them it could carry any amount of text past the token budget.
 */
export const ReviewSchema = z
  .object({
    verdict: text(400),
    strengths: z.array(point).length(3),
    fixes: z.array(point).length(3),
    rewrites: z.array(rewrite).min(2).max(3),
    suggestedQuestions: z.array(text(120)).length(3),
  })
  .strict();
export type Review = z.infer<typeof ReviewSchema>;
