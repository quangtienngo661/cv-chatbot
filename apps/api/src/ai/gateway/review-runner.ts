import type { ProviderId, Review } from '@cvf/shared';
import { Injectable } from '@nestjs/common';
import { log } from '../../common/logger.js';
import { TUNING } from '../../config/tuning.js';
import { figureProblem, hideInventedFigures } from './figures.js';
import {
  completionRequest,
  Gateway,
  outcomeOf,
  type Candidate,
  type GatewayInput,
  type GatewayRun,
} from './gateway.js';
import { parseReview } from './parse-review.js';
import { pause, withDeadline } from './timeouts.js';

export interface ReviewInput extends GatewayInput {
  /** The figures in the rewritten bullets are checked against it. */
  cvText: string;
}

export interface ReviewResult {
  review: Review;
  provider: ProviderId;
  model: string;
}

@Injectable()
export class ReviewRunner {
  constructor(private readonly gateway: Gateway) {}

  async run(input: ReviewInput): Promise<ReviewResult> {
    const run = await this.gateway.open('review', input);
    const deadlineAt = Date.now() + TUNING.review.requestTimeoutMs;
    for (const candidate of run.candidates) {
      const result = await this.tryProvider(run, candidate, input, deadlineAt);
      if (result) return result;
      if (Date.now() >= deadlineAt) break;
    }
    throw run.failure(Date.now() >= deadlineAt);
  }

  /** The calls to one provider: the first, a retry after a failure, and a repair of a bad reply. */
  private async tryProvider(
    run: GatewayRun,
    candidate: Candidate,
    { signal: caller, cvText }: ReviewInput,
    deadlineAt: number,
  ): Promise<ReviewResult | null> {
    const { adapter, prompt, setting } = candidate;
    const { provider, model } = setting;
    let messages = prompt.messages;
    let retries = 0;
    let repaired = false;
    /** A valid review with wrong figures: shown with placeholders when the repair brings nothing better. */
    let fallback: ReviewResult | null = null;

    for (;;) {
      const left = deadlineAt - Date.now();
      if (left <= 0) return fallback;
      const finish = run.start(candidate);
      if (!finish) return fallback;

      const attempt = withDeadline(Math.min(TUNING.review.attemptTimeoutMs[provider], left), caller);
      let reply;
      try {
        reply = await adapter.complete(completionRequest(candidate, messages, true), attempt.signal);
      } catch (thrown) {
        const error = run.classify(candidate, thrown, attempt.expired);
        finish(outcomeOf(error.kind), { httpStatus: error.httpStatus });
        const delay = run.afterFailure(candidate, error, retries);
        if (delay === null) return fallback;
        retries++;
        await pause(Math.min(delay, deadlineAt - Date.now()), caller);
        continue;
      } finally {
        attempt.clear();
      }

      const { usage, text, truncated } = reply;
      if (text.includes(prompt.canary)) {
        finish('injection_suspected', { usage });
        return null;
      }
      const parsed = parseReview(text);
      const problem = parsed.ok ? figureProblem(parsed.review, cvText) : parsed.reason;
      if (parsed.ok) {
        const result = { review: hideInventedFigures(parsed.review, cvText), provider, model };
        if (problem === null || repaired) {
          finish('ok', { usage });
          return result;
        }
        fallback = result;
      }
      finish('invalid_output', { usage });
      if (truncated && !parsed.ok) {
        // A repair under the same cap would be cut again.
        log.warn('review_truncated', { provider, raise: `${provider.toUpperCase()}_MAX_OUTPUT_TOKENS` });
        return fallback;
      }
      if (repaired) return fallback;
      repaired = true;
      const repair = `Your last reply was not valid: ${problem}. Reply again with the JSON object only.`;
      messages = [...prompt.messages, { role: 'user', content: repair }];
    }
  }
}
