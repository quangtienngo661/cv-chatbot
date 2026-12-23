import { randomUUID } from 'node:crypto';
import { requestSchemas, type ChatRequest } from '@cvf/shared';
import { Body, Controller, Inject, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { abortOnClose } from '../common/abort-on-close.js';
import { ApiError } from '../common/api-error.js';
import { log } from '../common/logger.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { AI_LIMITS, type AiLimits } from '../config/env.js';
import { TUNING } from '../config/tuning.js';
import { THROTTLE } from '../security/throttle-limits.js';
import { ChatService } from './chat.service.js';
import { formatEvent, PING } from './sse.js';

@Controller('chat')
export class ChatController {
  private readonly body: ZodBodyPipe<ChatRequest>;

  constructor(
    private readonly chats: ChatService,
    @Inject(AI_LIMITS) limits: AiLimits,
  ) {
    this.body = new ZodBodyPipe(requestSchemas(limits.runtime).ChatRequestSchema);
  }

  @Post()
  @Throttle({ default: THROTTLE.chat })
  async create(@Body() raw: unknown, @Res() response: Response): Promise<void> {
    // Thrown before anything is written, so that it becomes a normal JSON error.
    const request = this.body.transform(raw);
    const requestId = randomUUID();
    const caller = abortOnClose(response);

    response.status(200);
    response.setHeader('content-type', 'text/event-stream');
    response.setHeader('cache-control', 'no-store, no-transform');
    response.flushHeaders();
    const ping = setInterval(() => response.write(PING), TUNING.ssePingMs);
    try {
      for await (const event of this.chats.chat(requestId, request, caller)) response.write(formatEvent(event));
    } catch (error) {
      // From here on the status is sent, so a failure can only be an event.
      if (!caller.aborted) response.write(formatEvent(errorEvent(error, requestId)));
    } finally {
      clearInterval(ping);
      response.end();
    }
  }
}

function errorEvent(error: unknown, requestId: string) {
  if (!(error instanceof ApiError)) {
    // The class and an id only: a message or a stack can quote the request.
    const name = error instanceof Error ? error.constructor.name : typeof error;
    log.error('unhandled_error', { requestId, error: name });
  }
  const known = error instanceof ApiError ? error : new ApiError('INTERNAL_ERROR');
  return { event: 'error' as const, ...known.toBody().error };
}
