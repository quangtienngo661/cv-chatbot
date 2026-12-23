import { setTimeout as delay } from 'node:timers/promises';
import { Controller, Get, Inject } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PRISMA } from '../db/db.module.js';
import type { PrismaService } from '../db/prisma.service.js';
import { Public } from '../security/public.decorator.js';

const DB_LIMIT_MS = 1000;

// Public: the deploy job and the container healthcheck call it. Not throttled: they call it all day.
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(@Inject(PRISMA) private readonly db: PrismaService | null) {}

  /** 200 whenever the API runs: it works without the database, which is only reported. */
  @Get()
  async health(): Promise<{ status: 'ok'; db: 'ok' | 'disabled' | 'down' }> {
    if (!this.db) return { status: 'ok', db: 'disabled' };
    const answered = await Promise.race([
      this.db.$queryRaw`SELECT 1`.then(
        () => true,
        () => false,
      ),
      delay(DB_LIMIT_MS, false, { ref: false }),
    ]);
    return { status: 'ok', db: answered ? 'ok' : 'down' };
  }
}
