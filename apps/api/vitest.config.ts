import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['{src,test,eval}/**/*.spec.ts'],
    // Database tests need Docker: `test:db` runs them.
    exclude: [...configDefaults.exclude, 'test/db/**'],
  },
});
