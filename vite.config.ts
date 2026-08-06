/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Backend URL the dev proxy forwards /api/v1/* to. Read via loadEnv so it can
// live in .env (e.g. `VITE_DEV_BE_URL=https://simca-api-dev.tagnetwork.com`),
// not only as a shell variable: vite.config runs before Vite's automatic .env
// loading, so a bare `process.env.VITE_DEV_BE_URL` lookup silently misses a
// .env entry and falls back to localhost. A shell env var still wins (loadEnv
// layers process.env over the .env files). Defaults to the standard local BE.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const BE_URL = env.VITE_DEV_BE_URL || 'http://localhost:3000';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      // Proxy API calls to the BE so the FE can use relative paths
      // (`VITE_API_BASE_URL=/api/v1`). This is what lets a single ngrok
      // tunnel of the FE work for the whole app: cookies stay first-party
      // and there's no CORS dance.
      proxy: {
        '/api': {
          target: BE_URL,
          changeOrigin: true,
          cookieDomainRewrite: '',
        },
      },
      // Allow ngrok hosts ("*.ngrok-free.app", "*.ngrok.io") to hit the
      // dev server without Vite rejecting the Host header.
      allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.io', '.ngrok.app', '.ngrok.dev'],
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: './src/test-setup.ts',
      css: false,
      /**
       * Unit tests only. Without this, vitest collects e2e/*.spec.ts and every Playwright
       * file fails at import with "Playwright Test did not expect test() to be called
       * here" — four red files in a suite whose 270 actual tests all pass.
       *
       * That is worse than a cosmetic annoyance: a permanently red `npm test` teaches
       * everyone to ignore the result, which is exactly when a real failure hides in it.
       * Playwright has its own runner and its own config; the two suites should not see
       * each other's files.
       */
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    },
  };
});
