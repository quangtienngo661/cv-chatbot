import type { OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/** The database client. It connects on the first query, so creating it never fails or waits. */
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(connectionString: string) {
    // Short limits: a database that hangs must not hold up a request.
    super({ adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 2000, query_timeout: 2000 }) });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
