import type { ProviderId } from '@cvf/shared';
import { vi } from 'vitest';
import type { ApiError } from '../../common/api-error.js';
import { loadAiLimits, type AiLimits } from '../../config/env.js';
import { DEFAULT_SETTINGS } from '../../provider-settings/settings-source.js';
import { MemoryTelemetrySink } from '../../telemetry/telemetry-sink.js';
import { ProviderError, type CompletionRequest, type ProviderAdapter, type StreamChunk } from '../types.js';
import { Cooldowns } from './cooldowns.js';
import { DailyBudget } from './daily-budget.js';
import { Gateway, type GatewayInput } from './gateway.js';
import type { ProviderSetting } from './provider-chain.js';

/** What one call to a fake provider does. The last step repeats. */
export type Step =
  | { reply: string; truncated?: boolean }
  | { error: ProviderError; afterMs?: number }
  | { hang: true }
  | { stream: (StreamChunk | { waitMs: number } | { fail: ProviderError })[] };

export const content = (text: string): StreamChunk => ({ type: 'content', text });
export const reasoning: StreamChunk = { type: 'reasoning' };
export const end = (truncated = false): StreamChunk => ({ type: 'end', truncated });
export const USAGE = { inputTokens: 11, cachedTokens: 2, outputTokens: 7 };
export const usage: StreamChunk = { type: 'usage', usage: USAGE };

const wait = (ms: number | null, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const fail = () => reject(new ProviderError('aborted'));
    if (signal.aborted) return fail();
    signal.addEventListener('abort', fail, { once: true });
    if (ms !== null) setTimeout(resolve, ms);
  });

export class FakeAdapter implements ProviderAdapter {
  readonly calls: { request: CompletionRequest; signal: AbortSignal; at: number }[] = [];

  constructor(
    readonly id: ProviderId,
    private readonly steps: Step[],
  ) {}

  private next(request: CompletionRequest, signal: AbortSignal): Step {
    this.calls.push({ request, signal, at: Date.now() });
    const step = this.steps[Math.min(this.calls.length, this.steps.length) - 1];
    if (!step) throw new Error(`no step for ${this.id}`);
    return step;
  }

  async complete(request: CompletionRequest, signal: AbortSignal) {
    const step = this.next(request, signal);
    if ('hang' in step) await wait(null, signal);
    if ('error' in step) {
      if (step.afterMs) await wait(step.afterMs, signal);
      throw step.error;
    }
    if (!('reply' in step)) throw new Error('not a review step');
    return { text: step.reply, usage: USAGE, truncated: step.truncated ?? false };
  }

  async *stream(request: CompletionRequest, signal: AbortSignal): AsyncGenerator<StreamChunk> {
    const step = this.next(request, signal);
    if ('hang' in step) await wait(null, signal);
    if ('error' in step) {
      if (step.afterMs) await wait(step.afterMs, signal);
      throw step.error;
    }
    if (!('stream' in step)) throw new Error('not a chat step');
    for (const item of step.stream) {
      if ('waitMs' in item) await wait(item.waitMs, signal);
      else if ('fail' in item) throw item.fail;
      else {
        if (signal.aborted) throw new ProviderError('aborted');
        yield item;
      }
    }
  }
}

export const CANARY = 'ref-canary';

export function setup(
  o: {
    groq?: Step[];
    cloudflare?: Step[];
    env?: Record<string, string>;
    settings?: ProviderSetting[];
  } = {},
) {
  const groq = new FakeAdapter('groq', o.groq ?? []);
  const cloudflare = new FakeAdapter('cloudflare', o.cloudflare ?? []);
  const telemetry = new MemoryTelemetrySink();
  const limits: AiLimits = loadAiLimits(o.env ?? {}, new Set());
  const daily = Object.fromEntries(Object.entries(limits.providers).map(([id, l]) => [id, l.dailyRequests])) as Record<
    ProviderId,
    number | null
  >;
  const gateway = new Gateway(
    new Map<ProviderId, ProviderAdapter>([
      ['groq', groq],
      ['cloudflare', cloudflare],
    ]),
    { get: async () => o.settings ?? DEFAULT_SETTINGS },
    new Cooldowns(),
    new DailyBudget(daily),
    telemetry,
    limits,
  );
  return { gateway, groq, cloudflare, telemetry, outcomes: () => telemetry.rows.map((r) => r.outcome) };
}

export const input = (o: Partial<GatewayInput> = {}): GatewayInput => ({
  requestId: '6f1f5c0e-0d7a-4b7e-9a53-3f3f2f6a9d10',
  consented: ['groq', 'cloudflare'],
  signal: new AbortController().signal,
  buildPrompt: () => ({
    messages: [
      { role: 'system', content: `rules ${CANARY}` },
      { role: 'user', content: 'data' },
    ],
    canary: CANARY,
    promptVersionId: 'v1',
  }),
  ...o,
});

/** Runs the promise to its end under fake timers and reports how long it took. */
export async function settle<T>(promise: Promise<T>) {
  const start = Date.now();
  let done = false;
  const result = promise
    .then(
      (value) => ({ value, error: undefined }),
      (error: ApiError) => ({ value: undefined, error }),
    )
    .finally(() => (done = true));
  while (!done) await vi.advanceTimersByTimeAsync(100);
  return { ...(await result), ms: Date.now() - start };
}
