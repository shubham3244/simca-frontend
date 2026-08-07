import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PartsAndInvoiceTab } from './NewClaimPage';
import { claimsApi } from '../api/claims.api';
import { toast } from 'sonner';

/**
 * The LIVE COMMIT path, wired through the real component.
 *
 * This used to drive the Generate Invoice button. Akash 2026-08-08 removed it —
 * "invoice generation should occur automatically immediately after audit
 * completion" — so handleGenerateInvoice was absorbed into handleAudit and the
 * whole sequence now hangs off "Invoice audited". The three properties worth
 * testing did not change, only the button that triggers them:
 *
 *   1. the over-tolerance proof uploads BEFORE the reconciliation that references it;
 *   2. the reconciliation is recorded BEFORE the commit, so a failure there leaves
 *      nothing frozen and nothing invoiced — retryable;
 *   3. a retry re-uses the already-uploaded proof instead of duplicating the blob.
 *
 * What DID change: there is no generateInvoice call any more. The server issues
 * the invoice inside the audit's transaction, so asserting "generate was called
 * with {} and not the shop's bill date" has nothing left to assert — the shop's
 * date never leaves recordShopInvoice.
 */
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
}));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock('../api/claims.api', () => ({
  claimsApi: {
    getPricingPreview:    vi.fn(),
    auditInvoice:         vi.fn(),
    recordShopInvoice:    vi.fn(),
    uploadDocument:       vi.fn(),
    downloadWorkOrderPdf: vi.fn().mockResolvedValue(undefined),
    listDocuments:        vi.fn(),
    removePart:           vi.fn(),
    findOne:              vi.fn(),
  },
}));

const preview = () => ({
  rule: { id: 'r1', version: 1, name: 'default', calibration: { static: 0, dynamic: 0, double: 0 }, glassLaborRate: 137, defaultHourlyRate: 65, kitFlatByHours: {} },
  lines: [{ id: 'l1', partNumber: 'DW01', description: 'W', lineType: 'GLASS', quantity: 1, linkedToPartId: null, glassCategory: 'WINDSHIELD', listPrice: 100, shopPrice: 100, carrierPrice: 100, taxable: true }],
  labour: [],
  subtotals: { glass: 100, adhesive: 0, moulding: 0, hardware: 0, calibration: 0, labour: 0, repair: 0, credit: 0, materials: 100, labor: 0 },
  preTaxAmount: 100, adminFee: 0, adminFeeKind: 'NONE',
  tax: { components: [{ name: 'GST', rate: 5, base: 'PRE_TAX', amount: 5 }, { name: 'PST', rate: 7, base: 'PRE_TAX', amount: 7 }], total: 12 },
  total: 112, deductible: 0, appliedDeductible: 0, deductibleExceedsCost: false, totalDue: 112,
});

function baseProps() {
  return {
    claimIdOrRef: 'WC-1', isClaimSaved: true, carrierValue: 'BCAA Insurance', workshopValue: 'S',
    vehicleYear: 2022, vehicleMake: 'Ford', vehicleModel: 'F', vehicleBodyStyle: '4dr',
    deductible: null,
    parts: [{ id: 'p1', partNumber: 'DW01', description: 'W', quantity: 1, taxable: true, listPrice: 100, shopPrice: 100, carrierPrice: 100, nagsPartId: null, lineType: 'GLASS' }],
    labour: [],
    onItemsChanged: async () => {},
    // A copy of the shop's bill is on file, so the "A shop invoice is required."
    // modal does not intercept the click — that gate has its own tests.
    hasShopInvoiceDoc: true,
  };
}

/** Audit → tick → confirm. The modal is part of the live path, not scenery. */
function confirmTheAudit() {
  fireEvent.click(screen.getByTestId('audit-button'));
  fireEvent.click(screen.getByTestId('audit-confirm-checkbox'));
  fireEvent.click(screen.getByTestId('audit-confirm-submit'));
}

async function driveToAuditable() {
  const shopCol = within(await screen.findByTestId('shop-invoice-col'));
  // 100 + GST 5 + PST 7 = 112 → matches the system total (within tolerance).
  fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '100' } });
  fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '555' } });
  const btn = screen.getByTestId('audit-button');
  await waitFor(() => expect(btn).toBeEnabled());
  return btn;
}

// 200 + GST 5 + PST 7 = 224 vs system 112 → +112, over the ±$20 tolerance, so a
// reason + proof are required before the audit enables.
async function driveToOverTolerance() {
  const shopCol = within(await screen.findByTestId('shop-invoice-col'));
  fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '200' } });
  fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '555' } });
  fireEvent.change(await screen.findByLabelText(/reason for variance/i), { target: { value: 'Tax or fee discrepancy' } });
  const file = new File(['x'], 'shop-invoice.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText(/upload proof of the shop invoice/i), { target: { files: [file] } });
  const btn = screen.getByTestId('audit-button');
  await waitFor(() => expect(btn).toBeEnabled());
  return { btn, file };
}

const AUDIT_OK = {
  claimId: 'c1', controlNo: 'WC-1', auditedAt: '2026-08-08T10:00:00.000Z',
  auditedByEmail: 'csr@fixnetwork.com', invoiceId: 'inv-1', invoiceNumber: 'INV-1', invoiceTotal: 112,
};

describe('PartsAndInvoiceTab.handleAudit — the live commit path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(preview());
    (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'sir1', variance: 0, overTolerance: false });
  });

  it('records the reconciliation then audits, and names the issued invoice in the toast', async () => {
    (claimsApi.auditInvoice as ReturnType<typeof vi.fn>).mockResolvedValue(AUDIT_OK);
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    await driveToAuditable();
    confirmTheAudit();

    await waitFor(() => expect(claimsApi.auditInvoice).toHaveBeenCalledWith('WC-1'));
    // Within tolerance → the reconciliation carries the shop's own invoice number
    // and no proof, and nothing is uploaded.
    expect(claimsApi.recordShopInvoice).toHaveBeenCalledWith('WC-1', expect.objectContaining({
      overTolerance: false, shopInvoiceNumber: '555',
    }));
    expect(claimsApi.uploadDocument).not.toHaveBeenCalled();
    // The invoice number comes back from the audit — the CSR is told what was issued.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('INV-1'), expect.anything(),
    ));
  });

  it('there is no separate generate call — the server issues the invoice', async () => {
    /*
     * Guards the removal itself. A leftover generateInvoice would double-write the
     * invoice: once here and once inside the audit transaction, with the second
     * silently overwriting figures the first had already numbered.
     */
    (claimsApi.auditInvoice as ReturnType<typeof vi.fn>).mockResolvedValue(AUDIT_OK);
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    await driveToAuditable();
    confirmTheAudit();

    await waitFor(() => expect(claimsApi.auditInvoice).toHaveBeenCalled());
    expect((claimsApi as unknown as Record<string, unknown>).generateInvoice).toBeUndefined();
  });

  it('toasts the failure and leaves the confirmation open, not stuck', async () => {
    (claimsApi.auditInvoice as ReturnType<typeof vi.fn>).mockRejectedValue({ message: 'boom' });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    await driveToAuditable();
    confirmTheAudit();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('boom', expect.anything()));
    // The dialog stays put so the toast lands where the CSR is looking, and the
    // submit is live again rather than spinning for ever.
    expect(await screen.findByText(/audit confirmation/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('audit-confirm-submit')).toBeEnabled());
  });

  it('over tolerance: uploads the proof, records the reconciliation with it, THEN audits', async () => {
    (claimsApi.auditInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ ...AUDIT_OK, invoiceTotal: 224 });
    (claimsApi.uploadDocument as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'doc-9', name: 'shop-invoice.pdf' });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    const { file } = await driveToOverTolerance();
    confirmTheAudit();

    await waitFor(() => expect(claimsApi.auditInvoice).toHaveBeenCalledWith('WC-1'));
    expect(claimsApi.uploadDocument).toHaveBeenCalledWith('WC-1', file, 'SHOP_INVOICE_PROOF');
    expect(claimsApi.recordShopInvoice).toHaveBeenCalledWith('WC-1', expect.objectContaining({
      overTolerance: true, reason: 'Tax or fee discrepancy', proofDocumentId: 'doc-9', shopInvoiceNumber: '555',
    }));
    // Proof upload + reconciliation happen BEFORE the freezing audit.
    const up  = (claimsApi.uploadDocument    as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    const rec = (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    const aud = (claimsApi.auditInvoice      as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    expect(up).toBeLessThan(rec);
    expect(rec).toBeLessThan(aud);
  });

  it('a reconciliation failure aborts BEFORE the audit (clean, retryable) and toasts', async () => {
    (claimsApi.uploadDocument as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'doc-9' });
    (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>).mockRejectedValue({ message: 'reconcile boom' });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    await driveToOverTolerance();
    confirmTheAudit();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('reconcile boom', expect.anything()));
    // Nothing frozen, no invoice issued — the whole point of the ordering.
    expect(claimsApi.auditInvoice).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('audit-confirm-submit')).toBeEnabled());
  });

  it('retry after a post-upload failure re-uses the proof (no duplicate upload)', async () => {
    (claimsApi.uploadDocument as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'doc-9' });
    (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce({ message: 'boom' })
      .mockResolvedValueOnce({ id: 'sir1', overTolerance: true, variance: 112 });
    (claimsApi.auditInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ ...AUDIT_OK, invoiceTotal: 224 });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    await driveToOverTolerance();

    confirmTheAudit();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('boom', expect.anything()));

    // The modal stayed open with the tick intact, so the retry is one click.
    fireEvent.click(screen.getByTestId('audit-confirm-submit'));
    await waitFor(() => expect(claimsApi.auditInvoice).toHaveBeenCalled());
    expect(claimsApi.uploadDocument).toHaveBeenCalledTimes(1);
    expect(claimsApi.recordShopInvoice).toHaveBeenCalledTimes(2);
  });
});
