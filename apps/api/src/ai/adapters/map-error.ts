import type { ProviderId } from '@cvf/shared';
import { APIConnectionTimeoutError, APIError, APIUserAbortError } from 'openai';
import { log } from '../../common/logger.js';
import { ProviderError, type ProviderErrorKind } from '../types.js';

/** Seconds only: a date would not be worth parsing for a wait we cap anyway. */
function retryAfterMs(headers: Headers | undefined): number | undefined {
  const raw = headers?.get('retry-after');
  return raw && /^\d+(\.\d+)?$/.test(raw) ? Number(raw) * 1000 : undefined;
}

/**
 * Turns anything a provider call can throw into a kind and a status. The message is read here and dropped:
 * providers echo parts of the request, and the request holds the CV.
 */
export function mapProviderError(e: unknown, id: ProviderId): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof APIUserAbortError || (e as Error | null)?.name === 'AbortError') return new ProviderError('aborted');
  if (e instanceof APIConnectionTimeoutError) return new ProviderError('timeout');
  // A lost connection, a broken stream, or an error event inside a stream.
  if (!(e instanceof APIError) || e.status === undefined) return new ProviderError('server_error');

  const status: number = e.status;
  const fail = (kind: ProviderErrorKind) => new ProviderError(kind, status);
  const detail = `${String(e.code ?? '')} ${e.message}`;

  if (id === 'cloudflare' && status === 429 && (String(e.code) === '3036' || /daily free allocation/i.test(detail))) {
    return fail('quota_exhausted');
  }
  // An unknown model is a 400 there, not a 404.
  if (id === 'cloudflare' && status === 400 && String(e.code) === '5007') {
    log.warn('provider_unavailable', { provider: id, status });
    return fail('unavailable');
  }
  if (status === 429 || status === 498) {
    return new ProviderError('rate_limited', status, retryAfterMs(e.headers as Headers | undefined));
  }
  if (status === 401 || status === 403) return fail('auth_error');
  if (status === 408) return fail('timeout');
  if (status >= 500) return fail('server_error');
  if (status === 400) return fail(/json|schema/i.test(detail) ? 'invalid_output' : 'bad_request');
  // 404 or 410 (retired model), 413, 422: this provider can't serve the request.
  log.warn('provider_unavailable', { provider: id, status });
  return fail('unavailable');
}
