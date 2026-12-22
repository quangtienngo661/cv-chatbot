import { ProviderError } from '../types.js';
import { decide, nextUtcMidnight } from './policy.js';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const on = (error: ProviderError, retriesUsed = 0, random = () => 0.5) => decide(error, retriesUsed, NOW, random);
const rateLimited = (retryAfterMs?: number) => new ProviderError('rate_limited', 429, retryAfterMs);

describe('decide', () => {
  it('waits out a short rate limit once', () => {
    expect(on(rateLimited(5000))).toEqual({ action: 'retry', delayMs: 5000 });
  });

  it('moves on from a longer rate limit and blocks the provider until it ends', () => {
    expect(on(rateLimited(5001))).toEqual({ action: 'next', block: { reason: 'rate_limit', until: NOW + 5001 } });
  });

  it('blocks for a minute when the provider names no time, or for the named time after a retry', () => {
    expect(on(rateLimited())).toEqual({ action: 'next', block: { reason: 'rate_limit', until: NOW + 60_000 } });
    expect(on(rateLimited(), 1)).toEqual({ action: 'next', block: { reason: 'rate_limit', until: NOW + 60_000 } });
    expect(on(rateLimited(3000), 1)).toEqual({ action: 'next', block: { reason: 'rate_limit', until: NOW + 3000 } });
  });

  it('blocks a spent daily quota until midnight UTC', () => {
    expect(on(new ProviderError('quota_exhausted', 429))).toEqual({
      action: 'next',
      block: { reason: 'quota', until: Date.parse('2026-12-25T00:00:00Z') },
    });
    expect(nextUtcMidnight(Date.parse('2026-12-24T23:59:59Z'))).toBe(Date.parse('2026-12-25T00:00:00Z'));
    expect(nextUtcMidnight(Date.parse('2026-12-25T00:00:00Z'))).toBe(Date.parse('2026-12-26T00:00:00Z'));
  });

  it('retries a server error once, after about a second', () => {
    expect(on(new ProviderError('server_error', 503), 0, () => 0)).toEqual({ action: 'retry', delayMs: 1000 });
    expect(on(new ProviderError('server_error', 503), 0, () => 0.5)).toEqual({ action: 'retry', delayMs: 1125 });
    expect(on(new ProviderError('server_error', 503), 1)).toEqual({ action: 'next' });
  });

  it.each(['timeout', 'auth_error', 'unavailable', 'invalid_output'] as const)('moves on from %s', (kind) => {
    expect(on(new ProviderError(kind))).toEqual({ action: 'next' });
  });

  it.each(['bad_request', 'aborted'] as const)('stops on %s', (kind) => {
    expect(on(new ProviderError(kind))).toEqual({ action: 'stop' });
  });
});
