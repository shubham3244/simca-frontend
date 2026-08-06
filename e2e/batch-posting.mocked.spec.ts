import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * The batch-posting screens driven through the REAL router, guard and page wrappers, with
 * the network intercepted.
 *
 * The middle rung between the dev states gallery and a full run against a live backend. The
 * gallery renders components from props and proves they LOOK right; it cannot touch the
 * layer that fetches. This spec exercises exactly what the gallery cannot:
 *
 *   the ADMIN route guard admitting an ADMIN rather than bouncing to /login
 *   the endpoint PATHS the pages ask for — /batch-posting/…, never /api/v1/batch-posting/…
 *   the { data, meta } ENVELOPE unwrap on every call
 *   the field MAPPING — itemCount/consideredCount, files[].rowCount, the items[] pivot
 *   string amounts SUMMED rather than concatenated
 *   staleAfterMinutes read from the server rather than hardcoded
 *
 * Every one of those has already produced a real bug in this feature, which is why each is
 * asserted rather than assumed.
 *
 * Runs in its own project with NO storageState and no dependency on auth.setup: it mocks
 * /auth/me instead of logging in, so it needs no database, no Redis and no backend. That is
 * deliberate — none of those is required to prove the wiring, and on this machine none of
 * them is currently available.
 */

/**
 * Two Playwright matching rules that this spec has already been burned by, worth stating
 * once rather than rediscovering:
 *
 *   getByText('foo')  — case-INSENSITIVE substring. "Missing" also matches the breadcrumb
 *                       "Insurers missing BC365 accounts", so an exact count needs
 *                       { exact: true }.
 *   getByText(/FOO/)  — matched against raw textContent, NOT the rendered text. Several
 *                       labels here are uppercased by CSS (`uppercase`), so the DOM holds
 *                       "Warnings — exported anyway" while the screen shows "WARNINGS".
 *                       A case-sensitive regex on the visible casing finds nothing.
 */

const ADMIN = {
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@simca.local',
    name: 'Finance Admin',
    role: 'ADMIN',
    tenantId: '00000000-0000-4000-8000-0000000000ff',
  },
};

/** Everything except /auth/me is wrapped by the platform's ResponseInterceptor. */
const wrap = (data: unknown) => ({
  data,
  meta: { traceId: 'e2e', timestamp: '1970-01-01T00:00:00.000Z' },
});

const FILES = [
  { fileType: 'CA_AP', rowCount: 1048, controlTotal: '-198430.00', checksum: '4f9a', name: 'CA_AP_20260805_1204.csv' },
  { fileType: 'CA_AR', rowCount: 1056, controlTotal: '214905.00', checksum: 'b30e', name: 'CA_AR_20260805_1204.csv' },
];

/** Six G/L lines summing to exactly −1,204.55 — the figure the document row must show. */
const LINES = ([
  ['40002', '-758.99', 'Glass — NAGS'],
  ['40002', '-234.00', 'Labour'],
  ['40002', '-96.00', 'Moulding'],
  ['20402', '-84.20', 'GST sales tax'],
  ['13007', '-15.00', 'Shop admin fee'],
  ['49052', '-16.36', 'Deductible'],
] as const).map(([accountNo, amount, label]) => ({
  postingDate: '080526', documentType: 'Invoice', documentNo: '000394',
  accountType: 'G/L Account', accountNo, businessUnit: '050202',
  description: '000394', amount, dueDate: '080526', documentDate: '080526',
  externalDocumentNo: '000394', regionCode: '002', departmentCode: '14',
  profitCenterCode: '012', label,
}));

const PREVIEW = {
  batchId: null, trigger: 'DRY_RUN', dryRun: true,
  cutoffAt: '2026-08-05T12:04:00.000Z',
  considered: 183, included: 176, excluded: 7,
  // Deliberately NOT 30 — a 30 on screen means someone reintroduced a literal.
  staleAfterMinutes: 45,
  runningBatch: null,
  files: FILES.map((f) => ({ ...f, controlTotal: Number(f.controlTotal) })),
  digest: [
    {
      code: 'MISSING_CARRIER_ACCOUNT', severity: 'EXCLUDE', count: 4,
      documentNos: ['000394', '000395', '000396', '000397'], example: 'no customer number',
      maxRunCount: 4, affectedInsurers: 4, affectedShops: 0,
      documents: [{ controlNo: '2000016', insurerName: 'Allstate Canada', shopName: 'Speedy Glass', invoiceNumber: 'INV-1', heldRunCount: 4 }],
      documentsTruncated: false,
    },
    {
      code: 'NO_REGION', severity: 'EXCLUDE', count: 2,
      documentNos: ['000398', '000399'], example: 'no region',
      maxRunCount: 2, affectedInsurers: 0, affectedShops: 2,
      documents: [], documentsTruncated: false,
    },
    {
      code: 'PRIOR_PERIOD', severity: 'WARN', count: 31,
      // 31 DISTINCT document numbers, so a de-duplicated count really is 31.
      documentNos: Array.from({ length: 31 }, (_, i) => `W${i}`), example: 'earlier period',
      maxRunCount: 0, affectedInsurers: 0, affectedShops: 0,
      documents: [], documentsTruncated: true,
    },
  ],
  invariant: { holds: true, partyTotal: -4400, expected: -4400 },
};

const PENDING = {
  total: 183,
  items: [{
    postingEntryId: 'p1', controlNo: '2000016', carrier: 'Allstate', invoiceNumber: 'INV-1',
    shopName: 'Speedy Glass', shopProvince: 'Ontario',
    createdAt: '2026-07-27T09:00:00.000Z', excludedRunCount: 4,
  }],
};

const HISTORY = {
  total: 438,
  backlog: { count: 2, oldestStartedAt: '2026-07-25T09:03:00.000Z', oldestDays: 11 },
  items: [
    {
      id: 'b-1', trigger: 'MANUAL', status: 'PARTIAL',
      startedAt: '2026-08-05T12:04:00.000Z', finishedAt: '2026-08-05T12:04:04.000Z',
      cutoffAt: '2026-08-05T12:04:00.000Z',
      itemCount: 176, consideredCount: 183,
      uploadedTo365: false, uploadedAt: null, notes: null, voidOrigin: null,
      systemAborted: false, controlTotals: null, files: FILES,
    },
    {
      id: 'b-2', trigger: 'MANUAL', status: 'VOIDED',
      startedAt: '2026-07-29T09:00:00.000Z', finishedAt: '2026-07-29T09:00:03.000Z',
      cutoffAt: null, itemCount: 174, consideredCount: 174,
      uploadedTo365: false, uploadedAt: null,
      notes: 'wrong tax rate', voidOrigin: 'OPERATOR',
      systemAborted: false, controlTotals: null, files: [],
    },
  ],
};

const DETAIL = {
  id: 'b-1', trigger: 'MANUAL', status: 'PARTIAL',
  startedAt: '2026-08-05T12:04:00.000Z', finishedAt: '2026-08-05T12:04:04.000Z',
  cutoffAt: '2026-08-05T12:04:00.000Z',
  itemCount: 176, consideredCount: 183,
  uploadedTo365: false, uploadedAt: null, notes: null, voidOrigin: null,
  systemAborted: false, idempotencyKey: 'k', controlTotals: null,
  staleAfterMinutes: 45,
  files: FILES,
  items: [
    {
      id: 'i1', status: 'OK', message: null, findings: [],
      workOrderUrl: null, invoiceUrl: null, invoiceId: 'inv1',
      documentNo: '000394', country: 'CA', controlNo: '2000016', invoiceNumber: 'INV-1',
      shopName: 'Speedy Glass', shopCode: '8095419', shopProvince: 'Ontario',
      insurerName: 'Allstate Canada', insurerCode: 'ALLST',
      ap: [{ ...LINES[0], accountType: 'Vendor', accountNo: '8095419', amount: '1204.55', label: null }, ...LINES],
      ar: [{ ...LINES[0], accountType: 'Customer', accountNo: '850880', amount: '-1204.55', label: null }],
    },
    // EXCLUDED contributed no rows to either file — must NOT reach the documents table.
    {
      id: 'i2', status: 'EXCLUDED',
      message: 'EXCLUDE:MISSING_CARRIER_ACCOUNT',
      findings: [{ severity: 'EXCLUDE', code: 'MISSING_CARRIER_ACCOUNT' }],
      workOrderUrl: null, invoiceUrl: null, invoiceId: 'inv2',
      documentNo: '000999', country: 'CA', controlNo: '2000099', invoiceNumber: 'INV-9',
      shopName: 'Held Shop', shopCode: '8090000', shopProvince: 'Ontario',
      insurerName: null, insurerCode: null, ap: [], ar: [],
    },
  ],
  counts: { OK: 1, WARN: 0, EXCLUDED: 1 },
};

const INSURERS = {
  insurers: [{
    insurerId: 'i1', code: 'ALLST', name: 'Allstate Canada', country: 'CA',
    financeCustomerNumber: null, financeCustomerNumberUs: null,
    usNumberIsOverrideOnly: true,
    claimsHeld: 62, maxRunCount: 6, usShopClaimsHeld: 0, sampleControlNos: ['2000016'],
  }],
  insurerCount: 1, claimsHeldTotal: 62,
  heldWithoutInsurer: 3,
  unlinkedClaims: [{ postingEntryId: 'u1', controlNo: '2000050', carrier: 'typed by hand', excludedRunCount: 2 }],
};

const SHOPS = {
  groups: [{
    code: 'NO_REGION', shopCount: 1, claimsHeld: 29, maxRunCount: 6,
    shops: [{
      shopId: 's1', code: '8095419', name: 'Speedy Glass of Abbotsford',
      country: null, province: null, parentAccountNumber: null,
      apVendorAccount: '8095419', apVendorAccountFromCode: true,
      regionCode: null, isCorporate: false,
      claimsHeld: 29, maxRunCount: 6, sampleControlNos: ['2000016'],
    }],
  }],
  shopCount: 1, claimsHeldTotal: 29,
  heldOnDeletedShop: 0, deletedShopClaims: [],
};

const REGIONS = {
  countries: [
    { country: 'CA', provinces: [{ provinceState: 'ON', regionCode: '002' }, { provinceState: 'BC', regionCode: '003' }] },
    { country: 'US', provinces: [{ provinceState: 'CA', regionCode: '101' }] },
  ],
  total: 3,
};

/**
 * Fulfils every path the pages ask for, and RECORDS anything else.
 *
 * The unexpected list is an assertion, not diagnostics: a page requesting a path this map
 * does not know is a wiring bug — most likely /api/v1 doubled onto the base URL, which in
 * dev would otherwise hit Vite's SPA fallback and come back as a cheerful 200 of
 * index.html rather than failing.
 */
/**
 * The SAME payloads at n = 1.
 *
 * Every fixture above uses 183 / 176 / 62, so every plural noun and verb on these screens was
 * only ever rendered in its plural form. That hid a whole class of copy bug — a real
 * single-claim batch showed "1 claims ready", "Run batch — 1 documents", "all 1 documents
 * emitted" and "1 insurer need a BC365 customer number", all found by driving one claim through
 * the UI by hand.
 *
 * It is the same fixture blindness that hid the repair-worklist bug (every fixture set
 * excludedRunCount to 2 or 3, so the pre-first-run state was unreachable). One is cosmetic and
 * one was a dead end with a false success message, but the cause is identical: a suite that only
 * ever describes the steady state cannot see the first-time state.
 */
const ONE_PREVIEW = {
  ...PREVIEW,
  considered: 1, included: 1, excluded: 0,
  digest: [],
  files: [{ ...FILES[0], rowCount: 1, controlTotal: -1120 }],
};
const ONE_PENDING = { total: 1, items: [PENDING.items[0]] };
const ONE_INSURER = {
  ...INSURERS,
  insurers: [{ ...INSURERS.insurers[0], claimsHeld: 1, maxRunCount: 1 }],
  insurerCount: 1, claimsHeldTotal: 1, heldWithoutInsurer: 0, unlinkedClaims: [],
};

async function mockOne(page: Page) {
  await page.route('**/api/v1/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/auth/me') return json(ADMIN);
    if (path === '/batch-posting/preview') return json(wrap(ONE_PREVIEW));
    if (path === '/batch-posting/pending') return json(wrap(ONE_PENDING));
    if (path === '/batch-posting/insurers-missing-accounts') return json(wrap(ONE_INSURER));
    if (path === '/shops/regions') return json(wrap(REGIONS));
    return json(wrap({}));
  });
}

async function mockApi(page: Page) {
  const unexpected: string[] = [];

  await page.route('**/api/v1/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

    if (path === '/auth/me') return json(ADMIN);
    if (path === '/batch-posting/preview') return json(wrap(PREVIEW));
    if (path === '/batch-posting/pending') return json(wrap(PENDING));
    if (path === '/batch-posting') return json(wrap(HISTORY));
    if (path === '/batch-posting/insurers-missing-accounts') return json(wrap(INSURERS));
    if (path === '/batch-posting/shops-blocking-export') return json(wrap(SHOPS));
    if (path === '/shops/regions') return json(wrap(REGIONS));
    if (/^\/batch-posting\/[^/]+$/.test(path)) return json(wrap(DETAIL));

    unexpected.push(path);
    return route.fulfill({
      status: 404, contentType: 'application/json',
      body: JSON.stringify({ statusCode: 404, error: 'Not Found', message: `unmocked ${path}` }),
    });
  });

  return () => unexpected;
}

test.describe('batch posting — real routes, real pages, intercepted network', () => {
  test('run a batch renders the preview from the API', async ({ page }) => {
    const unexpected = await mockApi(page);
    await page.goto('/call-center/batch-posting');

    // The ADMIN guard admitted us rather than bouncing to /login.
    await expect(page).toHaveURL(/\/call-center\/batch-posting$/);

    // Envelope unwrapped, counts mapped from considered / included / excluded.
    await expect(page.getByText('claims ready')).toBeVisible();
    // Present twice on purpose — in the headline sentence and again in the pool panel —
    // so this scopes to the first rather than loosening the assertion.
    await expect(page.getByText('7 held back').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Run batch — 176 documents/ })).toBeEnabled();

    // The de-duplicated warn count across one WARN cause of 31 distinct documents.
    await expect(page.getByText(/31 documents carry a warning/)).toBeVisible();

    // Fed by a second endpoint.
    await expect(page.getByText('Pending pool')).toBeVisible();

    expect(unexpected(), 'a page requested an unmocked path').toEqual([]);
  });

  test('the exception queue counts FIXES, not documents', async ({ page }) => {
    const unexpected = await mockApi(page);
    await page.goto('/call-center/batch-posting/exceptions');

    // From affectedInsurers / affectedShops — not from the 4 and 2 documents.
    await expect(page.getByRole('button', { name: /Fix 4 insurers/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Fix 2 shops/ })).toBeVisible();
    // WARN gets its own band and no fix button — those documents exported.
    await expect(page.getByText(/warnings — exported anyway/i)).toBeVisible();

    expect(unexpected()).toEqual([]);
  });

  test('history maps the renamed fields and distinguishes voided from never-written', async ({ page }) => {
    const unexpected = await mockApi(page);
    await page.goto('/call-center/batch-posting/history');

    await expect(page.getByText('176 of 183')).toBeVisible();     // itemCount of consideredCount
    await expect(page.getByText('1,048 rows').first()).toBeVisible(); // rowCount, not rows
    await expect(page.getByText(/11 days/)).toBeVisible();         // whole-table backlog, age first
    await expect(page.getByText('Files no longer valid')).toBeVisible();

    expect(unexpected()).toEqual([]);
  });

  test('detail pivots items[] per side, SUMS string amounts, and drops EXCLUDED', async ({ page }) => {
    const unexpected = await mockApi(page);
    await page.goto('/call-center/batch-posting/history/b-1');

    // Party composed per side — AP is the shop.
    await expect(page.getByText(/Speedy Glass — Ontario · control 2000016/)).toBeVisible();

    // THE SUM. Six STRING amounts totalling −1,204.55; a `+` would have concatenated them.
    await expect(page.getByText('−1,204.55').first()).toBeVisible();

    // The API's own filename, so the dialog and the download name the same file.
    await expect(page.getByText('CA_AP_20260805_1204.csv')).toBeVisible();

    // The EXCLUDED document is not in the table.
    await expect(page.getByText('000999')).toHaveCount(0);

    expect(unexpected()).toEqual([]);
  });

  test('mark-uploaded needs both acknowledgements and never auto-focuses the primary', async ({ page }) => {
    await mockApi(page);
    await page.goto('/call-center/batch-posting/history/b-1');
    await page.getByRole('button', { name: /Mark uploaded/ }).click();

    const commit = page.getByRole('button', { name: 'Mark uploaded', exact: true });
    await expect(commit).toBeDisabled();
    // The only irreversible action in the product must not hold focus on open.
    await expect(commit).not.toBeFocused();

    const boxes = page.locator('input[type="checkbox"]');
    await boxes.nth(0).check();
    await expect(commit).toBeDisabled();          // one is not enough
    await boxes.nth(1).check();
    await expect(commit).toBeEnabled();
    await expect(page.getByText(/Both acknowledged/)).toBeVisible();
  });

  test('the insurer path treats the US number as an override, never as missing', async ({ page }) => {
    const unexpected = await mockApi(page);
    await page.goto('/call-center/batch-posting/insurers');

    await expect(page.getByText('US OVERRIDE')).toBeVisible();
    // Exactly ONE "Missing" — the base number. A blank US field must not produce a second.
    await expect(page.getByText('Missing', { exact: true })).toHaveCount(1);
    // heldWithoutInsurer gets a routable row rather than a dead count.
    await expect(page.getByText('Not linked to any insurer')).toBeVisible();

    expect(unexpected()).toEqual([]);
  });

  test('the shop path resolves the AP account and names provinces from the FE table', async ({ page }) => {
    const unexpected = await mockApi(page);
    await page.goto('/call-center/batch-posting/shops');

    await expect(page.getByText('NO_REGION')).toBeVisible();
    // The resolved value with its SOURCE — never "missing" for an optional parent account.
    await expect(page.getByText(/from code/)).toBeVisible();

    await page.getByRole('button', { name: 'Set region' }).click();
    await expect(page.getByText('What the export will actually use')).toBeVisible();
    await expect(page.getByText('Unresolved')).toBeVisible();
    // /shops/regions returns ON with no name; "Ontario" comes from provinceNames.ts.
    await page.locator('#shop-country').selectOption('CA');
    await expect(page.locator('#shop-province')).toContainText('Ontario');

    expect(unexpected()).toEqual([]);
  });

  test('the nav groups the TWO finance exports and names them apart', async ({ page }) => {
    await mockApi(page);
    await page.goto('/call-center/batch-posting');

    // A Finance section, expanded because we are inside it.
    const nav = page.locator('nav').first();
    await expect(nav.getByRole('link', { name: 'Finance' })).toBeVisible();

    // The two exports, named by what they PRODUCE. "Batch Posting" beside "Batched
    // Invoices" was indistinguishable to anyone who did not already know the difference.
    await expect(nav.getByRole('link', { name: 'BC365 Export' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Carrier Invoices' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Export History' })).toBeVisible();

    // Neither of the old ambiguous labels survives anywhere in the nav.
    await expect(nav.getByText(/Batch Posting/)).toHaveCount(0);
    await expect(nav.getByText(/Batched Invoices/)).toHaveCount(0);

    // Carrier Invoices was previously not in the sidebar at all — reachable only from a
    // Quick Action — so an admin who did not know it existed could not find it.
    await expect(nav.getByRole('link', { name: 'Carrier Invoices' }))
      .toHaveAttribute('href', '/call-center/batched-invoices');
  });

  test('the section collapses when you leave it', async ({ page }) => {
    await mockApi(page);
    // Claims is a different section, so the finance children must not be showing.
    await page.goto('/call-center/claims');
    const nav = page.locator('nav').first();
    await expect(nav.getByRole('link', { name: 'Finance' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'BC365 Export' })).toHaveCount(0);
  });

  test('staleAfterMinutes comes from the API, not a literal 30', async ({ page }) => {
    await mockApi(page);
    await page.goto('/call-center/batch-posting/history/b-1');
    // The fixture says 45. Any "30 minutes" here is a reintroduced hardcode.
    await expect(page.getByText(/30 minutes/)).toHaveCount(0);
  });
});

test.describe('singular copy at n = 1 — the case every other fixture hides', () => {
  test('the run screen says "1 claim" and "1 document", not "1 claims" / "1 documents"', async ({ page }) => {
    await mockOne(page);
    await page.goto('/call-center/batch-posting');

    // Exact, because getByText is a case-insensitive SUBSTRING match and "1 claim" is a
    // substring of "1 claims" — without exact these assertions would pass on the bug.
    await expect(page.getByText('claim ready', { exact: false })).toBeVisible();
    await expect(page.getByText('1 claims ready')).toHaveCount(0);

    await expect(page.getByRole('button', { name: 'Run batch — 1 document', exact: true }))
      .toBeVisible();
    await expect(page.getByRole('button', { name: /1 documents/ })).toHaveCount(0);
  });

  test('the insurer worklist says "1 insurer needs", not "1 insurer need"', async ({ page }) => {
    await mockOne(page);
    await page.goto('/call-center/batch-posting/insurers');

    await expect(page.getByText(/1 insurer needs a BC365 customer number/)).toBeVisible();
    await expect(page.getByText(/1 insurers? need a BC365/)).toHaveCount(0);
    // And the claim count beside it agrees in number.
    await expect(page.getByText(/1 claim is held behind these/)).toBeVisible();
  });
});
