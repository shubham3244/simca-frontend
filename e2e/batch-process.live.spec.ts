import { expect, test } from '@playwright/test';

/**
 * The Batched Invoice screen, driven through a real browser against the real backend.
 *
 * This screen was written from a legacy screen recording and verified only at the API
 * layer — every payload it renders was checked with curl, and the page itself had never
 * been opened. That is precisely the seam where this feature has produced its bugs: an
 * xlsx served under a .csv name, a batch number present in the API and absent from a
 * select, a Buffer that JSON-serialised. All of them passed their unit tests.
 *
 * So this walks legacy's actual workflow end to end and asserts the three panel states:
 *
 *   nothing active   "There are N invoices available for batch process"   -> Confirm
 *   CREATED          "Active batch process : N / Contains N invoices"     -> Export batch
 *   exported         "Exported on <date>" + files per country             -> Download
 *
 * IT MUTATES, and puts itself back. Confirm claims real documents and Export posts them,
 * so the final step voids the batch through the API, which returns every document to the
 * pending pool. Without that a demo or a later run finds the pool empty and nothing says
 * why.
 *
 * Requires the backend on the port Vite proxies to, plus Redis (the JWT blacklist fails
 * CLOSED, so every authed request 500s without it).
 */

const SCREEN = '/call-center/batch-posting';
const API = '/api/v1/batch-posting';

test.describe.configure({ mode: 'serial' });

test.describe('batched invoice — live', () => {
  /** Set by the confirm step so the cleanup can void exactly the batch this spec made. */
  let createdBatchId: string | null = null;

  /**
   * RECLAIM THE POOL FIRST, rather than assuming it is full.
   *
   * Confirm needs documents available, and the first version of this spec simply expected
   * them to be there — so it passed or failed depending on whether anyone had used the app
   * since the last run, and reported "Confirm is disabled" as though the button were
   * broken. On a shared dev database that is not an edge case, it is Tuesday.
   *
   * Voiding an unexported or unuploaded batch returns its documents, which is the same
   * operation the cleanup at the end performs. The server refuses to void anything already
   * uploaded to Business Central, so this cannot reach a batch that matters.
   */
  test.beforeAll(async ({ request }) => {
    const res = await request.get(`${API}?take=10`);
    if (!res.ok()) return;
    const { data } = await res.json();
    for (const b of data.items as Array<{ id: string; status: string; uploadedTo365: boolean }>) {
      if (b.uploadedTo365) continue;
      if (!['COMPLETED', 'PARTIAL', 'CREATED'].includes(b.status)) continue;
      await request.post(`${API}/${b.id}/void`, {
        data: { reason: 'e2e: reclaiming documents so the run has a pool to work with' },
      });
    }
  });

  test('the list renders legacy\'s four columns with real batches', async ({ page }) => {
    await page.goto(SCREEN);

    /*
     * EXACT, because the breadcrumb is a heading too.
     *
     * Renaming "BC365 Export" to "Batched Invoice" made the <h1> read
     * "Finance / Batched Invoice", which matches a non-exact "Batched Invoice" just as the
     * page's own <h2> does — two elements, strict-mode violation, and the failure reads
     * "waiting for heading" as though the page were broken when it renders perfectly.
     */
    await expect(page.getByRole('heading', { name: 'Batched Invoice', exact: true }))
      .toBeVisible();

    // Legacy's columns, in legacy's order. Exact names because "Total" would otherwise
    // match "Control total" elsewhere on the page.
    for (const col of ['No.', 'Total', 'Date Created', 'Exported']) {
      await expect(page.getByRole('columnheader', { name: col, exact: true })).toBeVisible();
    }

    /*
     * A batch NUMBER in the first cell, not a uuid.
     *
     * batchNo reached the API before it reached the FE types, and the column would have
     * rendered `undefined` for every row without anything failing to compile.
     */
    const firstNo = page.locator('tbody tr').first().locator('td').first();
    await expect(firstNo).toHaveText(/^\d+$/);
  });

  test('with no active batch, the panel invites you to create one', async ({ page }) => {
    await page.goto(SCREEN);

    // Split across elements (the count is its own <strong>), so match the container.
    await expect(page.getByText(/There (is|are)\s+\d+\s+invoices? available for batch process/))
      .toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  });

  test('held-back documents name themselves and their claims, without a separate screen', async ({ page }) => {
    await page.goto(SCREEN);

    /*
     * The exception queue used to carry this and was removed. If the causes did not land
     * here, a held document would be invisible on the one screen that decides whether to
     * export — which is worse than the page that was deleted.
     *
     * Skipped when nothing is held: that is a legitimate state and failing on it would
     * make the suite depend on the database being in a particular condition.
     */
    /*
     * NEVER `count()` FOR A CONDITIONAL SKIP.
     *
     * count() resolves immediately and does not auto-wait, so asking "is anything held?"
     * straight after goto() answers 0 every time and the test skips itself — reporting
     * green while asserting nothing, which is the worst outcome a test can have.
     *
     * Anchoring on "There are N invoices available" first did NOT fix it: `available`
     * renders as 0 until the preview resolves, so "There are 0 invoices available"
     * satisfies a \d+ anchor DURING loading. An anchor that matches the loading state is
     * not an anchor.
     *
     * waitFor() does auto-wait, so a skip here is now a real statement about the data
     * rather than about timing.
     */
    const held = page.getByText(/\d+ held back —/);
    const appeared = await held.first()
      .waitFor({ state: 'visible', timeout: 8_000 })
      .then(() => true, () => false);
    if (!appeared) test.skip(true, 'nothing held back in the pool right now');
    // A control number, because "1 held back" is not actionable without knowing which claim.
    await expect(page.locator('text=/\\b\\d{7}\\b/').first()).toBeVisible();
  });

  test('CONFIRM creates a batch that contains documents and no files', async ({ page }) => {
    await page.goto(SCREEN);

    const confirm = page.getByRole('button', { name: 'Confirm' });
    await expect(confirm).toBeEnabled();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/batch-posting/confirm') && r.request().method() === 'POST'),
      confirm.click(),
    ]);

    // Legacy's exact phrasing, and the number is the batch number.
    await expect(page.getByRole('heading', { name: /Active batch process : \d+/ })).toBeVisible();
    await expect(page.getByText(/Contains \d+ invoices?/)).toBeVisible();

    // The whole point of the two steps: it is confirmed and nothing is exported.
    await expect(page.getByRole('button', { name: 'Export batch' })).toBeEnabled();
    await expect(page.getByText(/Exported on/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download' })).toHaveCount(0);

    // The list agrees — the row is still "No" and flagged as waiting.
    await expect(page.getByText('awaiting export').first()).toBeVisible();

    const res = await page.request.get(`${API}?take=1`);
    const body = await res.json();
    createdBatchId = body.data.items[0].id;
    expect(body.data.items[0].status).toBe('CREATED');
  });

  test('EXPORT BATCH writes the files and offers them by country', async ({ page }) => {
    await page.goto(SCREEN);

    const exportBtn = page.getByRole('button', { name: 'Export batch' });
    await expect(exportBtn).toBeEnabled();
    await Promise.all([
      page.waitForResponse((r) => /\/batch-posting\/[^/]+\/export$/.test(r.url()) && r.request().method() === 'POST'),
      exportBtn.click(),
    ]);

    await expect(page.getByText(/Exported on/)).toBeVisible();

    // Grouped by country, which is how legacy lists them.
    await expect(page.getByText('Canada', { exact: true })).toBeVisible();

    /*
     * THE FILENAME, which is the bug this screen was built on top of.
     *
     * The download route defaults to xlsx while the API named the files `*.csv`, so the
     * browser saved zip bytes under a .csv extension. Legacy's own files are
     * APDetailFile_726_2026-07-15_CAN.xlsx and finance matches on that name.
     */
    await expect(page.getByText(/ARDetailFile_\d+_\d{4}-\d{2}-\d{2}_CAN\.xlsx/)).toBeVisible();
    await expect(page.getByText(/APDetailFile_\d+_\d{4}-\d{2}-\d{2}_CAN\.xlsx/)).toBeVisible();
  });

  test('a file really downloads, under the name the screen showed', async ({ page }) => {
    await page.goto(SCREEN);

    const link = page.getByRole('button', { name: 'Download' }).first();
    await expect(link).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      link.click(),
    ]);

    // What SAVES must match what was displayed, or an operator cannot match the file
    // against BC365. This is the assertion the old unit tests got backwards.
    expect(download.suggestedFilename()).toMatch(/^(AP|AR)DetailFile_\d+_\d{4}-\d{2}-\d{2}_CAN\.xlsx$/);
  });

  test('cleanup: void the batch so the pending pool is as it was', async ({ page }) => {
    test.skip(!createdBatchId, 'no batch was created by this run');

    const res = await page.request.post(`${API}/${createdBatchId}/void`, {
      data: { reason: 'e2e: batched-invoice screen walkthrough' },
    });
    expect(res.ok()).toBe(true);

    // Proven, not assumed: the documents are back and a new batch could be confirmed.
    const preview = await (await page.request.get(`${API}/preview`)).json();
    expect(preview.data.considered).toBeGreaterThan(0);
  });
});

/**
 * A dead batch must not read like a healthy one.
 *
 * The panel rendered a VOIDED batch identically to a live one — "Contains 2 invoices",
 * created on, started by, held back — while its invoices had already gone back to the pool
 * and its files no longer existed. The only signal was the "(voided)" in the row you
 * clicked from, which is not where you are looking once the panel opens.
 */
test.describe('a voided batch says so', () => {
  test('names the consequence, and offers nothing it cannot deliver', async ({ page }) => {
    await page.goto('/call-center/batch-posting');
    await page.getByRole('heading', { name: 'Batched Invoice', exact: true }).waitFor();

    /*
     * Any voided row will do; this spec's own cleanup leaves at least one behind.
     *
     * waitFor, NOT count(). The heading above is static markup and renders before the list
     * data arrives, so counting rows straight after it answers 0 and the test skips itself
     * — the same trap this file already documents twenty lines up, walked straight into
     * again while writing the fix for it.
     */
    const voided = page.locator('tbody tr', { hasText: '(voided)' }).first();
    const found = await voided
      .waitFor({ state: 'visible', timeout: 8_000 })
      .then(() => true, () => false);
    if (!found) test.skip(true, 'no voided batch in the list');
    await voided.click();

    // The claim that was false: its invoices are NOT in it any more.
    await expect(page.getByText(/Contains \d+ invoices?/)).toHaveCount(0);
    await expect(page.getByText(/went back to the pool/)).toBeVisible();

    // Nothing offered that cannot be delivered.
    await expect(page.getByRole('button', { name: 'Print Carrier Invoices' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Export batch' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download' })).toHaveCount(0);
  });
});

/**
 * PRINT CARRIER INVOICES — legacy's second batch action, through the browser.
 *
 * The first version of this endpoint returned `{"data":…}` under a .pdf filename, because
 * the route had not opted out of the platform's JSON envelope. Mock-based assertions all
 * passed; only the bytes told the truth. So this opens the panel, prints, and checks what
 * the browser actually receives.
 */
/** The newest batch that actually holds documents, in the wanted state. */
async function exportedBatchWithDocuments(
  page: import('@playwright/test').Page,
  status: 'CREATED' | 'EXPORTED' = 'EXPORTED',
): Promise<{ id: string; batchNo: number } | null> {
  const list = await (await page.request.get(`${API}?take=20`)).json();
  const wanted = status === 'CREATED' ? ['CREATED'] : ['COMPLETED', 'PARTIAL'];
  const hit = (list.data.items as Array<{ id: string; batchNo: number; itemCount: number; status: string }>)
    .find((b) => b.itemCount > 0 && wanted.includes(b.status));
  return hit ? { id: hit.id, batchNo: hit.batchNo } : null;
}

test.describe('printing a batch', () => {
  // Hand the documents back, exactly as the suite above does — a spec that eats the demo
  // pool is worse than no spec.
  test.afterAll(async ({ request }) => {
    const res = await request.get(`${API}?take=5`);
    if (!res.ok()) return;
    const { data } = await res.json();
    for (const b of data.items as Array<{ id: string; status: string; uploadedTo365: boolean }>) {
      if (b.uploadedTo365 || !['COMPLETED', 'PARTIAL', 'CREATED'].includes(b.status)) continue;
      await request.post(`${API}/${b.id}/void`, { data: { reason: 'e2e: print test cleanup' } });
    }
  });

  test('prints the batch\'s carrier invoices as one PDF', async ({ page }) => {
    await page.goto('/call-center/batch-posting');
    await page.getByRole('heading', { name: 'Batched Invoice', exact: true }).waitFor();

    /*
     * A batch with DOCUMENTS, not merely one marked Exported.
     *
     * Picking on "Yes" alone found batch 1005 — exported, and empty. The client then
     * correctly refused ("no invoices to print for that carrier") and closed the tab, and
     * the failure read as a broken popup rather than as the test choosing a batch with
     * nothing in it. The list's second column is the document count.
     */
    let target = await exportedBatchWithDocuments(page);
    if (!target) {
      /*
       * MAKE ONE rather than skip.
       *
       * The suite above voids the batch it creates, and beforeAll reclaims the rest — by
       * design, so the pending pool survives a test run. The consequence is that nothing
       * exported is left by the time printing runs, and the test skipped itself while
       * reporting green: the same silent-skip failure this file has already been bitten by
       * twice.
       */
      await page.request.post(`${API}/confirm`, { data: {} });
      const created = await exportedBatchWithDocuments(page, 'CREATED');
      if (created) await page.request.post(`${API}/${created.id}/export`);
      target = await exportedBatchWithDocuments(page);
      await page.reload();
    }
    if (!target) test.skip(true, 'nothing available to batch, so nothing to print');

    const row = page.locator('tbody tr', { hasText: String(target!.batchNo) }).first();
    await row.waitFor({ state: 'visible', timeout: 8_000 });
    await row.click();

    const openPanel = page.getByRole('button', { name: 'Print Carrier Invoices' });
    await expect(openPanel).toBeEnabled();
    await openPanel.click();
    await expect(page.getByText('All carriers')).toBeVisible();

    // Every carrier the batch holds must be offered — the mirror of the shop assertion, and
    // for the same reason: a one-carrier batch made a broken dropdown indistinguishable from
    // thin data.
    const carriers = await (await page.request.get(`${API}/${target!.id}/carriers`)).json();
    const wanted = carriers.data as Array<{ carrier: string }>;
    expect(wanted.length).toBeGreaterThan(0);

    await page.getByRole('radio', { name: 'One carrier' }).check();
    await expect(page.locator('select option')).toHaveCount(wanted.length);
    for (const c of wanted) {
      await expect(page.locator('select option', { hasText: c.carrier })).toHaveCount(1);
    }
    await page.getByRole('radio', { name: 'All carriers' }).check();

    /*
     * The print opens a TAB rather than downloading — printing happens in the browser's own
     * viewer. So the assertion is on the popup's response, not on a download event.
     */
    /*
     * ASSERT THE RESPONSE, NOT THE POPUP'S URL.
     *
     * Two earlier attempts measured the wrong thing. waitForURL failed with ERR_ABORTED and
     * polling popup.url() never left "about:blank" — both because Chromium hands a blob PDF
     * to its built-in viewer, which keeps reporting about:blank as the tab's top-level URL
     * while displaying the document perfectly well. The tab was never broken; the assertion
     * was reading the viewer's internals.
     *
     * Confirmed by hand at the same time: 200, x-document-count 2, application/pdf, and a
     * two-page PDF. So this asserts what is genuinely observable — a tab opens, and the
     * request behind it returns real PDF bytes for a non-zero number of documents.
     *
     * The tab still has to be claimed BEFORE the fetch in the client: window.open after an
     * await loses the user activation and is blocked, which silently turned every print
     * into a file download.
     */
    const [popup, response] = await Promise.all([
      page.waitForEvent('popup'),
      page.waitForResponse((r) => r.url().includes('print/carrier-invoices')),
      page.getByRole('button', { name: 'Print invoices' }).click(),
    ]);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
    // Not zero — an empty PDF opening silently is exactly what this count exists to catch.
    expect(Number(response.headers()['x-document-count'])).toBeGreaterThan(0);
    expect(popup).toBeTruthy();
    await popup.close();
  });

  test('the API serves real PDF bytes, not a JSON envelope', async ({ page }) => {
    // Belt and braces on the bug that actually shipped: check the magic number itself.
    const list = await (await page.request.get(`${API}?take=20`)).json();
    const batch = (list.data.items as Array<{ id: string; itemCount: number }>)
      .find((b) => b.itemCount > 0);
    test.skip(!batch, 'no batch with documents');

    const res = await page.request.get(`${API}/${batch!.id}/print/carrier-invoices`);
    expect(res.ok()).toBe(true);
    expect(res.headers()['content-type']).toContain('application/pdf');
    const body = await res.body();
    expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
});

/**
 * PRINT WORK ORDERS — legacy's other batch action, with the option legacy lacks.
 *
 * Legacy prints all 43 in control-number order, so a shop's work orders scatter (batch 734:
 * Langley's four on pages 1, 6, 12 and 13). Ours groups by shop and can print one shop's
 * packet, which is what makes it usable at 200 invoices.
 */

/**
 * A batch with documents, MAKING one if none is left.
 *
 * The suites above void what they create, by design, so the pool survives a run — which
 * means nothing exported remains by the time the print tests execute. Depending on
 * leftovers made those tests skip themselves while reporting green, which is the failure
 * this file has already been bitten by twice.
 */
async function ensureExportedBatch(
  page: import('@playwright/test').Page,
): Promise<{ id: string; batchNo: number } | null> {
  const existing = await exportedBatchWithDocuments(page);
  if (existing) return existing;

  await page.request.post(`${API}/confirm`, { data: {} });
  const created = await exportedBatchWithDocuments(page, 'CREATED');
  if (created) await page.request.post(`${API}/${created.id}/export`);
  return exportedBatchWithDocuments(page);
}

test.describe('printing work orders', () => {
  test('prints the batch\'s work orders, grouped by shop', async ({ page }) => {
    const target = await ensureExportedBatch(page);
    test.skip(!target, 'nothing available to batch, so nothing to print');

    await page.goto('/call-center/batch-posting');
    await page.getByRole('heading', { name: 'Batched Invoice', exact: true }).waitFor();
    await page.locator('tbody tr', { hasText: String(target!.batchNo) }).first().click();

    const open = page.getByRole('button', { name: 'Print Work Orders' });
    await expect(open).toBeEnabled();
    await open.click();
    await expect(page.getByText('All shops')).toBeVisible();

    /*
     * THE DROPDOWN MUST LIST EVERY SHOP THE BATCH HOLDS.
     *
     * This is the gap that shipped: every live check ran against a batch containing ONE
     * shop, so "All shops" printed one shop and the dropdown offered one option — which
     * looks exactly like broken grouping and is actually just thin data. Asserting against
     * the batch's OWN shop list means the test scales with whatever the batch contains
     * rather than hard-coding a number that is right today.
     */
    const shops = await (await page.request.get(`${API}/${target!.id}/shops`)).json();
    const expected = (shops.data as Array<{ code: string; name: string }>);
    expect(expected.length).toBeGreaterThan(0);

    await page.getByRole('radio', { name: 'One shop' }).check();
    const options = page.locator('select option');
    await expect(options).toHaveCount(expected.length);
    // Named, not just counted — a select of N blank options would satisfy a count.
    for (const sh of expected) {
      await expect(page.locator('select option', { hasText: sh.name })).toHaveCount(1);
    }

    // Back to all shops for the print below.
    await page.getByRole('radio', { name: 'All shops' }).check();

    const [popup, response] = await Promise.all([
      page.waitForEvent('popup'),
      page.waitForResponse((r) => r.url().includes('print/work-orders')),
      // exact: true — getByRole's name match is case-INSENSITIVE by default, so
      // "Print work orders" also matches the "Print Work Orders" toggle above it.
      page.getByRole('button', { name: 'Print work orders', exact: true }).click(),
    ]);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
    expect(Number(response.headers()['x-document-count'])).toBeGreaterThan(0);
    // Legacy's filename shape: work_order_batch_734_2026-08-08.pdf
    expect(response.headers()['content-disposition'])
      .toMatch(/work_order_batch_\d+_\d{4}-\d{2}-\d{2}/);
    expect(popup).toBeTruthy();
    await popup.close();
  });

  test('ONE PAGE PER WORK ORDER — no blank sheet from the running footer', async ({ page }) => {
    /*
     * The footer is drawn in the bottom margin strip, and pdfkit auto-paginates text placed
     * past the bottom margin — so every work order silently gained a blank page carrying
     * only its footer. Batch 734 would have printed 86 sheets for 43 work orders.
     */
    const target = await ensureExportedBatch(page);
    test.skip(!target, 'nothing available to batch, so nothing to print');

    const res = await page.request.get(`${API}/${target!.id}/print/work-orders`);
    expect(res.ok()).toBe(true);
    const pdf = (await res.body()).toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);

    const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pages).toBe(Number(res.headers()['x-document-count']));
  });
});
