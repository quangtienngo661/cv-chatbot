import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/** The database client. It connects on the first query, so creating it never fails or waits. */
export class PrismaService extends PrismaClient {
  constructor(connectionString: string) {
    super({ adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 3000 }) });
  }
}
