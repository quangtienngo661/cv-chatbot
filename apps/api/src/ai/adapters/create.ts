import { ProviderIdSchema, type ProviderId } from '@cvf/shared';
import { configuredProviders, type Env } from '../../config/env.js';
import type { ProviderAdapter } from '../types.js';
import { OpenAiCompatibleAdapter, type OpenAiCompatibleOptions } from './openai-compatible.js';
import { StubAdapter } from './stub.js';

interface Credentials {
  apiKey: string;
  /** Cloudflare only: part of its address. */
  accountId?: string;
}

type Endpoint = Pick<OpenAiCompatibleOptions, 'baseURL' | 'maxTokensParam'>;

const ENDPOINTS: Record<ProviderId, (c: Credentials) => Endpoint> = {
  groq: () => ({ baseURL: 'https://api.groq.com/openai/v1', maxTokensParam: 'max_completion_tokens' }),
  // Cloudflare's model page documents max_tokens (default 256), not max_completion_tokens.
  cloudflare: (c) => ({
    baseURL: `https://api.cloudflare.com/client/v4/accounts/${c.accountId}/ai/v1`,
    maxTokensParam: 'max_tokens',
  }),
  gemini: () => ({
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    maxTokensParam: 'max_completion_tokens',
  }),
};

export function createAdapter(id: ProviderId, credentials: Credentials, fetchImpl?: typeof fetch): ProviderAdapter {
  return new OpenAiCompatibleAdapter({
    id,
    apiKey: credentials.apiKey,
    fetch: fetchImpl,
    ...ENDPOINTS[id](credentials),
  });
}

/** One adapter per configured provider; with AI_STUB=1, a stub for each of the three. */
export function createAdapters(env: Env): Map<ProviderId, ProviderAdapter> {
  const configured = configuredProviders(env);
  const credentials: Record<ProviderId, Credentials> = {
    groq: { apiKey: env.GROQ_API_KEY ?? '' },
    cloudflare: { apiKey: env.CLOUDFLARE_API_TOKEN ?? '', accountId: env.CLOUDFLARE_ACCOUNT_ID },
    gemini: { apiKey: env.GEMINI_API_KEY ?? '' },
  };
  return new Map(
    ProviderIdSchema.options
      .filter((id) => configured.has(id))
      .map((id) => [
        id,
        env.AI_STUB ? new StubAdapter(id, { chunkDelayMs: env.AI_STUB_DELAY_MS }) : createAdapter(id, credentials[id]),
      ]),
  );
}
