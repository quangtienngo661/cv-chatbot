import { requestSchemas, type ReviewRequest, type ReviewResponse } from '@cvf/shared';
import { Body, Controller, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { abortOnClose } from '../common/abort-on-close.js';
import { ApiError } from '../common/api-error.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { AI_LIMITS, type AiLimits } from '../config/env.js';
import { THROTTLE } from '../security/throttle-limits.js';
import { ReviewService } from './review.service.js';

@Controller('review')
export class ReviewController {
  private readonly body: ZodBodyPipe<ReviewRequest>;

  constructor(
    private readonly reviews: ReviewService,
    @Inject(AI_LIMITS) limits: AiLimits,
  ) {
    this.body = new ZodBodyPipe(requestSchemas(limits.runtime).ReviewRequestSchema);
  }

  @Post()
  @HttpCode(200)
  @Throttle({ default: THROTTLE.review })
  async create(
    @Body() raw: unknown,
    @Headers('idempotency-key') key: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReviewResponse | undefined> {
    const requestId = z.uuid().safeParse(key);
    if (!requestId.success) throw new ApiError('VALIDATION_FAILED');
    const request = this.body.transform(raw);
    const caller = abortOnClose(response);
    try {
      return await this.reviews.review(requestId.data, request, caller);
    } catch (error) {
      // With the client gone there is nobody to tell, and nothing to log.
      if (caller.aborted) return undefined;
      throw error;
    }
  }
}
