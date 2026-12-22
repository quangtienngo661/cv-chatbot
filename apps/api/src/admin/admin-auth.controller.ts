import { AdminLoginSchema, type AdminLogin } from '@cvf/shared';
import { Body, Controller, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiError } from '../common/api-error.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { ENV, type Env } from '../config/env.js';
import { THROTTLE } from '../security/throttle-limits.js';
import { adminAccount } from './admin-account.js';
import { AdminGuard } from './admin.guard.js';
import { OriginGuard } from './origin.guard.js';
import { Passwords } from './passwords.js';
import { SESSION_COOKIE, SESSION_SECONDS, signSession } from './session-cookie.js';

const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`;

@Controller('admin')
@UseGuards(OriginGuard)
export class AdminAuthController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly passwords: Passwords,
  ) {}

  @Post('login')
  @HttpCode(204)
  @Throttle({ default: THROTTLE.adminLogin })
  async login(
    // Input that cannot be a sign-in gets the same answer as a wrong one.
    @Body(new ZodBodyPipe(AdminLoginSchema, 'BAD_CREDENTIALS')) body: AdminLogin,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const account = adminAccount(this.env);
    if (!account) throw new ApiError('BAD_CREDENTIALS');
    // The hash is checked whatever the email is, so that the time taken does not tell whether the email exists.
    const passwordMatches = await this.passwords.matches(account.passwordHash, body.password);
    if (!passwordMatches || body.email.toLowerCase() !== account.email.toLowerCase()) {
      throw new ApiError('BAD_CREDENTIALS');
    }
    const session = { sub: account.email, exp: Date.now() + SESSION_SECONDS * 1000 };
    response.setHeader('set-cookie', cookie(signSession(session, account.sessionSecret), SESSION_SECONDS));
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  logout(@Res({ passthrough: true }) response: Response): void {
    response.setHeader('set-cookie', cookie('', 0));
  }
}
