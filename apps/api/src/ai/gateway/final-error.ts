import type { ErrorCode, ProviderId } from '@cvf/shared';
import { ApiError } from '../../common/api-error.js';
import type { AttemptOutcome } from '../types.js';
import type { Block } from './policy.js';

/** The error to show when no provider gave an answer. */
export function finalError(i: {
  chain: ProviderId[];
  /** State after the attempts: cooldowns and spent daily budgets. */
  blocked: ReadonlyMap<ProviderId, Block>;
  attempts: AttemptOutcome[];
  deadlineHit: boolean;
  now: number;
}): ApiError {
  const blocks = i.chain.flatMap((id) => i.blocked.get(id) ?? []);
  const allBlocked = blocks.length === i.chain.length;
  const all = (outcome: AttemptOutcome) => i.attempts.length > 0 && i.attempts.every((a) => a === outcome);

  const code: ErrorCode = (() => {
    if (i.chain.length === 0) return 'NOTICE_CHANGED';
    if (i.deadlineHit) return 'TIMEOUT';
    if (allBlocked) return blocks.every((b) => b.reason === 'quota') ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED';
    if (all('timeout')) return 'TIMEOUT';
    if (all('invalid_output')) return 'INVALID_OUTPUT';
    if (all('injection_suspected')) return 'INJECTION_SUSPECTED';
    return 'ALL_PROVIDERS_FAILED';
  })();

  // While a provider is still open, a quota block says nothing about when to try again: its end is up to a day away.
  const waits = allBlocked ? blocks : blocks.filter((b) => b.reason === 'rate_limit');
  const earliest = Math.min(...waits.map((b) => b.until));
  return new ApiError(code, waits.length > 0 ? Math.ceil((earliest - i.now) / 1000) : undefined);
}
