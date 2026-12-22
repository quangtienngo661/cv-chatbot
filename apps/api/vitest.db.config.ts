import { defineConfig } from 'vitest/config';

// Tests against a real Postgres, started in a container by the tests themselves: `pnpm test:db`.
export default defineConfig({
  test: {
    globals: true,
    include: ['test/db/**/*.spec.ts'],
    // Some tests run the Prisma CLI, which is slow on a busy machine.
    testTimeout: 90_000,
    // The first run downloads the Postgres image.
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
