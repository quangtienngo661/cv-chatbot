import { createHash } from 'node:crypto';
import { estimateTokens, type ReviewRequest, type ReviewResponse } from '@cvf/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ReviewRunner } from '../ai/gateway/review-runner.js';
import { assembleReview } from '../prompts/assemble.js';
import { PROMPT_SOURCE, type PromptSource } from '../prompts/prompt-source.js';
import { PromptSecrets } from '../prompts/secrets.js';
import { InFlight } from './in-flight.js';

@Injectable()
export class ReviewService {
  private readonly inFlight = new InFlight<ReviewResponse>();

  constructor(
    private readonly runner: ReviewRunner,
    private readonly secrets: PromptSecrets,
    @Inject(PROMPT_SOURCE) private readonly prompts: PromptSource,
  ) {}

  review(requestId: string, request: ReviewRequest, caller: AbortSignal): Promise<ReviewResponse> {
    const bodyHash = createHash('sha256').update(JSON.stringify(request)).digest('hex');
    return this.inFlight.run(requestId, bodyHash, caller, async (signal) => {
      const { id, body } = await this.prompts.getActive('review');
      const secrets = this.secrets.forCv(request.cvText);
      const messages = assembleReview({ body, cvText: request.cvText, secrets });
      const prompt = { messages, canary: secrets.canary, promptVersionId: id };
      const tokens = estimateTokens(messages.map((m) => m.content).join(''));

      const result = await this.runner.run({
        requestId,
        cvText: request.cvText,
        consented: request.consentedProviders,
        signal,
        buildPrompt: (maxInputTokens) => (tokens <= maxInputTokens ? prompt : null),
      });
      return { ...result, requestId };
    });
  }
}
