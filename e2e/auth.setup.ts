import { test as setup, expect } from '@playwright/test';

/**
 * Log in ONCE through the real form and save the session for every spec.
 *
 * Each spec used to log in for itself, which was both wasteful (5 logins, on a
 * machine already tight on RAM) and flaky: filling the fields immediately after
 * goto() races React's hydration, so the password could be overwritten and the
 * form submitted empty. That surfaced only when the specs ran together — each one
 * passed in isolation — which is the worst kind of flake.
 *
 * This still exercises the real login form, so that path stays covered; it just
 * happens once, with proper waits.
 */
// Relative to the config file, matching storageState in playwright.config.ts.
// __dirname is unavailable: the project is ESM ('type': 'module').
export const ADMIN_STATE = 'e2e/.auth/admin.json';

setup('authenticate as admin', async ({ page }) => {
  await page.goto('/call-center/login');

  const email = page.locator('input[type="email"]');
  const password = page.locator('input[type="password"]');
  const submit = page.locator('button[type="submit"]');

  // Wait for the form to be interactive before typing, and assert the values
  // actually stuck — that is the specific race being fixed.
  await expect(submit).toBeEnabled({ timeout: 30_000 });
  await email.fill('admin@simca.local');
  await password.fill('admin1234');
  await expect(email).toHaveValue('admin@simca.local');
  await expect(password).toHaveValue('admin1234');

  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/auth/login') && r.request().method() === 'POST'),
    submit.click(),
  ]);

  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  // Prove the cookie really works before saving it.
  const me = await page.request.get('/api/v1/auth/me');
  expect(me.ok(), 'session should be valid after login').toBeTruthy();

  await page.context().storageState({ path: ADMIN_STATE });
});
