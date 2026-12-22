import { CALLS_LIMIT, type AdminCalls, type AdminStats } from '@cvf/shared';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Gateway } from '../ai/gateway/gateway.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { AdminDb } from './admin-db.js';
import { readCalls, readStats } from './admin-stats.js';
import { AdminGuard } from './admin.guard.js';

const CallsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(CALLS_LIMIT.max).default(CALLS_LIMIT.default),
});

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminStatsController {
  constructor(
    private readonly database: AdminDb,
    private readonly gateway: Gateway,
  ) {}

  @Get('stats')
  stats(): Promise<AdminStats> {
    const now = Date.now();
    const remaining = (id: Parameters<Gateway['budget']['remaining']>[0]) => {
      const left = this.gateway.budget.remaining(id, now);
      return Number.isFinite(left) ? Math.max(0, left) : null;
    };
    return this.database.run((db) => readStats(db, now, remaining));
  }

  @Get('calls')
  async calls(@Query(new ZodBodyPipe(CallsQuery)) query: z.infer<typeof CallsQuery>): Promise<AdminCalls> {
    return { calls: await this.database.run((db) => readCalls(db, query.limit)) };
  }
}
