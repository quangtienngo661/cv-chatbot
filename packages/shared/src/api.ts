import { z } from 'zod';
import { HistoryMessageSchema } from './chat.js';
import { estimateTokens, LIMITS, RuntimeLimitsSchema, type RuntimeLimits } from './limits.js';
import { ProviderIdSchema } from './providers.js';
import { ReviewSchema } from './review.js';

// Responses are not strict: the web app and the API deploy separately, so a new field must not break an old page.
export const ParseResponseSchema = z.object({
  text: z.string(),
  pages: z.int().positive(),
  estimatedTokens: z.int().nonnegative(),
});
export type ParseResponse = z.infer<typeof ParseResponseSchema>;

export const ReviewResponseSchema = z.object({
  review: ReviewSchema,
  provider: ProviderIdSchema,
  model: z.string(),
  requestId: z.uuid(),
});
export type ReviewResponse = z.infer<typeof ReviewResponseSchema>;

export const PublicConfigSchema = z.object({
  providers: z.array(ProviderIdSchema),
  limits: RuntimeLimitsSchema,
});
export type PublicConfig = z.infer<typeof PublicConfigSchema>;

const ConsentSchema = z
  .array(ProviderIdSchema)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, { error: 'Each provider may appear once' });

const alternates = (history: { role: 'user' | 'assistant' }[]) =>
  history.length % 2 === 0 && history.every((m, i) => m.role === (i % 2 === 0 ? 'user' : 'assistant'));

/** Request bodies. They are strict, so /review and /chat can't be used as a general-purpose LLM proxy. */
export function requestSchemas(limits: RuntimeLimits) {
  const CvTextSchema = z
    .string()
    .min(LIMITS.minCvChars)
    .refine((text) => estimateTokens(text) <= limits.maxCvTokens, { error: 'The CV is too long' });

  const ReviewRequestSchema = z.strictObject({ cvText: CvTextSchema, consentedProviders: ConsentSchema });

  const ChatRequestSchema = z.strictObject({
    cvText: CvTextSchema,
    review: ReviewSchema,
    history: z
      .array(HistoryMessageSchema)
      .max(limits.maxHistoryPairs * 2)
      .refine(alternates, { error: 'History must be pairs of a question and an answer' }),
    question: z.string().trim().min(1).max(LIMITS.maxQuestionChars),
    consentedProviders: ConsentSchema,
  });

  return { CvTextSchema, ReviewRequestSchema, ChatRequestSchema };
}

type RequestSchemas = ReturnType<typeof requestSchemas>;
export type ReviewRequest = z.infer<RequestSchemas['ReviewRequestSchema']>;
export type ChatRequest = z.infer<RequestSchemas['ChatRequestSchema']>;
