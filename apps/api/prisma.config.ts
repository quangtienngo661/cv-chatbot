import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node --import tsx prisma/seed.ts' },
  // Not env('DATABASE_URL'): that would make `prisma generate` fail on a machine without a database.
  datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
