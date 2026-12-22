import { TUNING } from '../../config/tuning.js';
import type { ProviderError } from '../types.js';

/** A provider that must not be called until `until` (milliseconds since 1970). */
export interface Block {
  reason: 'rate_limit' | 'quota';
  until: number;
}

export type Decision = { action: 'retry'; delayMs: number } | { action: 'next'; block?: Block } | { action: 'stop' };

const DAY_MS = 86_400_000;

export const nextUtcMidnight = (now: number) => (Math.floor(now / DAY_MS) + 1) * DAY_MS;

/** What to do after a failed attempt (spec §6.3). */
export function decide(e: ProviderError, retriesUsed: number, now: number, random: () => number): Decision {
  const { retry } = TUNING;
  switch (e.kind) {
    case 'rate_limited': {
      if (retriesUsed === 0 && e.retryAfterMs !== undefined && e.retryAfterMs <= retry.shortRetryAfterMs) {
        return { action: 'retry', delayMs: e.retryAfterMs };
      }
      const until = now + (e.retryAfterMs ?? retry.defaultCooldownMs);
      return { action: 'next', block: { reason: 'rate_limit', until } };
    }
    case 'quota_exhausted':
      return { action: 'next', block: { reason: 'quota', until: nextUtcMidnight(now) } };
    case 'server_error':
      return retriesUsed === 0
        ? { action: 'retry', delayMs: retry.serverErrorDelayMs + random() * retry.jitterMs }
        : { action: 'next' };
    // A second full wait after a timeout would leave no time for the fallback.
    case 'timeout':
    case 'auth_error':
    case 'unavailable':
    case 'invalid_output':
      return { action: 'next' };
    case 'bad_request':
    case 'aborted':
      return { action: 'stop' };
  }
}
