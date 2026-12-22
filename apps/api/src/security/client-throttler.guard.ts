import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { ApiError } from '../common/api-error.js';

/**
 * Counts requests per visitor. x-client-ip is set by the web app's proxy and can be trusted only because
 * OriginSecretGuard runs before this guard.
 */
@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, any>): Promise<string> {
    const ip = req.headers['x-client-ip'];
    return typeof ip === 'string' && ip ? ip : 'unknown';
  }

  protected override async throwThrottlingException(_: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    throw new ApiError('TOO_MANY_REQUESTS', Math.max(1, Math.ceil(detail.timeToBlockExpire)));
  }
}
