import { z } from 'zod';
import { ErrorDetailSchema } from './errors.js';
import { LIMITS } from './limits.js';
import { ProviderIdSchema } from './providers.js';
import { UsageSchema } from './usage.js';

export const HistoryMessageSchema = z
  .strictObject({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(LIMITS.maxHistoryMessageChars),
    /** The answer was stopped, interrupted or cut short. */
    incomplete: z.literal(true).optional(),
  })
  .refine((m) => !m.incomplete || m.role === 'assistant', { error: 'Only an answer can be incomplete' });
export type HistoryMessage = z.infer<typeof HistoryMessageSchema>;

/** Events of the chat stream. On the wire the SSE `event:` line carries `event`, and `data:` the rest. */
export const ChatEventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('meta'), requestId: z.uuid(), provider: ProviderIdSchema, model: z.string() }),
  z.object({ event: z.literal('delta'), text: z.string() }),
  z.object({ event: z.literal('done'), usage: UsageSchema, truncated: z.boolean() }),
  ErrorDetailSchema.extend({ event: z.literal('error') }),
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;
