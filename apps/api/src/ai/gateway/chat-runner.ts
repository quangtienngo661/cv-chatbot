import type { ChatEvent, ProviderId, Usage } from '@cvf/shared';
import { Injectable } from '@nestjs/common';
import { ApiError } from '../../common/api-error.js';
import { TUNING } from '../../config/tuning.js';
import { ProviderError } from '../types.js';
import { CanaryHoldback } from './canary.js';
import {
  completionRequest,
  Gateway,
  outcomeOf,
  type AttemptDetail,
  type Candidate,
  type FinishAttempt,
  type GatewayInput,
  type GatewayRun,
} from './gateway.js';
import { pause, withDeadline } from './timeouts.js';

export type ChatRunnerEvent =
  Extract<ChatEvent, { event: 'delta' | 'done' }> | { event: 'meta'; provider: ProviderId; model: string };

/** 'answered', or the delay before retrying the same provider, or null to try the next one. */
type AttemptResult = 'answered' | number | null;

@Injectable()
export class ChatRunner {
  constructor(private readonly gateway: Gateway) {}

  /** Failures are thrown as ApiError. After the first delta the provider is never switched. */
  async *run(input: GatewayInput): AsyncGenerator<ChatRunnerEvent> {
    const run = await this.gateway.open('chat', input);
    for (const candidate of run.candidates) {
      for (let retries = 0; ; retries++) {
        const finish = run.start(candidate);
        if (!finish) break;
        const result = yield* this.attempt(run, candidate, finish, input.signal, retries);
        if (result === 'answered') return;
        if (result === null) break;
        await pause(result, input.signal);
      }
    }
    throw run.failure(false);
  }

  private async *attempt(
    run: GatewayRun,
    candidate: Candidate,
    finish: FinishAttempt,
    caller: AbortSignal,
    retries: number,
  ): AsyncGenerator<ChatRunnerEvent, AttemptResult> {
    const { adapter, prompt, setting } = candidate;
    const startedAt = Date.now();
    const deadline = withDeadline(TUNING.chat.firstActivityMs, caller);
    const holdback = new CanaryHoldback(prompt.canary);
    let usage: Usage | undefined;
    let ttftMs: number | null = null;
    let recorded = false;
    const record = (outcome: Parameters<FinishAttempt>[0], detail: AttemptDetail = {}) => {
      recorded = true;
      finish(outcome, { usage, ttftMs, ...detail });
    };
    /** Sends text to the client; the first time, says which provider it comes from. */
    function* emit(text: string): Generator<ChatRunnerEvent> {
      if (!text) return;
      if (ttftMs === null) {
        ttftMs = Date.now() - startedAt;
        yield { event: 'meta', provider: setting.provider, model: setting.model };
      }
      yield { event: 'delta', text };
    }

    try {
      let answered = false;
      let truncated: boolean | null = null;
      for await (const chunk of adapter.stream(completionRequest(candidate, prompt.messages, false), deadline.signal)) {
        // Reasoning counts as activity too.
        deadline.restart(TUNING.chat.maxGapMs);
        if (chunk.type === 'content') {
          answered ||= chunk.text !== '';
          const { safe, hit } = holdback.push(chunk.text);
          if (hit) {
            record('injection_suspected');
            throw new ApiError('INJECTION_SUSPECTED');
          }
          yield* emit(safe);
        } else if (chunk.type === 'usage') {
          usage = chunk.usage;
        } else if (chunk.type === 'end') {
          truncated = chunk.truncated;
        }
      }
      if (truncated === null) throw new ProviderError('server_error');
      if (!answered) throw new ProviderError('invalid_output');
      yield* emit(holdback.flush());
      record('ok');
      const none = { inputTokens: null, cachedTokens: null, outputTokens: null };
      yield { event: 'done', usage: usage ?? none, truncated };
      return 'answered';
    } catch (thrown) {
      if (thrown instanceof ApiError) throw thrown;
      const error = run.classify(candidate, thrown, deadline.expired);
      if (ttftMs !== null && error.kind !== 'aborted') {
        record('interrupted', { httpStatus: error.httpStatus });
        throw new ApiError('STREAM_INTERRUPTED');
      }
      record(outcomeOf(error.kind), { httpStatus: error.httpStatus });
      return run.afterFailure(candidate, error, retries);
    } finally {
      deadline.clear();
      // The consumer stopped reading before the answer ended.
      if (!recorded) record('aborted');
    }
  }
}
