import { z } from 'zod';

/** Fixed limits. They are not related to the plan of an AI service. */
export const LIMITS = {
  maxFileBytes: 4 * 1024 * 1024,
  maxPages: 10,
  minCvChars: 200,
  maxQuestionChars: 1000,
  maxHistoryMessageChars: 8000,
} as const;

/** Limits that a paid AI plan would raise. The API reads them from its environment. */
export const RuntimeLimitsSchema = z.object({
  maxCvTokens: z.int().min(500).max(20_000),
  maxHistoryPairs: z.int().min(1).max(10),
});
export type RuntimeLimits = z.infer<typeof RuntimeLimitsSchema>;

/** Deliberately high for English, so that Vietnamese and other non-ASCII text is not undercounted. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}
