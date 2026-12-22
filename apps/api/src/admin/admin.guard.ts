import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error.js';
import { ENV, type Env } from '../config/env.js';
import { adminAccount, type AdminAccount } from './admin-account.js';
import { SESSION_COOKIE, verifySession } from './session-cookie.js';

const cookieValue = (header: string, name: string) =>
  header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Lets a request through when it carries a session of the admin that has not expired. */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly account: AdminAccount | null;

  constructor(@Inject(ENV) env: Env) {
    this.account = adminAccount(env);
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().headers.cookie ?? '';
    const cookie = cookieValue(header, SESSION_COOKIE);
    const session = this.account && cookie ? verifySession(cookie, this.account.sessionSecret, Date.now()) : null;
    if (!session) throw new ApiError('UNAUTHORIZED');
    return true;
  }
}
