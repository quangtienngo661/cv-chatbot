import { z } from 'zod';

const point = z.object({ title: z.string().max(120), detail: z.string().max(600) });
const rewrite = z.object({
  original: z.string().max(600),
  improved: z.string().max(600),
  why: z.string().max(600),
});

/**
 * The maximum lengths also protect /chat, where the browser sends the review back:
 * without them it could carry any amount of text past the token budget.
 */
export const ReviewSchema = z
  .object({
    verdict: z.string().min(1).max(400),
    strengths: z.array(point).length(3),
    fixes: z.array(point).length(3),
    rewrites: z.array(rewrite).min(2).max(3),
    suggestedQuestions: z.array(z.string().max(120)).length(3),
  })
  .strict();
export type Review = z.infer<typeof ReviewSchema>;
