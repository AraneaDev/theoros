/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    exclude: ['src/test/integration/**'],
    setupFiles: ['src/test/setup.ts'],
    testTimeout: 10000,
  },
});