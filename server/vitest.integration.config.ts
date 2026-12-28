import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/test/integration/**/*.integration.test.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    pool: 'forks',
    maxConcurrency: 1,
  },
});
