import { test, expect } from '@playwright/test';

/**
 * A CSR creating a claim the way a CSR actually does it: filling the form in the
 * browser and pressing Save claim.
 *
 * This is the gap the other spec deliberately left. control-number.spec.ts creates
 * claims through the API with the browser's cookies, which proves how the UI
 * HANDLES a 7-digit control number but never exercises the form that produces one.
 * Here nothing is stubbed and nothing is called directly — every value goes in
 * through a real control, including the date popover and the shop picker.
 *
 * The save tier is six fields (NewClaimPage.saveChecklist): Carrier, Workshop/Shop,
 * Loss Date, Replacement Cost, First Name, Last Name. shopId is a hidden input fed
 * by the shop-locator picker, so the shop has to be chosen through the dialog.
 *
 * Backend must be up on :3000; the API is real, through Vite's proxy.
 */

test('a CSR fills the claim form and the saved claim gets a 7-digit control number', async ({ page }) => {
  await page.goto('/call-center/claims/new');

  // Wait on a control that certainly exists — a bare networkidle resolves before
  // this lazy-loaded page has rendered, which silently yields zero-count locators.
  const carrier = page.locator('select[name="carrier"]');
  await carrier.waitFor({ state: 'visible', timeout: 30_000 });

  const stamp = String(Date.now()).slice(-6);

  // ── Customer ──
  await page.locator('input[name="customerFirstName"]').fill('Journey');
  await page.locator('input[name="customerLastName"]').fill(`E2E${stamp}`);

  // ── Claim info ──
  await carrier.selectOption('BCAA Insurance');
  await page.locator('select[name="replacementCost"]').selectOption('NO');

  // Loss Date is a calendar popover, not a native date input. Despite the trigger's
  // aria-haspopup="dialog" the popover is INLINE — it has no role="dialog" — so wait
  // on the month nav instead. Day buttons are named in full ("1 August 2026"), and
  // future dates are disabled, so the loss date must be today or earlier.
  const lossTrigger = page.getByRole('button', { name: /Loss Date/ });
  await lossTrigger.click();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible({ timeout: 10_000 });
  const monthLabel = await page.getByText(/^[A-Z][a-z]+ \d{4}$/).first().textContent();
  await page.getByRole('button', { name: `1 ${(monthLabel ?? '').trim()}`, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeHidden({ timeout: 10_000 });
  await expect(lossTrigger).not.toHaveText(/dd-mm-yyyy/);

  // ── Shop, via the full list (the path that needs no geocoding) ──
  await page.getByRole('button', { name: /or pick from the full list/i }).click();
  const shopDialog = page.getByRole('dialog', { name: /pick a shop|find a shop/i });
  await expect(shopDialog).toBeVisible({ timeout: 15_000 });
  // The picker is deliberately two-step: highlighting a row only marks it
  // "Selected" so a CSR can compare shops, and the footer Assign button — disabled
  // until something is highlighted — is what commits it to the form. Closing
  // instead of assigning discards the choice, which is the correct behaviour.
  await shopDialog.getByRole('button', { name: /^Select$/ }).first().click();
  await expect(shopDialog.getByRole('button', { name: 'Selected' })).toBeVisible({ timeout: 10_000 });
  const assign = shopDialog.getByRole('button', { name: /^Assign/ });
  await expect(assign).toBeEnabled();
  await assign.click();
  await expect(shopDialog).toBeHidden({ timeout: 10_000 });
  // The assignment must actually reach the hidden shopId the save tier checks.
  await expect(page.getByText(/no shop selected yet/i)).toBeHidden({ timeout: 10_000 });

  // ── Save ──
  const save = page.getByRole('button', { name: /^Save claim$/ });
  await expect(save).toBeEnabled();
  await save.click();

  // The claim number the CSR now sees. Read it off the page rather than assuming:
  // 7 digits starting with 2 is the whole point of the change.
  const shown = page.locator('body').getByText(/\b2\d{6}\b/).first();
  await expect(shown).toBeVisible({ timeout: 30_000 });
  const controlNo = ((await shown.textContent()) ?? '').match(/\b2\d{6}\b/)?.[0] ?? '';
  expect(controlNo, 'a 7-digit control number should be displayed').toMatch(/^2\d{6}$/);

  // And it must be a real persisted claim, not just optimistic UI.
  const check = await page.request.get(`/api/v1/claims/${controlNo}`);
  expect(check.status(), await check.text()).toBe(200);
  const fetched = (await check.json()).data as { controlNo: string; customerLastName?: string };
  expect(fetched.controlNo).toBe(controlNo);
});
