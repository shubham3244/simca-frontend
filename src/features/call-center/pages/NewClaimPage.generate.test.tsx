import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PartsAndInvoiceTab } from './NewClaimPage';
import { claimsApi } from '../api/claims.api';
import { toast } from 'sonner';

// Covers the LIVE Generate path (handleGenerateInvoice wired via TotalsPanel),
// which replaced the old GenerateInvoiceModal: the system invoice must be dated
// by the BE (payload {} — NOT the shop's bill date), and a failure must be
// swallowed (no rethrow → no unhandled rejection) and surfaced as a toast.
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
}));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock('../api/claims.api', () => ({
  claimsApi: {
    getPricingPreview:    vi.fn(),
    generateInvoice:      vi.fn(),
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
  };
}

async function driveToGeneratable() {
  const shopCol = within(await screen.findByTestId('shop-invoice-col'));
  // 100 + GST 5 + PST 7 = 112 → matches the system total (within tolerance).
  fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '100' } });
  fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '555' } });
  const gen = screen.getByRole('button', { name: /generate invoice/i });
  await waitFor(() => expect(gen).toBeEnabled());
  return gen;
}

// 200 + GST 5 + PST 7 = 224 vs system 112 → +112, over the ±$20 tolerance, so a
// reason + proof are required before Generate enables.
async function driveToOverTolerance() {
  const shopCol = within(await screen.findByTestId('shop-invoice-col'));
  fireEvent.change(shopCol.getByLabelText(/shop amount/i), { target: { value: '200' } });
  fireEvent.change(shopCol.getByLabelText(/invoice #/i), { target: { value: '555' } });
  fireEvent.change(await screen.findByLabelText(/reason for variance/i), { target: { value: 'Tax or fee discrepancy' } });
  const file = new File(['x'], 'shop-invoice.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText(/upload proof of the shop invoice/i), { target: { files: [file] } });
  const gen = screen.getByRole('button', { name: /generate invoice/i });
  await waitFor(() => expect(gen).toBeEnabled());
  return { gen, file };
}

describe('PartsAndInvoiceTab.handleGenerateInvoice — live Generate path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(preview());
    (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'sir1', variance: 0, overTolerance: false });
  });

  it('generates the system invoice with ({}) — not the shop bill date — and toasts success', async () => {
    (claimsApi.generateInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ invoiceNumber: 'INV-1', totalSum: 112 });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    fireEvent.click(await driveToGeneratable());
    await waitFor(() => expect(claimsApi.generateInvoice).toHaveBeenCalledWith('WC-1', {}));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // Within tolerance → the reconciliation is recorded (no proof) with the
    // shop's own invoice number, and no proof upload happens.
    expect(claimsApi.recordShopInvoice).toHaveBeenCalledWith('WC-1', expect.objectContaining({
      overTolerance: false, shopInvoiceNumber: '555',
    }));
    expect(claimsApi.uploadDocument).not.toHaveBeenCalled();
  });

  it('swallows a generateInvoice failure (no rethrow) and toasts the error', async () => {
    (claimsApi.generateInvoice as ReturnType<typeof vi.fn>).mockRejectedValue({ message: 'boom' });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    const gen = await driveToGeneratable();
    fireEvent.click(gen);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('boom'));
    await waitFor(() => expect(gen).toBeEnabled()); // generating cleared in finally — not stuck
  });

  it('over tolerance: uploads the proof, records the reconciliation with it, THEN generates', async () => {
    (claimsApi.generateInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ invoiceNumber: 'INV-2', totalSum: 224 });
    (claimsApi.uploadDocument as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'doc-9', name: 'shop-invoice.pdf' });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    const { gen, file } = await driveToOverTolerance();
    fireEvent.click(gen);

    await waitFor(() => expect(claimsApi.generateInvoice).toHaveBeenCalledWith('WC-1', {}));
    expect(claimsApi.uploadDocument).toHaveBeenCalledWith('WC-1', file, 'SHOP_INVOICE_PROOF');
    expect(claimsApi.recordShopInvoice).toHaveBeenCalledWith('WC-1', expect.objectContaining({
      overTolerance: true, reason: 'Tax or fee discrepancy', proofDocumentId: 'doc-9', shopInvoiceNumber: '555',
    }));
    // Proof upload + reconciliation happen BEFORE the status-flipping generate.
    const up  = (claimsApi.uploadDocument   as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    const rec = (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    const gn  = (claimsApi.generateInvoice   as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    expect(up).toBeLessThan(rec);
    expect(rec).toBeLessThan(gn);
  });

  it('a reconciliation failure aborts BEFORE generate (clean, retryable) and toasts', async () => {
    (claimsApi.uploadDocument as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'doc-9' });
    (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>).mockRejectedValue({ message: 'reconcile boom' });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    const { gen } = await driveToOverTolerance();
    fireEvent.click(gen);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('reconcile boom'));
    expect(claimsApi.generateInvoice).not.toHaveBeenCalled(); // status NOT flipped
    await waitFor(() => expect(gen).toBeEnabled());            // retryable
  });

  it('retry after a post-upload failure re-uses the proof (no duplicate upload)', async () => {
    (claimsApi.uploadDocument as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'doc-9' });
    (claimsApi.recordShopInvoice as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce({ message: 'boom' })
      .mockResolvedValueOnce({ id: 'sir1', overTolerance: true, variance: 112 });
    (claimsApi.generateInvoice as ReturnType<typeof vi.fn>).mockResolvedValue({ invoiceNumber: 'INV-2', totalSum: 224 });
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    const { gen } = await driveToOverTolerance();

    fireEvent.click(gen);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('boom'));
    fireEvent.click(gen); // retry — same File object, so the upload is re-used
    await waitFor(() => expect(claimsApi.generateInvoice).toHaveBeenCalled());
    expect(claimsApi.uploadDocument).toHaveBeenCalledTimes(1);
    expect(claimsApi.recordShopInvoice).toHaveBeenCalledTimes(2);
  });
});
