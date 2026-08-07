import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { TotalsPanel } from './TotalsPanel';
import { claimsApi } from '../api/claims.api';

/**
 * "Invoice audited" — the explicit sign-off, its two modals, and the locked state.
 *
 * Reproduces the legacy SIMCA flow the product owner asked for: totals agree →
 * press "Invoice audited" → if no copy of the shop's invoice is on file, a modal
 * says so → otherwise an Audit Confirmation modal with a tick-box → confirm →
 * the button turns green and the claim shows "Audited by x : date".
 *
 * WHAT THESE ARE REALLY GUARDING. The backend refuses every one of these
 * preconditions itself, so none of this is the security boundary. What it IS is
 * the difference between a CSR who knows what to do next and one staring at a
 * button that does nothing — which is the entire reason the legacy system popped
 * a modal instead of grey ing the control out.
 */

vi.mock('../api/claims.api', () => ({
  claimsApi: { getPricingPreview: vi.fn() },
}));

/** BC claim: 100 pre-tax + GST 5 + PST 7 = system total 112. */
const bcPreview = () => ({
  rule: {
    id: 'r1', version: 1, name: 'BCAA Insurance - Extenso default',
    calibration: { static: 0, dynamic: 0, double: 0 },
    glassLaborRate: 137, defaultHourlyRate: 65, kitFlatByHours: {},
  },
  lines: [{
    id: 'l1', partNumber: 'DW01', description: 'Windshield', lineType: 'GLASS',
    quantity: 1, linkedToPartId: null, glassCategory: 'WINDSHIELD',
    listPrice: 100, shopPrice: 100, carrierPrice: 100, taxable: true,
  }],
  labour: [],
  subtotals: {
    glass: 100, adhesive: 0, moulding: 0, hardware: 0, calibration: 0,
    labour: 0, repair: 0, credit: 0, materials: 100, labor: 0,
  },
  preTaxAmount: 100, adminFee: 0, adminFeeKind: 'NONE',
  tax: {
    components: [
      { name: 'GST', rate: 5, base: 'PRE_TAX', amount: 5 },
      { name: 'PST', rate: 7, base: 'PRE_TAX', amount: 7 },
    ],
    total: 12,
  },
  total: 112, deductible: 0, appliedDeductible: 0, deductibleExceedsCost: false, totalDue: 112,
});

const mockPreview = claimsApi.getPricingPreview as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  mockPreview.mockResolvedValue(bcPreview());
});

const AUDITED = { at: '2026-07-15T12:08:08.000Z', by: 'mmamulpet@fixnetwork.com' };

/**
 * Fill the right column until the audit is actually pressable.
 *
 * The audit inherited the readiness gate the Generate button used to own — it is
 * the only commit action now, so the shop's invoice number and amount have to be
 * keyed before it does anything. The date defaults to today. Every test below that
 * means to CLICK the button goes through here; the ones that only check what is on
 * screen deliberately do not.
 */
async function keyTheShopInvoice(amount = '112') {
  const shopCol = within(await screen.findByTestId('shop-invoice-col'));
  fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: 'SI-9001' } });
  fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: amount } });
}

describe('the audit button appears only when there is something to audit', () => {
  it('appears with NO invoice — the invoice is the audit\'s output, not its entry fee', async () => {
    /*
     * This test asserted the opposite until 2026-08-08 ("is absent before an
     * invoice has been generated"). Akash removed the manual Generate button and
     * the invoice is issued by the audit, so requiring one first is now backwards.
     * It was also the precise cause of the confusion in manual testing the day
     * before: the tester looked for the audit button, found nothing, and nothing
     * on screen explained that Generate had to come first.
     */
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} />);
    expect(await screen.findByTestId('audit-button')).toBeInTheDocument();
  });

  it('is absent in a read-only view that supplies no onAudit', async () => {
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} />);
    await screen.findByTestId('shop-invoice-col');
    expect(screen.queryByTestId('audit-button')).not.toBeInTheDocument();
  });

  it('renders WITHOUT waiting for a shop amount, but disabled and saying why', async () => {
    /*
     * The bug this pins. The rest of the right column only renders once
     * `variance.started` — local state, empty on every fresh page load. Hanging the
     * audit block off that branch would mean a claim reopened the next morning
     * showed "Enter the shop amount to compare it against the system total" and no
     * way to audit, with no clue that anything was missing.
     *
     * Disabled rather than hidden, with the reason beside it: the CSR can see the
     * control exists and what it is waiting for.
     */
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} />);
    expect(await screen.findByTestId('audit-button')).toBeDisabled();
    expect(screen.getByText(/shop’s invoice number and date/i)).toBeInTheDocument();
  });

  it('enables once the figures are keyed', async () => {
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} />);
    await keyTheShopInvoice();
    await waitFor(() => expect(screen.getByTestId('audit-button')).toBeEnabled());
  });

  it('warns that an un-audited claim will not reach finance', async () => {
    // Opening the posting entry moved from generate to audit, so an
    // invoiced-but-unaudited claim now sits still. Nobody chases what they do not
    // know has stopped.
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} />);
    expect(await screen.findByText(/will not reach the finance batch/i)).toBeInTheDocument();
  });
});

describe('"A shop invoice is required."', () => {
  it('pops the requirement instead of auditing when no copy is on file', async () => {
    const onAudit = vi.fn();
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={onAudit} hasShopInvoiceDoc={false} />,
    );
    await keyTheShopInvoice();
    fireEvent.click(await screen.findByTestId('audit-button'));

    expect(await screen.findByText(/a shop invoice is required/i)).toBeInTheDocument();
    expect(onAudit).not.toHaveBeenCalled();
    // And NOT the confirmation — the CSR must not be able to tick past a missing
    // document and meet the refusal as a server error afterwards.
    expect(screen.queryByTestId('audit-confirm-checkbox')).not.toBeInTheDocument();
  });

  it('offers a way to the documents card rather than just saying no', async () => {
    const onGoToDocuments = vi.fn();
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()}
        hasShopInvoiceDoc={false} onGoToDocuments={onGoToDocuments} />,
    );
    await keyTheShopInvoice();
    fireEvent.click(await screen.findByTestId('audit-button'));
    fireEvent.click(await screen.findByRole('button', { name: /go to documents/i }));
    expect(onGoToDocuments).toHaveBeenCalled();
  });

  it('says so up front, before the CSR clicks anything', async () => {
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} hasShopInvoiceDoc={false} />,
    );
    await keyTheShopInvoice();
    expect(await screen.findByText(/copy of the shop’s invoice is needed/i)).toBeInTheDocument();
  });
});

describe('the Audit Confirmation modal', () => {
  /** Rendered AND keyed — the audit button is disabled until the figures are in. */
  async function renderReady(onAudit = vi.fn()) {
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={onAudit} hasShopInvoiceDoc />,
    );
    await keyTheShopInvoice();
    await waitFor(() => expect(screen.getByTestId('audit-button')).toBeEnabled());
    return onAudit;
  }

  it('opens with the legacy wording, and the tick-box clear', async () => {
    await renderReady();
    fireEvent.click(await screen.findByTestId('audit-button'));

    expect(await screen.findByText(/audit confirmation/i)).toBeInTheDocument();
    expect(screen.getByText(/i confirm that i have entered the correct amounts/i)).toBeInTheDocument();
    expect(screen.getByTestId('audit-confirm-checkbox')).not.toBeChecked();
  });

  it('will not confirm until the box is ticked', async () => {
    const onAudit = await renderReady();
    fireEvent.click(await screen.findByTestId('audit-button'));

    const submit = await screen.findByTestId('audit-confirm-submit');
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(onAudit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('audit-confirm-checkbox'));
    expect(submit).toBeEnabled();
  });

  it('restates the figures being signed off', async () => {
    // Confirming something you have to scroll behind a dialog to re-read is how a
    // tick-box turns into a reflex.
    await renderReady();
    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '100' } });
    fireEvent.click(screen.getByTestId('audit-button'));

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('System total')).toBeInTheDocument();
    expect(dialog.getByText('Variance')).toBeInTheDocument();
  });

  it('audits on confirm', async () => {
    const onAudit = await renderReady(vi.fn().mockResolvedValue(undefined));
    fireEvent.click(await screen.findByTestId('audit-button'));
    fireEvent.click(await screen.findByTestId('audit-confirm-checkbox'));
    fireEvent.click(screen.getByTestId('audit-confirm-submit'));

    await waitFor(() => expect(onAudit).toHaveBeenCalledTimes(1));
  });

  it('re-clears the tick-box each time it opens', async () => {
    // A modal that reopens pre-ticked lets a cancelled audit be completed by a
    // single stray click.
    await renderReady();
    fireEvent.click(await screen.findByTestId('audit-button'));
    fireEvent.click(await screen.findByTestId('audit-confirm-checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));

    fireEvent.click(await screen.findByTestId('audit-button'));
    expect(await screen.findByTestId('audit-confirm-checkbox')).not.toBeChecked();
  });

  it('stays open when the audit fails, so the error lands where the CSR is looking', async () => {
    const onAudit = vi.fn().mockRejectedValue(new Error('A shop invoice is required.'));
    await renderReady(onAudit);
    fireEvent.click(await screen.findByTestId('audit-button'));
    fireEvent.click(await screen.findByTestId('audit-confirm-checkbox'));
    fireEvent.click(screen.getByTestId('audit-confirm-submit'));

    await waitFor(() => expect(onAudit).toHaveBeenCalled());
    expect(await screen.findByText(/audit confirmation/i)).toBeInTheDocument();
  });
});

describe('once audited', () => {
  function renderAudited(extra: Record<string, unknown> = {}) {
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()}
        hasShopInvoiceDoc audited={AUDITED} {...extra} />,
    );
  }

  it('shows the green audited button in place of the action', async () => {
    renderAudited();
    expect(await screen.findByTestId('audited-button')).toBeInTheDocument();
    expect(screen.queryByTestId('audit-button')).not.toBeInTheDocument();
  });

  it('renders "Audited by <email> : <date>"', async () => {
    renderAudited();
    const banner = within(await screen.findByTestId('audited-banner'));
    expect(banner.getByText(/audited by mmamulpet@fixnetwork\.com : 2026-07-15/i)).toBeInTheDocument();
  });

  it('renders the date alone when the actor was never captured', async () => {
    // Backfilled audits carry no e-mail. "Audited by null : …" would be the visible
    // consequence of the migration's decision not to invent an author.
    renderAudited({ audited: { at: '2024-11-15T14:52:15.000Z', by: null } });
    const banner = within(await screen.findByTestId('audited-banner'));
    expect(banner.getByText(/audited : 2024-11-15/i)).toBeInTheDocument();
    expect(banner.queryByText(/null|undefined/i)).not.toBeInTheDocument();
  });

  it('hides Generate Invoice — regenerating an audited claim is refused server-side', async () => {
    renderAudited();
    await screen.findByTestId('audited-banner');
    expect(screen.queryByRole('button', { name: /generate invoice/i })).not.toBeInTheDocument();
  });

  it('freezes the shop-invoice inputs', async () => {
    // The backend refuses recordShopInvoice on an audited claim, so leaving these
    // editable would invite the CSR to retype a whole invoice into fields that
    // cannot save.
    renderAudited();
    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    expect(shopCol.getByLabelText(/invoice #/i)).toBeDisabled();
    expect(shopCol.getByLabelText(/shop amount/i)).toBeDisabled();
    expect(shopCol.getByLabelText(/GST %/i)).toBeDisabled();
    expect(shopCol.getByLabelText(/deductible/i)).toBeDisabled();
  });

  it('offers Un-audit to a manager', async () => {
    const onUnaudit = vi.fn();
    renderAudited({ onUnaudit });
    fireEvent.click(await screen.findByRole('button', { name: /un-audit/i }));
    expect(onUnaudit).toHaveBeenCalled();
  });

  it('does NOT offer Un-audit to anyone else', async () => {
    // The backend refuses a CSR regardless, but a button that always 403s is its
    // own kind of bug.
    renderAudited();
    await screen.findByTestId('audited-banner');
    expect(screen.queryByRole('button', { name: /un-audit/i })).not.toBeInTheDocument();
  });
});

describe('the legacy "totals are matching" cue', () => {
  it('appears once the shop total agrees and a shop invoice is on file', async () => {
    // The exact line the old system showed, and the cue the CSRs were trained on.
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()}
        hasShopInvoiceDoc />,
    );
    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '100' } });

    expect(await screen.findByText(/totals are matching\. you can now press/i)).toBeInTheDocument();
  });

  it('stays away while the totals disagree', async () => {
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()}
        hasShopInvoiceDoc />,
    );
    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '250' } });

    await screen.findByTestId('audit-button');
    expect(screen.queryByText(/totals are matching/i)).not.toBeInTheDocument();
  });

  it('stays away when the shop invoice is still missing — it would be telling her to press a button that pops a modal', async () => {
    renderWithProviders(
      <TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()}
        hasShopInvoiceDoc={false} />,
    );
    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '100' } });

    await screen.findByTestId('audit-button');
    expect(screen.queryByText(/totals are matching/i)).not.toBeInTheDocument();
  });
});
