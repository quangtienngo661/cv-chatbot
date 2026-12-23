import type { ProviderId } from '@cvf/shared';
import type { AttemptOutcome } from '../types.js';
import { finalError } from './final-error.js';
import type { Block } from './policy.js';

const NOW = 1_000_000;
const both: ProviderId[] = ['groq', 'cloudflare'];
const rate = (ms: number): Block => ({ reason: 'rate_limit', until: NOW + ms });
const quota = (ms: number): Block => ({ reason: 'quota', until: NOW + ms });

function error(o: {
  chain?: ProviderId[];
  blocked?: [ProviderId, Block][];
  attempts?: AttemptOutcome[];
  deadlineHit?: boolean;
}) {
  const e = finalError({
    chain: o.chain ?? both,
    blocked: new Map(o.blocked ?? []),
    attempts: o.attempts ?? [],
    deadlineHit: o.deadlineHit ?? false,
    now: NOW,
  });
  return [e.code, e.retryAfterSeconds];
}

describe('finalError', () => {
  it('asks for a new notice when no consented provider is left', () => {
    expect(error({ chain: [], deadlineHit: true })).toEqual(['NOTICE_CHANGED', undefined]);
  });

  it('reports the deadline before anything else', () => {
    expect(error({ deadlineHit: true, attempts: ['server_error'] })).toEqual(['TIMEOUT', undefined]);
  });

  it('reports a spent quota only when every provider is blocked for it', () => {
    expect(
      error({
        blocked: [
          ['groq', quota(90_500)],
          ['cloudflare', quota(200_000)],
        ],
      }),
    ).toEqual(['QUOTA_EXHAUSTED', 91]);
    expect(
      error({
        blocked: [
          ['groq', rate(2000)],
          ['cloudflare', quota(200_000)],
        ],
      }),
    ).toEqual(['RATE_LIMITED', 2]);
  });

  it('reports a rate limit when every provider is blocked', () => {
    const blocked: [ProviderId, Block][] = [
      ['groq', rate(30_000)],
      ['cloudflare', rate(20_000)],
    ];
    expect(error({ blocked, attempts: ['rate_limited', 'rate_limited'] })).toEqual(['RATE_LIMITED', 20]);
  });

  it('names the single cause when every attempt failed the same way', () => {
    expect(error({ attempts: ['timeout', 'timeout'] })).toEqual(['TIMEOUT', undefined]);
    expect(error({ attempts: ['invalid_output', 'invalid_output'] })).toEqual(['INVALID_OUTPUT', undefined]);
    expect(error({ attempts: ['injection_suspected'] })).toEqual(['INJECTION_SUSPECTED', undefined]);
  });

  it('otherwise says that all providers failed, with a wait when one is blocked', () => {
    expect(error({ attempts: ['timeout', 'server_error'] })).toEqual(['ALL_PROVIDERS_FAILED', undefined]);
    expect(error({ attempts: [] })).toEqual(['ALL_PROVIDERS_FAILED', undefined]);
    expect(error({ blocked: [['groq', rate(1500)]], attempts: ['rate_limited', 'server_error'] })).toEqual([
      'ALL_PROVIDERS_FAILED',
      2,
    ]);
  });

  it('gives no wait when the only block is a spent quota and another provider can be tried', () => {
    expect(error({ blocked: [['groq', quota(50_000_000)]], attempts: ['server_error'] })).toEqual([
      'ALL_PROVIDERS_FAILED',
      undefined,
    ]);
  });

  it('ignores blocks of providers outside the chain', () => {
    expect(error({ chain: ['groq'], blocked: [['cloudflare', rate(5000)]], attempts: ['server_error'] })).toEqual([
      'ALL_PROVIDERS_FAILED',
      undefined,
    ]);
  });
});
