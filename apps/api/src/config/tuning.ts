import type { ProviderId, RuntimeLimits } from '@cvf/shared';

export interface ProviderLimits {
  maxOutputTokens: number;
  maxInputTokens: number;
  /** null = unlimited: only the provider's own refusal stops the requests. */
  dailyRequests: number | null;
}

/**
 * Every value that depends on a smoke test (spec §17) has its default here. The provider and runtime limits
 * can also be changed through environment variables, see env.ts.
 */
export const TUNING = {
  review: {
    attemptTimeoutMs: { groq: 20_000, cloudflare: 20_000, gemini: 20_000 },
    requestTimeoutMs: 60_000,
  },
  chat: { firstActivityMs: 15_000, maxGapMs: 20_000, assistantHistoryChars: 1200, historyReserveTokens: 800 },
  ssePingMs: 10_000,
  retry: { shortRetryAfterMs: 5000, serverErrorDelayMs: 1000, jitterMs: 250, defaultCooldownMs: 60_000 },
  // Defaults for the free plans. Daily: 90 % of the known caps, to be confirmed in smoke test S5.
  providerLimits: {
    groq: { maxOutputTokens: 1500, maxInputTokens: 5000, dailyRequests: 90 },
    cloudflare: { maxOutputTokens: 1500, maxInputTokens: 5000, dailyRequests: 59 },
    gemini: { maxOutputTokens: 1500, maxInputTokens: 5000, dailyRequests: 20 },
  } as Record<ProviderId, ProviderLimits>,
  runtimeLimits: { maxCvTokens: 3000, maxHistoryPairs: 4 } as RuntimeLimits,
  reasoningEffort: { groq: 'low', cloudflare: 'low', gemini: null } as Record<ProviderId, 'low' | null>,
  /** Low, because the provider's default of 1 made the model embellish CVs in some runs and not in others. */
  temperature: 0.2 as number,
  groqStrictSchema: true as boolean,
};
