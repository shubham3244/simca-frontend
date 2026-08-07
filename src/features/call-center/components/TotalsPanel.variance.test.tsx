import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { TotalsPanel } from './TotalsPanel';
import { claimsApi } from '../api/claims.api';

// The redesigned Totals panel reconciles the shop's invoice against the system
// total with a ±tolerance gate (Akash 2026-07-23). These cover the RIGHT column:
// province-correct tax inputs, live variance, and reason/proof gating.
vi.mock('../api/claims.api', () => ({
  claimsApi: { getPricingPreview: vi.fn() },
}));

// BC claim: 100 pre-tax + GST 5 + PST 7 = system total 112. One line so the
// panel's "≥1 line" gate is satisfied.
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

/**
 * The variance gate now hangs off the AUDIT button, not Generate.
 *
 * Akash 2026-08-08 removed the manual Generate Invoice button — the invoice is
 * issued server-side by the audit. The gate itself is unchanged field for field:
 * a shop amount, an invoice number and date, and over tolerance a reason, a proof
 * and (for "Other") a note. Only the control it guards moved, so these tests drive
 * the same conditions through the audit button and its confirmation modal.
 */
const READY_PROPS = { hasShopInvoiceDoc: true } as const;

/** Audit → tick → confirm. The modal is deliberately in the path: it is the last
 *  thing between the CSR and a frozen claim, so a test that skipped it would be
 *  proving the payload of a click nobody can actually perform. */
function confirmTheAudit() {
  fireEvent.click(screen.getByTestId('audit-button'));
  fireEvent.click(screen.getByTestId('audit-confirm-checkbox'));
  fireEvent.click(screen.getByTestId('audit-confirm-submit'));
}

describe('TotalsPanel — shop-invoice variance (right column)', () => {
  it('renders province-correct GST + PST tax inputs, never a hardcoded HST', async () => {
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} {...READY_PROPS} />);

    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    expect(shopCol.getByLabelText(/GST %/i)).toBeInTheDocument();
    expect(shopCol.getByLabelText(/PST %/i)).toBeInTheDocument();
    expect(screen.queryByText(/HST/i)).not.toBeInTheDocument();
  });

  it('shows an empty state, and the audit disabled, until a shop amount is entered', async () => {
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={vi.fn()} {...READY_PROPS} />);

    expect(await screen.findByText(/enter the shop amount to compare/i)).toBeInTheDocument();
    // The button is PRESENT but dead — hiding it is what stranded the tester on
    // 2026-08-07 with no idea what the next step was.
    expect(screen.getByTestId('audit-button')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /generate invoice/i })).not.toBeInTheDocument();
  });

  it('within tolerance: gates the audit on invoice #/date, then emits the payload', async () => {
    const onAudit = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={onAudit} {...READY_PROPS} />);

    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '100' } });

    // 100 + GST 5 + PST 7 = 112 → matches system total 112
    expect(await screen.findByText(/matches system total/i)).toBeInTheDocument();

    const auditBtn = screen.getByTestId('audit-button');
    expect(auditBtn).toBeDisabled(); // no invoice # yet

    fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '555' } });
    expect(auditBtn).toBeEnabled();

    confirmTheAudit();
    await waitFor(() => expect(onAudit).toHaveBeenCalledTimes(1));
    expect(onAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceNumber: '555',
        shopAmount: 100,
        systemTotal: 112,
        overTolerance: false,
        reason: null,
      }),
    );
  });

  it('over tolerance: requires a reason + proof before the audit unlocks', async () => {
    const onAudit = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={onAudit} {...READY_PROPS} />);

    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    // 200 + GST 10 + PST 14 = 224 vs 112 → +112, over ±$20
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '200' } });
    fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '777' } });

    // Anchor to the variance-box label (the hint also contains "over tolerance").
    expect(await screen.findByText(/^over tolerance/i)).toBeInTheDocument();
    expect(screen.getByText(/a reason and proof are required/i)).toBeInTheDocument();

    const auditBtn = screen.getByTestId('audit-button');
    expect(auditBtn).toBeDisabled(); // reason + proof missing

    fireEvent.change(screen.getByLabelText(/reason for variance/i), {
      target: { value: 'Tax or fee discrepancy' },
    });
    expect(auditBtn).toBeDisabled(); // still no proof

    const file = new File(['x'], 'shop-invoice.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/upload proof/i), { target: { files: [file] } });
    expect(screen.getByText('shop-invoice.pdf')).toBeInTheDocument();

    expect(auditBtn).toBeEnabled();
    confirmTheAudit();
    await waitFor(() => expect(onAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        overTolerance: true,
        reason: 'Tax or fee discrepancy',
        proof: file,
      }),
    ));
  });

  it('over tolerance with reason "Other": also requires a note; payload carries the trimmed note', async () => {
    const onAudit = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} onAudit={onAudit} {...READY_PROPS} />);

    const shopCol = within(await screen.findByTestId('shop-invoice-col'));
    fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '200' } }); // over ±$20
    fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '888' } });
    expect(await screen.findByText(/^over tolerance/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/reason for variance/i), { target: { value: 'Other' } });
    const file = new File(['x'], 'p.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/upload proof/i), { target: { files: [file] } });

    const auditBtn = screen.getByTestId('audit-button');
    expect(auditBtn).toBeDisabled(); // "Other" needs a note

    fireEvent.change(screen.getByLabelText(/^note/i), { target: { value: '  custom reason  ' } });
    expect(auditBtn).toBeEnabled();

    confirmTheAudit();
    await waitFor(() => expect(onAudit).toHaveBeenCalledWith(
      expect.objectContaining({ overTolerance: true, reason: 'Other', note: 'custom reason' }),
    ));
  });
});
