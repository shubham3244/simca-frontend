import { defineConfig, devices } from '@playwright/test';

/**
 * Browser E2E. Added 2026-08-05 — before this the project had no browser coverage
 * at all, so a change to a user-visible identifier (the claim control number going
 * from WC-2026-F32A to a plain 7-digit sequence) could only be checked by reading
 * code.
 *
 * Chromium only, one worker: this runs on a shared machine with little free RAM
 * alongside Vite, the Nest backend and SQL Server. Browsers live outside the repo
 * via PLAYWRIGHT_BROWSERS_PATH (see the npm script) because they are ~700MB.
 *
 * Requires the BACKEND to be up separately on :3000 — these tests exercise the real
 * API through Vite's proxy, not mocks (.env already sets VITE_USE_AUTH_MOCK=false
 * and VITE_DEV_BE_URL=http://localhost:3000).
 *
 *   cd ../../simca-core && node dist/main.js      # backend
 *   npm run test:e2e                              # here
 */
export default defineConfig({
  testDir: './e2e',
  // Serial: the specs create real rows in a shared database, and the machine
  // cannot afford parallel browsers.
  workers: 1,
  fullyParallel: false,
  // A flake here means a real problem worth looking at, not something to paper over.
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    /*
     * 127.0.0.1, not localhost — localhost resolves to ::1 first on this machine and
     * the dev server usually binds IPv4, which surfaces as an AggregateError.
     *
     * Overridable because that is not always true: `vite` started without --host binds
     * [::1] ONLY on some runs, and then the IPv4 default is the one that cannot connect.
     * Rather than restart someone's dev server to satisfy the test runner:
     *   PLAYWRIGHT_BASE_URL=http://localhost:5173 npm run test:e2e
     * Check with `netstat -ano | grep 5173` if a run dies on connection refused.
     */
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    // Logs in once through the real form and saves the cookie. Every spec then
    // starts authenticated: 5 separate logins was both wasteful and flaky, because
    // filling fields straight after goto() races React's hydration.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      dependencies: ['setup'],
      // The mocked spec must NOT run here: it would inherit the real-login dependency it
      // exists to avoid.
      testIgnore: /\.mocked\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/admin.json' },
    },
    /**
     * Specs that intercept the network instead of talking to a backend.
     *
     * No `dependencies` and no `storageState`: they mock /auth/me rather than logging in, so
     * they need no database, no Redis and no Nest process — only Vite. That makes them the
     * only browser coverage that can run when those are unavailable, which on this machine
     * is most of the time.
     */
    {
      name: 'mocked',
      testMatch: /\.mocked\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
