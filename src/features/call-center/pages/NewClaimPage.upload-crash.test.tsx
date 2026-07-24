import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PartsAndInvoiceTab } from './NewClaimPage';
import { claimsApi } from '../api/claims.api';

vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
}));

vi.mock('../api/claims.api', () => ({
  claimsApi: {
    getPricingPreview:    vi.fn(),
    listDocuments:        vi.fn(),
    generateInvoice:      vi.fn(),
    downloadWorkOrderPdf: vi.fn(),
    removePart:           vi.fn(),
    findOne:              vi.fn(),
  },
}));

// Real claim WC-2026-8514: over-tolerance state (system ~316.40, shop ~0.02).
const preview = () => ({
  rule: {
    id: 'r1', version: 1, name: 'BCAA Insurance - Extenso default',
    calibration: { static: 0, dynamic: 0, double: 0 },
    glassLaborRate: 137, defaultHourlyRate: 65, kitFlatByHours: {},
  },
  lines: [], labour: [],
  subtotals: {
    glass: 0, adhesive: 0, moulding: 0, hardware: 0, calibration: 0,
    labour: 0, repair: 0, credit: 0, materials: 280, labor: 0,
  },
  preTaxAmount: 280, adminFee: 0, adminFeeKind: 'NONE',
  tax: { components: [
    { name: 'GST', rate: 5, base: 'PRE_TAX', amount: 14 },
    { name: 'PST', rate: 7, base: 'PRE_TAX', amount: 19.6 },
  ], total: 33.6 },
  total: 316.4, deductible: 0, appliedDeductible: 0, deductibleExceedsCost: false, totalDue: 316.4,
});

function baseProps() {
  return {
    claimIdOrRef: 'WC-2026-8514',
    isClaimSaved: true,
    carrierValue: 'BCAA Insurance',
    workshopValue: 'Some Shop',
    vehicleYear: 2022,
    vehicleMake: 'Ford',
    vehicleModel: 'F Series',
    vehicleBodyStyle: '4 Door Crew Cab',
    deductible: null,
    parts: [],
    onItemsChanged: async () => {},
  };
}

describe('PartsAndInvoiceTab — proof upload does not blank the page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(preview());
  });

  it('selecting a proof file in the over-tolerance panel does not crash', async () => {
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);

    // Wait for the totals to load, then drive to over-tolerance.
    const shopAmount = await screen.findByLabelText(/shop amount/i);
    fireEvent.change(shopAmount, { target: { value: '0.02' } });

    expect(await screen.findByText(/^over tolerance/i)).toBeInTheDocument();

    const file = new File(['x'], 'shop-invoice.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/upload proof/i), { target: { files: [file] } });

    // NOTE: this exercises the onChange→render path (jsdom has no native file
    // dialog / focus cycle, so it cannot reproduce the *browser* crash). With the
    // ErrorBoundary now wrapping TotalsPanel, a render throw would be swallowed
    // into the fallback rather than propagating — so assert BOTH the happy render
    // AND the absence of the fallback, so a regression fails loudly here.
    await waitFor(() => expect(screen.getByText('shop-invoice.pdf')).toBeInTheDocument());
    expect(screen.queryByText(/something went wrong with totals/i)).not.toBeInTheDocument();
  });
});
