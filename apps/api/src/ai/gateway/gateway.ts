import type { ProviderId, Usage } from '@cvf/shared';
import { ApiError } from '../../common/api-error.js';
import { log } from '../../common/logger.js';
import type { AiLimits } from '../../config/env.js';
import { TUNING, type ProviderLimits } from '../../config/tuning.js';
import type { AssembledPrompt, ChatMessage, PromptKind } from '../../prompts/assemble.js';
import type { SettingsSource } from '../../provider-settings/settings-source.js';
import type { TelemetrySink } from '../../telemetry/telemetry-sink.js';
import { mapProviderError } from '../adapters/map-error.js';
import {
  ProviderError,
  type AttemptOutcome,
  type CompletionRequest,
  type ProviderAdapter,
  type ProviderErrorKind,
} from '../types.js';
import type { Cooldowns } from './cooldowns.js';
import type { DailyBudget } from './daily-budget.js';
import { finalError } from './final-error.js';
import { decide, nextUtcMidnight, type Block } from './policy.js';
import { selectChain, type ProviderSetting } from './provider-chain.js';

export interface GatewayInput {
  requestId: string;
  consented: ProviderId[];
  signal: AbortSignal;
  /** null: the request does not fit a provider with this input limit. */
  buildPrompt(maxInputTokens: number): AssembledPrompt | null;
}

/** A provider this request can use, with the prompt built for its limits. */
export interface Candidate {
  setting: ProviderSetting;
  adapter: ProviderAdapter;
  limits: ProviderLimits;
  prompt: AssembledPrompt;
}

export interface AttemptDetail {
  usage?: Usage;
  httpStatus?: number;
  ttftMs?: number | null;
}

export type FinishAttempt = (outcome: AttemptOutcome, detail?: AttemptDetail) => void;

const NO_USAGE: Usage = { inputTokens: null, cachedTokens: null, outputTokens: null };

export const outcomeOf = (kind: ProviderErrorKind): AttemptOutcome =>
  kind === 'unavailable' || kind === 'bad_request' ? 'server_error' : kind;

export const completionRequest = (c: Candidate, messages: ChatMessage[], json: boolean): CompletionRequest => ({
  model: c.setting.model,
  messages,
  maxCompletionTokens: c.limits.maxOutputTokens,
  reasoningEffort: TUNING.reasoningEffort[c.setting.provider],
  json,
});

/** What reviews and chats share: which providers to try, what a failure means, and a record of every attempt. */
export class Gateway {
  constructor(
    readonly adapters: ReadonlyMap<ProviderId, ProviderAdapter>,
    readonly settings: SettingsSource,
    readonly cooldowns: Cooldowns,
    readonly budget: DailyBudget,
    readonly telemetry: TelemetrySink,
    readonly limits: AiLimits,
  ) {}

  async open(kind: PromptKind, input: GatewayInput): Promise<GatewayRun> {
    const chain = selectChain({
      settings: await this.settings.get(),
      configured: new Set(this.adapters.keys()),
      consented: input.consented,
    });
    const candidates = chain.flatMap((setting) => {
      const limits = this.limits.providers[setting.provider];
      const prompt = input.buildPrompt(limits.maxInputTokens);
      return prompt ? [{ setting, adapter: this.adapters.get(setting.provider)!, limits, prompt }] : [];
    });
    if (chain.length > 0 && candidates.length === 0) throw new ApiError('CV_TOO_LONG');
    return new GatewayRun(this, kind, input, candidates);
  }
}

/** One request on its way through the providers. */
export class GatewayRun {
  private readonly attempts: AttemptOutcome[] = [];
  private started = 0;

  constructor(
    private readonly gateway: Gateway,
    private readonly kind: PromptKind,
    private readonly input: GatewayInput,
    readonly candidates: Candidate[],
  ) {}

  /** Counts a request against the provider and returns how to record it; null when the provider is blocked. */
  start(c: Candidate): FinishAttempt | null {
    const { cooldowns, budget, telemetry } = this.gateway;
    const { provider, model } = c.setting;
    const startedAt = Date.now();
    if (cooldowns.get(provider, startedAt) || !budget.tryConsume(provider, startedAt)) return null;
    const attempt = ++this.started;
    return (outcome, detail = {}) => {
      this.attempts.push(outcome);
      telemetry.record({
        requestId: this.input.requestId,
        kind: this.kind,
        provider,
        model,
        promptVersionId: c.prompt.promptVersionId,
        attempt,
        outcome,
        httpStatus: detail.httpStatus ?? null,
        latencyMs: Date.now() - startedAt,
        ttftMs: detail.ttftMs ?? null,
        usage: detail.usage ?? NO_USAGE,
      });
    };
  }

  /** What an attempt really failed with: our own timer and the caller leaving both look like an abort. */
  classify(c: Candidate, error: unknown, expired: boolean): ProviderError {
    if (this.input.signal.aborted) return new ProviderError('aborted');
    if (expired) return new ProviderError('timeout');
    return mapProviderError(error, c.setting.provider);
  }

  /** The delay before retrying this provider, or null to move on. Throws when the request must stop. */
  afterFailure(c: Candidate, error: ProviderError, retries: number): number | null {
    const { provider } = c.setting;
    const fields = { provider, status: error.httpStatus ?? null };
    if (error.kind === 'auth_error') log.warn('provider_auth_failed', fields);

    const next = decide(error, retries, Date.now(), Math.random);
    if (next.action === 'retry') return next.delayMs;
    if (next.action === 'next') {
      if (next.block) this.gateway.cooldowns.set(provider, next.block);
      return null;
    }
    if (error.kind === 'bad_request') {
      log.error('provider_bad_request', fields);
      throw new ApiError('INTERNAL_ERROR');
    }
    throw error;
  }

  /** The error for a request that no provider answered. */
  failure(deadlineHit: boolean): ApiError {
    const { cooldowns, budget } = this.gateway;
    const now = Date.now();
    const blocked = new Map<ProviderId, Block>();
    for (const { setting } of this.candidates) {
      const id = setting.provider;
      const block =
        cooldowns.get(id, now) ??
        (budget.remaining(id, now) <= 0 ? { reason: 'quota' as const, until: nextUtcMidnight(now) } : null);
      if (block) blocked.set(id, block);
    }
    const chain = this.candidates.map((c) => c.setting.provider);
    return finalError({ chain, blocked, attempts: this.attempts, deadlineHit, now });
  }
}
