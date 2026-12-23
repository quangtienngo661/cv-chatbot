import type { ProviderId, Usage } from '@cvf/shared';
import OpenAI from 'openai';
import { TUNING } from '../../config/tuning.js';
import { REVIEW_PROVIDER_SCHEMA } from '../provider-schema.js';
import { ProviderError, type CompletionRequest, type ProviderAdapter, type StreamChunk } from '../types.js';
import { mapProviderError } from './map-error.js';

export interface OpenAiCompatibleOptions {
  id: ProviderId;
  baseURL: string;
  apiKey: string;
  maxTokensParam: 'max_completion_tokens' | 'max_tokens';
  fetch?: typeof fetch;
}

type ErrorEnvelope = { error?: unknown; errors?: { code?: unknown; message?: unknown }[] } | null;

/** Cloudflare's own error body is {errors: [...]}, which the SDK would drop, and with it the quota code. */
function keepErrorDetail(base: typeof fetch): typeof fetch {
  return async (url, init) => {
    const res = await base(url, init);
    if (res.ok) return res;
    const body = (await res
      .clone()
      .json()
      .catch(() => null)) as ErrorEnvelope;
    const first = body?.errors?.[0];
    if (body?.error || !first) return res;
    const error = { code: first.code, message: first.message };
    return new Response(JSON.stringify({ error }), { status: res.status, headers: res.headers });
  };
}

const toUsage = (u: OpenAI.CompletionUsage | null | undefined): Usage => ({
  inputTokens: u?.prompt_tokens ?? null,
  cachedTokens: u?.prompt_tokens_details?.cached_tokens ?? null,
  outputTokens: u?.completion_tokens ?? null,
});

/** The SDK is used as an HTTP client only: retries, timeouts and fallback are the gateway's. */
export class OpenAiCompatibleAdapter implements ProviderAdapter {
  readonly id: ProviderId;
  private readonly client: OpenAI;
  private readonly maxTokensParam: OpenAiCompatibleOptions['maxTokensParam'];

  constructor(o: OpenAiCompatibleOptions) {
    this.id = o.id;
    this.maxTokensParam = o.maxTokensParam;
    this.client = new OpenAI({
      baseURL: o.baseURL,
      apiKey: o.apiKey,
      fetch: keepErrorDetail(o.fetch ?? fetch),
      maxRetries: 0,
      // Without these the SDK reads OPENAI_* variables; OPENAI_LOG=debug would log requests, CV included.
      logLevel: 'off',
      organization: null,
      project: null,
      adminAPIKey: null,
      webhookSecret: null,
    });
  }

  private params(r: CompletionRequest): OpenAI.Chat.ChatCompletionCreateParamsNonStreaming {
    const params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming = {
      model: r.model,
      messages: r.messages,
      temperature: TUNING.temperature,
      [this.maxTokensParam]: r.maxCompletionTokens,
    };
    if (r.reasoningEffort) params.reasoning_effort = r.reasoningEffort;
    // Cloudflare's JSON mode does not list gpt-oss, so only Groq gets a response format.
    if (r.json && this.id === 'groq') {
      params.response_format = TUNING.groqStrictSchema
        ? { type: 'json_schema', json_schema: { name: 'review', strict: true, schema: REVIEW_PROVIDER_SCHEMA } }
        : { type: 'json_object' };
    }
    return params;
  }

  private fail(error: unknown, signal: AbortSignal): ProviderError {
    return signal.aborted ? new ProviderError('aborted') : mapProviderError(error, this.id);
  }

  async complete(r: CompletionRequest, signal: AbortSignal) {
    try {
      const completion = await this.client.chat.completions.create(this.params(r), { signal });
      const choice = completion.choices?.[0];
      return {
        text: choice?.message?.content ?? '',
        usage: toUsage(completion.usage),
        truncated: choice?.finish_reason === 'length',
      };
    } catch (error) {
      throw this.fail(error, signal);
    }
  }

  async *stream(r: CompletionRequest, signal: AbortSignal): AsyncGenerator<StreamChunk> {
    let finished = false;
    let truncated = false;
    try {
      const stream = await this.client.chat.completions.create(
        { ...this.params(r), stream: true, stream_options: { include_usage: true } },
        { signal },
      );
      for await (const chunk of stream) {
        if (signal.aborted) break;
        const choice = chunk.choices?.[0];
        // Reasoning is reported as activity only; its text never leaves the adapter.
        const delta = choice?.delta as { content?: string | null; reasoning?: string; reasoning_content?: string };
        if (delta?.reasoning || delta?.reasoning_content) yield { type: 'reasoning' };
        if (delta?.content) yield { type: 'content', text: delta.content };
        if (choice?.finish_reason) {
          finished = true;
          truncated = choice.finish_reason === 'length';
        }
        if (chunk.usage) yield { type: 'usage', usage: toUsage(chunk.usage) };
      }
    } catch (error) {
      throw this.fail(error, signal);
    }
    // The SDK ends the loop quietly when the request is aborted or the connection closes early.
    if (signal.aborted) throw new ProviderError('aborted');
    if (!finished) throw new ProviderError('server_error');
    yield { type: 'end', truncated };
  }
}
