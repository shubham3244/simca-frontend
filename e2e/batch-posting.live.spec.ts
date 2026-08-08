import { expect, test } from '@playwright/test';

/**
 * The batch-posting screens against the LIVE backend. No interception.
 *
 * This is the last untested join. The dev gallery proves the components render from props;
 * the mocked spec proves the routes, guard and mapping handle a payload of the right shape —
 * using a payload I wrote; verify-fe-contract.js proves the server produces that shape. What
 * none of them touches is the two halves actually meeting: real rows, through the real API,
 * into the real components, driven by a real session.
 *
 * Every bug this feature produced lived in exactly that seam, so it is worth the setup cost.
 *
 * Requires, and will fail loudly without:
 *   Redis          the JWT blacklist fails CLOSED, so every authed request 500s without it
 *   the backend    on the port Vite proxies to (VITE_DEV_BE_URL)
 *   arranged data  `node arrange-e2e-data.js` in simca-core — a MIXED state, some documents
 *                  exportable and some held, so "N of M" is real rather than one branch
 *
 * It MUTATES: it runs a real batch and marks it uploaded, which is irreversible by design.
 * `arrange-e2e-data.js --undo` puts the database back.
 */

/*
 * EVERY count-bearing matcher below is written `documents?` / `claims?` / `needs?`.
 *
 * These screens singularise correctly at n=1 — "Run batch — 1 document", "1 insurer
 * NEEDS a BC365 customer number", "1 claim ready" — and three of these assertions were
 * originally written against a fixture with several of everything, so they hard-coded
 * the plural and then reported perfectly rendered pages as missing elements the first
 * time a run had exactly one of something. A one-document batch is the ordinary case
 * on a quiet day, not an edge case.
 *
 * It is the same n=1 blindness that shipped 25 wrong strings across these components,
 * arriving from the other direction: there the fixtures were always plural, here the
 * assertions are.
 */
/*
 * The single-shot "Run batch" screen, which MOVED to /batch-posting/run.
 *
 * /call-center/batch-posting is now the legacy-shaped Batched Invoice screen (list left,
 * batch panel right, Confirm then Export batch) — see batch-process.live.spec.ts. This
 * constant pointed at the bare path and every assertion below silently began testing the
 * wrong page the moment the route moved; they look for "Run batch — N documents", which
 * the new screen does not have.
 */
const RUN = '/call-center/batch-posting/run';

test.describe.configure({ mode: 'serial' });

test.describe('batch posting — live', () => {
  test('the run screen loads real preview data behind the ADMIN guard', async ({ page }) => {
    await page.goto(RUN);

    // Admitted, not bounced — the session from auth.setup is a real Redis-backed one.
    // Anchored on RUN rather than a second hand-written copy of the path, so moving the
    // route again cannot leave this asserting the old one while the goto uses the new.
    await expect(page).toHaveURL(new RegExp(`${RUN.replace(/\//g, '\\/')}$`));
    await expect(page.getByRole('heading', { name: 'Next batch — preview' })).toBeVisible();

    // Either the preview sentence or the genuine empty state. Both are correct outcomes for
    // real data; what must NOT appear is a crash or a spinner that never resolves.
    /*
     * `claims? ready`, not the literal plural. The screen singularises correctly at
     * n=1 — "1 claim ready" — so a plural-only matcher reports a perfectly rendered
     * page as a missing element, and the spec's own "did you arrange the data?" hint
     * never gets a chance to fire. That is the n=1 trap this repo keeps meeting, here
     * inverted: the TEST hard-coded the plural.
     */
    const sentence = page.getByText(/claims? ready/);
    const empty = page.getByText('Nothing is waiting to export');
    await expect(sentence.or(empty).first()).toBeVisible({ timeout: 20_000 });

    if (await empty.isVisible()) {
      throw new Error(
        'the pending pool is empty — run `node arrange-e2e-data.js` in simca-core first, ' +
        'otherwise this spec proves only that an empty state renders',
      );
    }

    // The number on the button is what the run will actually emit.
    // documents? — the button singularises at n=1 ("Run batch — 1 document"), and a
    // one-document batch is the ordinary case on a quiet day. Same trap as above.
    await expect(page.getByRole('button', { name: /Run batch — \d+ documents?/ })).toBeVisible();
  });

  test('the exception queue shows the causes really holding documents', async ({ page }) => {
    await page.goto(`${RUN}/exceptions`);
    // The arranged data leaves 2 of 4 claims without a carrier, so this cause is real.
    await expect(page.getByText(/held back by|Nothing is being held back/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Insurer has no BC365 customer number/)).toBeVisible();
  });

  test('the repair paths load their real worklists', async ({ page }) => {
    await page.goto(`${RUN}/insurers`);
    await expect(
      page.getByText(/needs? a BC365 customer number|Every insurer has a BC365 customer number/).first(),
    ).toBeVisible({ timeout: 20_000 });

    await page.goto(`${RUN}/shops`);
    await expect(
      page.getByText(/holding \d+ claims?|Every shop resolves to a vendor account/).first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test('THE GO-LIVE PATH: saving a BC365 number releases the held documents', async ({ page }) => {
    /**
     * The single most important user action in this feature, and the last one that had never
     * been run in a browser.
     *
     * Everything else here is reading. This is the fix: an insurer is holding documents
     * because it has no BC365 customer number, someone types the number, and those documents
     * flow into the next run. It is exactly what the go-live ask is for, so verifying it at
     * the API level and assuming the form works was the wrong place to stop.
     *
     * A run has to happen FIRST: the worklist is driven by excludedRunCount > 0, so an
     * insurer only appears after a run has actually held its documents.
     */
    await page.goto(RUN);
    const run = page.getByRole('button', { name: /Run batch — \d+ documents?/ });
    await expect(run).toBeEnabled({ timeout: 20_000 });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/batch-posting/run') && r.request().method() === 'POST', { timeout: 60_000 }),
      run.click(),
    ]);
    await expect(page.getByText(/documents? emitted/).first()).toBeVisible({ timeout: 60_000 });

    // The insurer that held documents is now on the repair worklist, with a real count.
    await page.goto(`${RUN}/insurers`);
    await expect(page.getByText(/needs? a BC365 customer number/)).toBeVisible({ timeout: 20_000 });
    const heldBefore = Number(/(\d+) claims? (?:are|is) held behind these/.exec(
      await page.locator('body').innerText())?.[1] ?? '0');
    expect(heldBefore, 'no claims held — the arranged data did not reproduce the scenario')
      .toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Add number' }).first().click();

    // The base number is the one that blocks; the US field is an override and must NOT be
    // presented as a second requirement.
    await expect(page.locator('#ins-ca-number')).toBeVisible();
    await expect(page.getByText(/Required —/)).toBeVisible();

    // A leading zero, because that is the case the whole text-not-number design exists for.
    await page.locator('#ins-ca-number').fill('0850881');
    await expect(page.getByText(/leading zeros preserved/)).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/insurers/') && r.request().method() === 'PATCH', { timeout: 30_000 }),
      page.getByRole('button', { name: 'Save insurer' }).click(),
    ]);

    // Names the CONSEQUENCE, not a generic "saved" — how many claims were released.
    //
    // .first() because a successful save says it TWICE by design: a persistent banner on the
    // editor and a transient toast. Both are correct; a bare locator matching both is a
    // strict-mode violation, and this is the third time in this feature's tests I have hit
    // that. Playwright locators here should assume a phrase appears more than once until
    // proven otherwise.
    await expect(page.getByText(/claims? released/).first()).toBeVisible({ timeout: 20_000 });
    // Save disables until dirty again, so a second click cannot re-submit.
    await expect(page.getByRole('button', { name: 'Saved' })).toBeDisabled();

    // THE PROOF. Those documents are no longer held, so the queue shrank.
    await page.goto(`${RUN}/insurers`);
    const bodyAfter = await page.locator('body').innerText();
    const heldAfter = Number(/(\d+) claims? (?:are|is) held behind these/.exec(bodyAfter)?.[1] ?? '0');
    const cleared = /Every insurer has a BC365 customer number/.test(bodyAfter);
    expect(cleared || heldAfter < heldBefore,
      `held count did not drop (${heldBefore} -> ${heldAfter}) and the queue did not clear`).toBeTruthy();
  });

  test('THE GO-LIVE PATH: setting a shop region makes it exportable', async ({ page }) => {
    await page.goto(`${RUN}/shops`);
    const cleared = page.getByText(/Every shop resolves to a vendor account/);
    const holding = page.getByText(/holding \d+ claims?/);
    await expect(cleared.or(holding).first()).toBeVisible({ timeout: 20_000 });
    if (await cleared.isVisible()) {
      test.skip(true, 'no shop is holding documents in this data set — nothing to repair');
    }

    await page.getByRole('button', { name: 'Set region' }).first().click();

    // Unresolved BEFORE, so the panel is genuinely reflecting state rather than a constant.
    await expect(page.getByText('Unresolved')).toBeVisible({ timeout: 20_000 });

    await page.locator('#shop-country').selectOption('CA');
    await page.locator('#shop-province').selectOption('ON');

    // The anti-guessing panel resolves live, before saving — this is what stops someone
    // saving a pair that fails a batch days later.
    await expect(page.getByText('Unresolved')).toHaveCount(0);
    await expect(page.getByText(/from CA \/ ON/)).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/shops/') && r.request().method() === 'PATCH', { timeout: 30_000 }),
      page.getByRole('button', { name: 'Save shop' }).click(),
    ]);
    // Same banner-plus-toast pair as the insurer save.
    await expect(page.getByText(/exportable now/).first()).toBeVisible({ timeout: 20_000 });
  });

  test('running a batch produces a result card, then history and detail agree with it', async ({ page }) => {
    await page.goto(RUN);
    const run = page.getByRole('button', { name: /Run batch — \d+ documents?/ });
    await expect(run).toBeEnabled({ timeout: 20_000 });

    // The label states what it will emit; the result card must agree.
    const label = (await run.textContent()) ?? '';
    const willExport = Number(/(\d+)\s+documents/.exec(label)?.[1] ?? '0');
    expect(willExport, 'nothing to export — arrange data first').toBeGreaterThan(0);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/batch-posting/run') && r.request().method() === 'POST', { timeout: 60_000 }),
      run.click(),
    ]);

    // A terminal card: PARTIAL when something was held, COMPLETED when not. Both are
    // successes and the screen must not present either as an error.
    await expect(page.getByText(/^Batch · /).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/documents? emitted/).first()).toBeVisible();

    // History now knows about it, keyed on START TIME — there is no batch number.
    await page.goto(`${RUN}/history`);
    // getByRole, not getByText: the breadcrumb repeats the page name directly above the
    // title, so a text match finds both and trips strict mode.
    await expect(page.getByRole('heading', { name: 'Batch history' })).toBeVisible({ timeout: 20_000 });
    const firstRow = page.locator('tbody tr[role="button"]').first();
    await expect(firstRow).toBeVisible();
    // "N of M" — itemCount of consideredCount, the pair that needed a new column.
    await expect(firstRow.getByText(/\d+ of \d+/)).toBeVisible();

    // And the CONTROL TOTAL is present rather than NaN — this is the Decimal that used to
    // serialise to `{}` and take the most important number on the screen with it.
    await expect(firstRow.getByText(/[−+-]?[\d,]+\.\d{2}/).first()).toBeVisible();

    await firstRow.click();
    await expect(page).toHaveURL(/\/history\/[0-9a-f-]{36}$/);
    await expect(page.getByText(/^Batch · /).first()).toBeVisible({ timeout: 20_000 });
  });

  test('a document expands and its G/L lines really do SUM to the stated total', async ({ page }) => {
    /*
     * This test used to claim it compared the row total to the panel total and did neither: it
     * asserted a label was visible, then scraped every `.tabular-nums` on the page — which also
     * matches the line-count column — and only checked that SOME cell contained a digit and none
     * said NaN. Any wrong-but-numeric total passed, including a dropped tax line or a flipped
     * sign, and `format.parseAmount` makes NaN structurally impossible anyway, so half the
     * assertion could never fail.
     *
     * Now it adds the lines up. `data-testid` hooks rather than text or utility classes, so the
     * selection is exactly the amounts and exactly the total.
     */
    await page.goto(`${RUN}/history`);
    await page.locator('tbody tr[role="button"]').first().click();
    await expect(page.getByText('G/L lines total').first()).toBeVisible({ timeout: 20_000 });

    const twist = page.getByRole('button', { name: /Show G\/L lines/ }).first();
    await expect(twist).toBeVisible();
    await twist.click();

    const totalCell = page.getByTestId('gl-total').first();
    await expect(totalCell).toBeVisible();

    // U+2212 MINUS is deliberate in the formatter, so normalise it before parsing.
    const num = (t: string) => Number(t.replace(/−/g, '-').replace(/,/g, '').trim());

    const lineTexts = await page.getByTestId('gl-line-amount').allTextContents();
    expect(lineTexts.length, 'no G/L line amounts were rendered').toBeGreaterThan(0);

    const lines = lineTexts.map(num);
    expect(lines.every((n) => Number.isFinite(n)), `unparseable amount in ${lineTexts.join(', ')}`)
      .toBeTruthy();

    const stated = num(await totalCell.innerText());
    const summed = Math.round(lines.reduce((s, n) => s + n, 0) * 100) / 100;
    // The whole point of the expander: an operator opens it to avoid adding ten numbers by hand,
    // so the figure it shows has to be those ten numbers.
    expect(summed, `lines ${lineTexts.join(' + ')} do not add to the stated ${stated}`)
      .toBeCloseTo(stated, 2);
  });

  test('downloading a file works AND the backend survives it', async ({ page }) => {
    await page.goto(`${RUN}/history`);
    await page.locator('tbody tr[role="button"]').first().click();

    const download = page.getByRole('button', { name: /Download/ }).first();
    await expect(download).toBeVisible({ timeout: 20_000 });

    const [saved] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      download.click(),
    ]);
    // The server's own filename, so the mark-uploaded dialog cannot name a different file.
    expect(saved.suggestedFilename()).toMatch(/^(CA|US)_(AP|AR)_\d{8}_\d{4}\.csv$/);

    // BOTH files, not just the first. They are a PAIR — AP pays the shop, AR bills the
    // carrier — and finance imports both; verifying one and claiming both is how a broken
    // second download reaches production. They must also be DIFFERENT files.
    const second = page.getByRole('button', { name: /Download/ }).nth(1);
    await expect(second).toBeVisible();
    const [saved2] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      second.click(),
    ]);
    expect(saved2.suggestedFilename()).toMatch(/^(CA|US)_(AP|AR)_\d{8}_\d{4}\.csv$/);
    expect(saved2.suggestedFilename()).not.toBe(saved.suggestedFilename());

    // THE CRASH CHECK. A bare @Res() on this route killed the process on exactly this
    // request — 200 delivered, then gone. If it is still alive, the next call succeeds.
    const me = await page.request.get('/api/v1/auth/me');
    expect(me.ok(), 'the backend died after a successful download').toBeTruthy();
  });

  test('voiding through the dialog returns the documents and refuses the download after', async ({ page }) => {
    /**
     * Voids the batch the run test created, rather than making its own.
     *
     * The first attempt ran a fresh batch here and SKIPPED, because the earlier tests had
     * already consumed every pending entry — and a skipped test reads as a passing one in a
     * summary while verifying nothing. Voiding the existing batch is also the truer
     * sequence: a void RETURNS its documents to the pool, which is exactly what gives the
     * upload test below something to run.
     */
    await page.goto(`${RUN}/history`);
    await page.locator('tbody tr[role="button"]').first().click();
    await expect(page.getByRole('button', { name: /Void batch/ })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Void batch/ }).click();

    // The reason is genuinely required: the confirm stays disabled until one is typed, and
    // "wrong" is not something a person reading history in six months can act on.
    const confirm = page.getByRole('button', { name: 'Void batch', exact: true });
    await expect(confirm).toBeDisabled();
    await page.locator('#void-reason').fill('live e2e — verifying the void path');
    await expect(confirm).toBeEnabled();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/void') && r.request().method() === 'POST', { timeout: 30_000 }),
      confirm.click(),
    ]);

    // History now shows it voided, and its files are marked invalid rather than absent —
    // "no files" would be a different fact (nothing was ever written).
    await page.goto(`${RUN}/history`);
    const voided = page.locator('tbody tr[role="button"]', { hasText: 'VOIDED' }).first();
    await expect(voided).toBeVisible({ timeout: 20_000 });
    await expect(voided.getByText('Files no longer valid')).toBeVisible();

    // And the documents really came back: the preview can offer them again.
    await page.goto(RUN);
    await expect(page.getByRole('button', { name: /Run batch — \d+ documents?/ }))
      .toBeEnabled({ timeout: 20_000 });
  });

  test('marking uploaded is gated, irreversible, and REMOVES void from the DOM', async ({ page }) => {
    // Runs its own batch on the documents the void just released — the void test leaves the
    // newest history row VOIDED, which has nothing to upload.
    await page.goto(RUN);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/batch-posting/run') && r.request().method() === 'POST', { timeout: 60_000 }),
      page.getByRole('button', { name: /Run batch — \d+ documents?/ }).click(),
    ]);
    await expect(page.getByText(/documents? emitted/).first()).toBeVisible({ timeout: 60_000 });

    await page.goto(`${RUN}/history`);
    await page.locator('tbody tr[role="button"]').first().click();

    await expect(page.getByRole('button', { name: /Void batch/ })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Mark uploaded/ }).click();

    const commit = page.getByRole('button', { name: 'Mark uploaded', exact: true });
    await expect(commit).toBeDisabled();
    await expect(commit).not.toBeFocused();       // the one irreversible action in the product

    const boxes = page.locator('input[type="checkbox"]');
    await boxes.nth(0).check();
    await expect(commit).toBeDisabled();          // one is not enough
    await boxes.nth(1).check();
    await expect(commit).toBeEnabled();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/uploaded') && r.request().method() === 'POST', { timeout: 30_000 }),
      commit.click(),
    ]);

    // UPLOADED joins the status rather than replacing it.
    //
    // { exact: true } because getByText is case-INSENSITIVE substring by default, and the
    // page legitimately contains "Mark uploaded…", "Download both files … mark this batch
    // uploaded" and a success toast saying "Marked uploaded". I documented this trap in the
    // mocked spec and then walked straight into it again here; the pill is the only element
    // whose ENTIRE text is the word.
    await expect(page.getByText('UPLOADED', { exact: true })).toBeVisible({ timeout: 20_000 });
    // REMOVED, not disabled — a greyed control that errors teaches people to click through.
    await expect(page.getByRole('button', { name: /Void batch/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Mark uploaded/ })).toHaveCount(0);
    // The files and documents persist: this is when reconciliation happens.
    await expect(page.getByRole('button', { name: /Download/ }).first()).toBeVisible();
  });

  test('an uploaded batch can no longer be voided, and history says so', async ({ page }) => {
    await page.goto(`${RUN}/history`);
    // The batch just uploaded shows a TIMESTAMP in the Uploaded column, not "Not yet" —
    // that column is the whole reason this screen exists.
    const rows = page.locator('tbody');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    const all = (await rows.allInnerTexts()).join(String.fromCharCode(10));
    expect(all, 'the uploaded batch should be dated, not "Not yet"').toMatch(/\d{1,2} \w{3}, \d{1,2}:\d{2}/);

    /*
     * No placeholder leaked into any row.
     *
     * The previous version of this asserted
     *   getByText(/Not yet/).first().or(page.locator('tbody'))
     * which is a TAUTOLOGY — it passes whenever a tbody exists, so it verified nothing while
     * looking like a real check. It also tripped strict mode, because this table renders one
     * <tbody> per row so the void reason can span all columns; a bare locator('tbody')
     * matches several. Scanning every row's text is both honest and what was intended.
     *
     * These three strings are the visible signature of the bugs this feature actually had:
     * NaN from summing string amounts, undefined from a renamed field, and [object Object]
     * from the Decimal that serialised to {}.
     */
    for (const bad of ['nan', 'undefined', '[object object]']) {
      expect(all.toLowerCase(), `a row rendered "${bad}"`).not.toContain(bad);
    }
  });
});
