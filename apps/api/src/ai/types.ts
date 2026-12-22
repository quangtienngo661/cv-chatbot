import type { ProviderId, Usage } from '@cvf/shared';
import type { ChatMessage } from '../prompts/assemble.js';

/** What one attempt at a provider ended as; stored in telemetry. */
export type AttemptOutcome =
  | 'ok'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'server_error'
  | 'timeout'
  | 'auth_error'
  | 'invalid_output'
  | 'injection_suspected'
  | 'aborted'
  | 'interrupted';

export type ProviderErrorKind =
  | 'rate_limited'
  | 'quota_exhausted'
  | 'server_error'
  | 'timeout'
  | 'auth_error'
  | 'invalid_output'
  | 'unavailable'
  | 'bad_request'
  | 'aborted';

/** Carries the kind and status only, never the provider's message: that can quote the CV. */
export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    readonly httpStatus?: number,
    readonly retryAfterMs?: number,
  ) {
    super(kind);
    this.name = 'ProviderError';
  }
}

export interface CompletionRequest {
  model: string;
  messages: ChatMessage[];
  maxCompletionTokens: number;
  reasoningEffort: 'low' | null;
  json: boolean;
}

export type StreamChunk =
  | { type: 'reasoning' }
  | { type: 'content'; text: string }
  | { type: 'usage'; usage: Usage }
  /** truncated: the provider stopped at the output cap (finish_reason "length"). */
  | { type: 'end'; truncated: boolean };

export interface ProviderAdapter {
  id: ProviderId;
  complete(r: CompletionRequest, s: AbortSignal): Promise<{ text: string; usage: Usage; truncated: boolean }>;
  stream(r: CompletionRequest, s: AbortSignal): AsyncIterable<StreamChunk>;
}
