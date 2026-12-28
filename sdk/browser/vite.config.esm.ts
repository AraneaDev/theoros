/// <reference types="vitest" />
import { defineConfig } from 'vite';

/**
 * Separate build config for ESM output.
 * Produces dist/esm.mjs with tree-shakeable exports.
 *
 * Usage: npx vite build --config vite.config.esm.ts
 */
export default defineConfig({
  build: {
    lib: {
      entry: 'src/esm.ts',
      formats: ['es'],
      fileName: () => 'esm.mjs',
    },
    outDir: 'dist',
    emptyOutDir: false, // Don't clear dist/ (IIFE build runs first)
    minify: 'terser',
    terserOptions: {
      compress: {
        defaults: true,
      },
      mangle: true,
    },
  },
});
