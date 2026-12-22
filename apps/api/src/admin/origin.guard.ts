import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error.js';
import { ENV, type Env } from '../config/env.js';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** A browser names the page a request comes from; anything that changes something must come from the web app. */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowed: string;

  constructor(@Inject(ENV) env: Env) {
    this.allowed = new URL(env.WEB_ORIGIN).origin;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!READS.has(request.method) && request.headers.origin !== this.allowed) throw new ApiError('FORBIDDEN');
    return true;
  }
}
