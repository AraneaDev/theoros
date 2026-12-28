/// <reference types="vitest" />
import { defineConfig, Plugin } from 'vite';

const banner = `/**
 * Usage Tracker SDK - Privacy-Focused Web Analytics
 *
 * WHAT THIS SCRIPT DOES:
 * - Tracks page views (URL, referrer, screen size)
 * - Tracks clicks (element type, position - NOT the content)
 * - Tracks form interactions (field name/type - NOT the values)
 * - Tracks scroll depth and time on page
 * - Captures JavaScript errors for debugging
 * - Measures Core Web Vitals (LCP, CLS, load time)
 *
 * WHAT THIS SCRIPT DOES NOT DO:
 * - Does NOT track input values or form content
 * - Does NOT capture screenshots or record sessions
 * - Does NOT track across different websites
 * - Does NOT use third-party cookies
 * - Does NOT sell or share data with anyone
 *
 * PRIVACY FEATURES:
 * - All data stays on YOUR server (self-hosted)
 * - Session IDs are random, not tied to user identity
 * - PII filtering skips sensitive field names (see PII_PATTERNS)
 * - Consent mode: can be disabled until user opts in
 * - HTTPS required by default to protect data in transit
 */
`;

function addBanner(): Plugin {
  return {
    name: 'add-banner',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk') {
          chunk.code = banner + chunk.code;
        }
      }
    },
  };
}

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    pool: 'threads',
    testTimeout: 10000,
    hookTimeout: 15000,
  },
  build: {
    lib: {
      entry: 'src/main.ts',
      name: 'UsageTracker',
      fileName: () => `t.js`,
      formats: ['iife'],
    },
    outDir: 'dist',
    minify: 'terser',
    terserOptions: {
      format: {
        comments: 'all', // Preserve all comments
      },
      compress: {
        defaults: true,
      },
      mangle: true,
    },
    rollupOptions: {
      plugins: [addBanner()],
    },
  },
});
