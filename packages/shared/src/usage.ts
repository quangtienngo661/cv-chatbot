import { z } from 'zod';

const count = z.int().nonnegative().nullable();

export const UsageSchema = z.object({ inputTokens: count, cachedTokens: count, outputTokens: count });
export type Usage = z.infer<typeof UsageSchema>;
