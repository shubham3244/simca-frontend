import { test, expect } from '@playwright/test';

/**
 * The invoice audit, in a real browser, against the real backend.
 *
 * This is the flow the product owner asked for from the old SIMCA recording: totals
 * agree, press "Invoice audited", get stopped if no shop invoice is on file, tick the
 * confirmation, and the claim locks. Component tests cover the panel's own logic with
 * a mocked API; what they cannot see is whether the button, the two modals, the
 * padlock and the audited banner actually appear on a page fed by the real claim
 * payload — the join where `audited` has to survive the BE mapper, the API adapter and
 * three prop hops to reach the control that renders it.
 *
 * READ-ONLY on purpose. Auditing is deliberately hard to reverse: once a batch takes
 * the claim, only a manager can un-audit and after that not even they can. A spec that
 * audited a real claim on every run would either need its own throwaway claim each
 * time or would leave the shared dev database permanently more locked than it started.
 * So this drives every step up to the point of no return and asserts what the CSR
 * sees, without pressing Confirm Audit.
 *
 * Backend must be up on :3000; the API is real, through Vite's proxy.
 */

/**
 * A control number the FINANCE QUEUE says is audited.
 *
 * Deterministic without hard-coding anything: only an audited claim can have a
 * PENDING posting entry, so /batch-posting/pending IS the list of audited claims,
 * named by the backend rather than guessed by scrolling the claims table. The first
 * version of this spec hunted the first eight rows of the claims list and skipped
 * when it found none — and skipped is not verified, which for the two assertions
 * that actually matter here made the whole spec decorative.
 */
async function anAuditedControlNo(page: import('@playwright/test').Page): Promise<string | null> {
  const res = await page.request.get('/api/v1/batch-posting/pending');
  if (!res.ok()) return null;
  const body = await res.json() as { data?: { items?: Array<{ controlNo?: string }> } };
  return body.data?.items?.find((i) => i.controlNo)?.controlNo ?? null;
}

/**
 * A claim that has an invoice and has NOT been audited — the only state in which the
 * audit button exists.
 *
 * Asked of the API rather than found by scrolling. Walking the first N rows of the
 * claims table skipped every run: the list is newest-first, new claims have no
 * invoice, and the arranged fixture's un-audited claim is an older one further down.
 * A spec that always skips is one nobody notices breaking.
 */
async function anUnauditedInvoicedControlNo(
  page: import('@playwright/test').Page,
): Promise<string | null> {
  // limit=100 — the platform's pagination extension clamps anything larger, and the
  // claims list is newest-first while the arranged fixture's un-audited claim is an
  // older one. Scanning only the newest page is why this skipped.
  const list = await page.request.get('/api/v1/claims?limit=100');
  if (!list.ok()) return null;
  const body = await list.json() as { data?: { items?: Array<{ controlNo?: string }> } };
  const candidates = (body.data?.items ?? []).map((i) => i.controlNo).filter(Boolean) as string[];

  for (const controlNo of candidates) {
    const res = await page.request.get(`/api/v1/claims/${encodeURIComponent(controlNo)}`);
    if (!res.ok()) continue;
    const detail = await res.json() as {
      data?: { auditedAt?: string | null; invoice?: { invoiceNumber?: string } | null };
    };
    const d = detail.data;
    if (d && !d.auditedAt && d.invoice?.invoiceNumber) return controlNo;
  }
  return null;
}

/** A claim that already carries an invoice, found through the list rather than pinned
 *  by control number — a hard-coded id rots the moment the dev database is reseeded. */
async function openAnInvoicedClaim(page: import('@playwright/test').Page): Promise<string | null> {
  await page.goto('/call-center/claims');
  const row = page.locator('table tbody tr').first();
  await row.waitFor({ state: 'visible', timeout: 30_000 });

  // Invoiced/Exported claims are the ones with a Totals panel worth looking at.
  const invoiced = page.locator('table tbody tr', { hasText: /Invoiced|Exported/i }).first();
  const target = (await invoiced.count()) > 0 ? invoiced : row;
  const controlNo = (await target.locator('td').first().innerText()).trim();
  await target.click();
  await page.waitForURL(/\/call-center\/claims\/[^/]+$/, { timeout: 30_000 });
  return controlNo || null;
}

/**
 * Switch to Parts & Invoice and WAIT for it to actually be selected.
 *
 * Clicking straight after waitForURL races React: the tab is in the DOM before its
 * handler is attached, so the click lands on nothing and the page stays on Claim
 * Info — which then fails much later, on a missing Totals heading, pointing at the
 * wrong thing entirely. Asserting `aria-selected` is what makes the failure honest.
 */
async function openPartsTab(page: import('@playwright/test').Page): Promise<void> {
  const tab = page.getByRole('tab', { name: /parts/i }).first();
  await tab.waitFor({ state: 'visible', timeout: 30_000 });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

test.describe('the invoice audit', () => {
  test('the Totals panel renders the audit control against a real claim', async ({ page }) => {
    const controlNo = await openAnInvoicedClaim(page);
    test.skip(!controlNo, 'no claims in the dev database to open');

    await openPartsTab(page);

    const totals = page.getByRole('heading', { name: 'Totals' });
    await totals.waitFor({ state: 'visible', timeout: 30_000 });

    /*
     * One of exactly three states, and naming all three is the point — a panel that
     * rendered NONE of them is the regression this catches. Either the claim is
     * already audited (green banner), or it has an invoice and offers the button, or
     * it has no invoice yet and correctly offers nothing.
     */
    const audited   = page.getByTestId('audited-banner');
    const auditBtn  = page.getByTestId('audit-button');
    const noInvoice = page.getByText(/Save the claim to see live totals|Add at least one part/i);

    await expect(audited.or(auditBtn).or(noInvoice).first()).toBeVisible({ timeout: 20_000 });
  });

  test('an AUDITED claim shows who signed it off and padlocks its parts', async ({ page }) => {
    /*
     * The arranged fixture audits the claims it gives posting entries to
     * (arrange-e2e-data.js), so on an arranged database there is always one of these.
     * Skipped rather than failed when there is not: this spec is about what an audited
     * claim LOOKS like, and manufacturing one would mean auditing for real.
     */
    const controlNo = await anAuditedControlNo(page);
    test.skip(!controlNo, 'nothing in the finance pending pool — run arrange-e2e-data.js');

    await page.goto(`/call-center/claims/${controlNo}`);
    await openPartsTab(page);

    // The whole point of the round trip: auditedAt survived the BE mapper, the API
    // adapter and three prop hops, and the panel reflects it.
    const banner = page.getByTestId('audited-banner');
    await expect(banner).toBeVisible({ timeout: 20_000 });

    // "Audited by x@y : 2026-08-07", or the date alone on a backfilled audit.
    await expect(banner).toContainText(/Audited (by .+ )?: \d{4}-\d{2}-\d{2}/);
    await expect(banner).not.toContainText(/null|undefined|Invalid/);
    await expect(page.getByTestId('audited-button')).toBeVisible();

    // The actions are GONE, not merely disabled — there is nothing to re-enable.
    await expect(page.getByTestId('audit-button')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /generate invoice/i })).toHaveCount(0);

    // The shop-invoice fields are frozen: the backend refuses to re-record them.
    const shopCol = page.getByTestId('shop-invoice-col');
    if (await shopCol.count()) {
      await expect(shopCol.getByLabel(/invoice #/i)).toBeDisabled();
    }

    // The padlock the legacy system showed in place of the pencil.
    const locks = page.getByTestId('part-locked');
    if (await locks.count()) {
      await expect(locks.first()).toBeVisible();
      await expect(page.getByRole('button', { name: /^Remove$/ })).toHaveCount(0);
    }
  });

  test('the shop-invoice gate stops the audit before it starts', async ({ page }) => {
    /*
     * "A shop invoice is required." — the legacy modal, verbatim. The backend enforces
     * it too, but the whole reason it is a modal and not a disabled button is that a
     * greyed-out control tells the CSR nothing about what to do next.
     */
    const controlNo = await anUnauditedInvoicedControlNo(page);
    test.skip(!controlNo, 'no un-audited invoiced claim — run arrange-e2e-data.js');

    await page.goto(`/call-center/claims/${controlNo}`);
    await openPartsTab(page);

    const auditBtn = page.getByTestId('audit-button');
    await expect(auditBtn).toBeVisible({ timeout: 20_000 });
    await auditBtn.click();

    // Whichever gate this claim is behind, the CSR must land on a dialog that says
    // what to do — never on a dead click.
    const required = page.getByText('A shop invoice is required');
    const confirm  = page.getByText('Audit Confirmation');
    await expect(required.or(confirm).first()).toBeVisible({ timeout: 15_000 });

    if (await required.isVisible()) {
      // The way out is offered, not just the refusal.
      await expect(page.getByRole('button', { name: /go to documents|close/i }).first()).toBeVisible();
      return;
    }

    // The confirmation path: the tick-box gates Confirm, and cancelling changes nothing.
    const submit = page.getByTestId('audit-confirm-submit');
    await expect(submit).toBeDisabled();
    await page.getByTestId('audit-confirm-checkbox').click();
    await expect(submit).toBeEnabled();

    await page.getByRole('button', { name: /^Cancel$/ }).click();
    await expect(page.getByText('Audit Confirmation')).toHaveCount(0);
    // Still un-audited — cancelling is not a quiet audit.
    await expect(page.getByTestId('audited-banner')).toHaveCount(0);
  });
});
