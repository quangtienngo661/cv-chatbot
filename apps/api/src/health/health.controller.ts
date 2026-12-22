import { Controller, Get, Inject } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  @Get()
  health(): { status: 'ok'; db: 'ok' | 'disabled' | 'down' } {
    // No database module yet: a configured database is reported as down until it can be reached.
    return { status: 'ok', db: this.env.DATABASE_URL ? 'down' : 'disabled' };
  }
}
