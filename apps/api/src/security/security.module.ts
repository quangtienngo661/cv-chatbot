import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ClientThrottlerGuard } from './client-throttler.guard.js';
import { OriginSecretGuard } from './origin-secret.guard.js';
import { THROTTLE } from './throttle-limits.js';

@Module({
  imports: [ThrottlerModule.forRoot([THROTTLE.default])],
  // Order matters: the secret is checked before the throttler reads the client IP header.
  providers: [
    { provide: APP_GUARD, useClass: OriginSecretGuard },
    { provide: APP_GUARD, useClass: ClientThrottlerGuard },
  ],
})
export class SecurityModule {}
