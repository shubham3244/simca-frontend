import { test, expect, type Page } from '@playwright/test';

/**
 * The claim control number, in a real browser.
 *
 * On 2026-07-31 the number changed from WC-2026-F32A to a plain 7-digit sequence
 * from 2000000 (Akash: "Make it 7-9 digit like today", and because all legacy
 * claims are being migrated in, "start from 2xxxxxx ... This way we know 2xxxx are
 * new claims"). Migrated legacy claims are 6 digits; legacy credit documents carry
 * a letter prefix, e.g. C910222.
 *
 * That identifier is user-visible AND used as a URL path segment. A code audit
 * found no parsing or routing constraint that would break — but "no constraint
 * found by reading code" is not "a browser loads the page", which is what these
 * establish.
 *
 * No test here may skip. A skipped test guards nothing while reporting green; if a
 * selector stops matching, this must go red so someone looks at it.
 *
 * Real API through Vite's proxy — no mocks. Backend must be running on :3000.
 */

const ADMIN = { email: 'admin@simca.local', password: 'admin1234' };

async function login(page: Page): Promise<void> {
  await page.goto('/call-center/login');
  await page.locator('input[type="email"]').fill(ADMIN.email);
  await page.locator('input[type="password"]').fill(ADMIN.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

/**
 * Create a claim through the API using the browser's own cookie jar.
 *
 * Deliberately not driven through the multi-step claim form: what is under test is
 * how the UI HANDLES a 7-digit number, not the form itself.
 */
async function createClaim(page: Page): Promise<{ id: string; controlNo: string }> {
  const stamp = Date.now();

  const shopsRes = await page.request.get('/api/v1/shops?page=1&limit=1');
  expect(shopsRes.ok(), 'shops list should be readable').toBeTruthy();
  const shopsBody = await shopsRes.json();
  const shopId = (shopsBody.data.items ?? shopsBody.data)[0].id as string;

  const custRes = await page.request.post('/api/v1/customers', {
    data: {
      shopId,
      firstName: 'Playwright',
      lastName:  'E2E',
      email:     `pw-e2e-${stamp}@example.test`,
      phone:     '+1-555-0188',
    },
  });
  expect(custRes.status(), await custRes.text()).toBe(201);
  const customerId = (await custRes.json()).data.id as string;

  const claimRes = await page.request.post('/api/v1/claims', {
    data: { shopId, customerId, carrier: `Playwright E2E ${stamp}` },
  });
  expect(claimRes.status(), await claimRes.text()).toBe(201);
  return (await claimRes.json()).data as { id: string; controlNo: string };
}

test.describe('claim control number in the browser', () => {
  test('a new claim gets a 7-digit number starting with 2', async ({ page }) => {
    await login(page);
    const { controlNo } = await createClaim(page);
    expect(controlNo).toMatch(/^2\d{6}$/);
  });

  test('the claim opens by its numeric control number as a URL segment', async ({ page }) => {
    // The real risk of the change: /call-center/claims/:controlNo now receives a
    // bare 7-digit segment. If anything treated a plain number as a record id, or
    // the route constrained the shape, it would surface here.
    await login(page);
    const { controlNo } = await createClaim(page);

    await page.goto(`/call-center/claims/${controlNo}`);
    await expect(page).toHaveURL(new RegExp(`/claims/${controlNo}$`));
    await expect(page.locator('body')).not.toContainText(/not found/i, { timeout: 15_000 });
    await expect(page.getByText(controlNo, { exact: false }).first())
      .toBeVisible({ timeout: 20_000 });
  });

  test('the Control # search field no longer advertises the dead WC- format', async ({ page }) => {
    // The one place a user TYPES a control number. Its placeholder said "WC-…", so
    // a CSR following the hint got zero rows for every claim created after the
    // change. NewClaimPage is lazy-loaded, so wait for the trigger rather than
    // probing for it — an unawaited count() is what made this skip before.
    await login(page);
    await page.goto('/call-center/claims/new');

    const trigger = page.getByRole('button', { name: /existing client search/i });
    await expect(trigger).toBeVisible({ timeout: 30_000 });
    await trigger.click();

    const field = page.getByLabel(/control\s*#/i);
    await expect(field).toBeVisible({ timeout: 15_000 });
    const placeholder = await field.getAttribute('placeholder');
    expect(placeholder, 'placeholder must not advertise the dead WC- format').not.toMatch(/WC-/i);
    expect(placeholder, 'placeholder should show a real example number').toMatch(/\d{6,}/);
  });

  test('searching the claims list by the numeric control number finds that claim', async ({ page }) => {
    // Guards the namespace collision the change introduced: claim numbers became
    // all-digit, and this search also runs a digits-only phone match, so a
    // control-number search must still surface the claim.
    await login(page);
    const { controlNo } = await createClaim(page);

    await page.goto('/call-center/claims');
    const search = page.getByPlaceholder(/Search by Shop Name/i);
    await expect(search).toBeVisible({ timeout: 30_000 });
    await search.fill(controlNo);
    await expect(page.getByText(controlNo, { exact: false }).first())
      .toBeVisible({ timeout: 20_000 });
  });
});
