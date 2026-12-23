import { ProviderIdSchema, type ProviderId, type RuntimeLimits } from '@cvf/shared';
import { z } from 'zod';
import { TUNING, type ProviderLimits } from './tuning.js';

export const ENV = Symbol('ENV');
export const AI_LIMITS = Symbol('AI_LIMITS');

const EnvSchema = z
  .object({
    NODE_ENV: z.string().default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
    PROXY_SHARED_SECRET: z.string().min(16),
    WEB_ORIGIN: z.url(),
    AI_STUB: z.literal('1').optional(),
    /** Pause between the stub's words. Tests set 0. */
    AI_STUB_DELAY_MS: z.coerce.number().int().min(0).max(1000).optional(),
    GROQ_API_KEY: z.string().optional(),
    CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
    CLOUDFLARE_API_TOKEN: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    DATABASE_URL: z.string().optional(),
    ADMIN_EMAIL: z.string().optional(),
    ADMIN_PASSWORD_HASH: z.string().startsWith('$argon2id$').optional(),
    SESSION_SECRET: z.string().min(16).optional(),
  })
  .refine((env) => !(env.AI_STUB && env.NODE_ENV === 'production'), {
    path: ['AI_STUB'],
    error: 'AI_STUB is for tests and local development only',
  });

export type Env = z.infer<typeof EnvSchema>;

export interface AiLimits {
  providers: Record<ProviderId, ProviderLimits>;
  runtime: RuntimeLimits;
}

export interface AppConfig {
  env: Env;
  limits: AiLimits;
}

const withoutEmpty = (source: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value !== ''));

/** The error message carries variable names and fixed text only, never a value. */
export function loadEnv(source: NodeJS.ProcessEnv): Env {
  const result = EnvSchema.safeParse(withoutEmpty(source));
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) =>
    issue.code === 'custom' ? issue.message : `${issue.path.join('.')} is missing or invalid`,
  );
  throw new Error(`Invalid environment: ${problems.join('; ')}`);
}

export function configuredProviders(env: Env): Set<ProviderId> {
  if (env.AI_STUB) return new Set(ProviderIdSchema.options);
  const ready: Record<ProviderId, boolean> = {
    groq: Boolean(env.GROQ_API_KEY),
    cloudflare: Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN),
    gemini: Boolean(env.GEMINI_API_KEY),
  };
  return new Set(ProviderIdSchema.options.filter((id) => ready[id]));
}

function integer(source: NodeJS.ProcessEnv, name: string, min: number, max: number, fallback: number): number {
  const raw = source[name];
  if (raw === undefined || raw === '') return fallback;
  const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!(value >= min && value <= max)) throw new Error(`Invalid environment: ${name} must be ${min} to ${max}`);
  return value;
}

function dailyRequests(source: NodeJS.ProcessEnv, name: string, fallback: number | null): number | null {
  const raw = source[name];
  if (raw === undefined || raw === '') return fallback;
  if (raw === 'unlimited') return null;
  return integer(source, name, 1, Number.MAX_SAFE_INTEGER, 0);
}

/** Limits that a paid plan would raise, so that an upgrade needs no code change (spec §6.7). */
export function loadAiLimits(source: NodeJS.ProcessEnv, configured: ReadonlySet<ProviderId>): AiLimits {
  const providers = {} as Record<ProviderId, ProviderLimits>;
  for (const id of ProviderIdSchema.options) {
    const prefix = id.toUpperCase();
    const defaults = TUNING.providerLimits[id];
    providers[id] = {
      maxOutputTokens: integer(source, `${prefix}_MAX_OUTPUT_TOKENS`, 300, 16_000, defaults.maxOutputTokens),
      maxInputTokens: integer(source, `${prefix}_MAX_INPUT_TOKENS`, 2000, 200_000, defaults.maxInputTokens),
      dailyRequests: dailyRequests(source, `${prefix}_DAILY_REQUESTS`, defaults.dailyRequests),
    };
  }
  const { maxCvTokens, maxHistoryPairs } = TUNING.runtimeLimits;
  const runtime: RuntimeLimits = {
    maxCvTokens: integer(source, 'CV_MAX_TOKENS', 500, 20_000, maxCvTokens),
    maxHistoryPairs: integer(source, 'CHAT_HISTORY_PAIRS', 1, 10, maxHistoryPairs),
  };

  // 2000 tokens is the room the system prompt, the review and the question need next to the CV.
  const largest = Math.max(...[...configured].map((id) => providers[id].maxInputTokens));
  if (configured.size > 0 && runtime.maxCvTokens + 2000 > largest) {
    throw new Error(
      'Invalid environment: CV_MAX_TOKENS + 2000 exceeds every MAX_INPUT_TOKENS of a configured provider ' +
        '(raise <PROVIDER>_MAX_INPUT_TOKENS or lower CV_MAX_TOKENS)',
    );
  }
  return { providers, runtime };
}

export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
  const env = loadEnv(source);
  return { env, limits: loadAiLimits(source, configuredProviders(env)) };
}
