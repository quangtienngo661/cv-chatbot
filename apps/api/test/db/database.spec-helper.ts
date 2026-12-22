import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaService } from '../../src/db/prisma.service.js';

const apiRoot = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/build/index.js');

export interface TestDatabase {
  url: string;
  db: PrismaService;
  /** Runs the Prisma CLI against this database, as the deploy does. */
  prisma(...args: string[]): void;
  stop(): Promise<void>;
}

/** An empty Postgres of the version that runs on the server. */
export async function startDatabase(): Promise<TestDatabase> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer('postgres:18-alpine').start();
  const url = container.getConnectionUri();
  const db = new PrismaService(url);
  return {
    url,
    db,
    prisma: (...args) =>
      void execFileSync(process.execPath, [prismaCli, ...args], {
        cwd: apiRoot,
        env: { ...process.env, DATABASE_URL: url },
        stdio: 'pipe',
      }),
    stop: async () => {
      await db.$disconnect();
      await container.stop();
    },
  };
}
