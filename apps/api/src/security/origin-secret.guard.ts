import { createHash, timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiError } from '../common/api-error.js';
import { ENV, type Env } from '../config/env.js';
import { IS_PUBLIC } from './public.decorator.js';

// Comparing digests keeps the comparison constant-time and lets the lengths differ.
const digest = (value: string) => createHash('sha256').update(value).digest();

/** Only the web app knows the secret, so only its proxy can reach the API. */
@Injectable()
export class OriginSecretGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(
    @Inject(ENV) env: Env,
    private readonly reflector: Reflector,
  ) {
    this.expected = digest(env.PROXY_SHARED_SECRET);
  }

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const sent = context.switchToHttp().getRequest<Request>().headers['x-origin-secret'];
    if (typeof sent !== 'string' || !timingSafeEqual(digest(sent), this.expected)) throw new ApiError('FORBIDDEN');
    return true;
  }
}
