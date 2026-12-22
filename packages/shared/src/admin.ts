import { z } from 'zod';
import { ProviderIdSchema } from './providers.js';

export const AdminLoginSchema = z.strictObject({
  email: z.string().min(1).max(200),
  password: z.string().min(1).max(200),
});
export type AdminLogin = z.infer<typeof AdminLoginSchema>;

export const ProviderSettingSchema = z.object({
  provider: ProviderIdSchema,
  enabled: z.boolean(),
  priority: z.int().min(1).max(99),
  model: z.string(),
});
export type AdminProviderSetting = z.infer<typeof ProviderSettingSchema>;

/** The settings, lowest priority number first, and the models each service can be set to. */
export const AdminProvidersSchema = z.object({
  providers: z.array(ProviderSettingSchema),
  models: z.record(ProviderIdSchema, z.array(z.string())),
});
export type AdminProviders = z.infer<typeof AdminProvidersSchema>;

/** All three services at once, so that the rules can be checked on the whole set. */
export const AdminProvidersUpdateSchema = z.strictObject({
  providers: z
    .array(ProviderSettingSchema.strict())
    .length(ProviderIdSchema.options.length)
    .refine((all) => new Set(all.map((s) => s.provider)).size === all.length, { error: 'Each service once' })
    .refine((all) => new Set(all.map((s) => s.priority)).size === all.length, { error: 'Priorities must differ' })
    .refine((all) => all.some((s) => s.enabled), { error: 'At least one service must stay on' }),
});
export type AdminProvidersUpdate = z.infer<typeof AdminProvidersUpdateSchema>;

const count = z.int().nonnegative();

export const ProviderStatsSchema = z.object({
  provider: z.string(),
  calls: count,
  /** Calls by outcome; only the outcomes that happened. */
  outcomes: z.record(z.string(), count),
  /** Of successful calls; null without one. */
  p50Ms: z.number().nullable(),
  p95Ms: z.number().nullable(),
  inputTokens: count,
  cachedTokens: count,
  outputTokens: count,
  /** Requests left in today's own budget; null = unlimited. */
  remainingToday: z.int().nullable(),
});
export type ProviderStats = z.infer<typeof ProviderStatsSchema>;

/** The last 24 hours. */
export const AdminStatsSchema = z.object({
  providers: z.array(ProviderStatsSchema),
  /** Requests that reached a second service. */
  fallbackRequests: count,
});
export type AdminStats = z.infer<typeof AdminStatsSchema>;

export const CALLS_LIMIT = { default: 50, max: 200 };

export const AdminCallSchema = z.object({
  createdAt: z.iso.datetime(),
  requestId: z.string(),
  kind: z.string(),
  provider: z.string(),
  model: z.string(),
  attempt: count,
  outcome: z.string(),
  httpStatus: z.int().nullable(),
  latencyMs: count,
  ttftMs: z.int().nullable(),
  inputTokens: z.int().nullable(),
  cachedTokens: z.int().nullable(),
  outputTokens: z.int().nullable(),
});
export type AdminCall = z.infer<typeof AdminCallSchema>;

export const AdminCallsSchema = z.object({ calls: z.array(AdminCallSchema) });
export type AdminCalls = z.infer<typeof AdminCallsSchema>;

export const PromptKindSchema = z.enum(['review', 'chat']);

export const PromptVersionSchema = z.object({
  version: z.int().positive(),
  body: z.string(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type PromptVersion = z.infer<typeof PromptVersionSchema>;

/** Every version of one kind of prompt, newest first. */
export const AdminPromptsSchema = z.object({ versions: z.array(PromptVersionSchema) });
export type AdminPrompts = z.infer<typeof AdminPromptsSchema>;

/** The length rule for a prompt has its own message, so this limit only keeps the request small. */
export const SavePromptSchema = z.strictObject({
  body: z
    .string()
    .max(20_000)
    // Postgres cannot store a NUL character in text.
    .refine((body) => !body.includes('\u0000'), { error: 'No NUL characters' }),
});
export type SavePrompt = z.infer<typeof SavePromptSchema>;
export type PromptKind = z.infer<typeof PromptKindSchema>;
