import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PartsAndInvoiceTab } from './NewClaimPage';
import { claimsApi } from '../api/claims.api';

// PartsAndInvoiceTab reads the country via useCountry(); the test store has no
// country slice, so stub it (matches the other NewClaimPage tests).
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
}));

// TotalsPanel (inside the tab) fetches the pricing preview — mock the data layer.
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

const preview = () => ({
  rule: {
    id: 'r1', version: 1, name: 'default',
    calibration: { static: 0, dynamic: 0, double: 0 },
    glassLaborRate: 0, defaultHourlyRate: 0, kitFlatByHours: {},
  },
  lines: [], labour: [],
  subtotals: {
    glass: 0, adhesive: 0, moulding: 0, hardware: 0, calibration: 0,
    labour: 0, repair: 0, credit: 0, materials: 0, labor: 0,
  },
  preTaxAmount: 0, adminFee: 0, adminFeeKind: 'NONE',
  tax: { components: [], total: 0 },
  total: 0, deductible: 0, appliedDeductible: 0, deductibleExceedsCost: false, totalDue: 0,
});

const mockPreview = claimsApi.getPricingPreview as ReturnType<typeof vi.fn>;

function baseProps(carrierValue: string) {
  return {
    claimIdOrRef: 'WC-1',
    isClaimSaved: true,
    carrierValue,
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

// A stateful wrapper so the carrier change happens INSIDE the provider tree
// (renderWithProviders wraps inline, so rerender() would drop the providers).
function Harness({ from, to }: { from: string; to: string }) {
  const [carrier, setCarrier] = useState(from);
  return (
    <>
      <button type="button" onClick={() => setCarrier(to)}>flip-carrier</button>
      <PartsAndInvoiceTab {...baseProps(carrier)} />
    </>
  );
}

describe('PartsAndInvoiceTab — re-price on carrier change (FE)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPreview.mockResolvedValue(preview());
  });

  it('re-fetches the totals when the saved carrier changes (parts re-price under the new rule)', async () => {
    renderWithProviders(<Harness from="BCAA Insurance" to="Peel Mutual Insurance" />);
    await waitFor(() => expect(mockPreview).toHaveBeenCalledTimes(1)); // mount fetch

    fireEvent.click(screen.getByRole('button', { name: 'flip-carrier' }));
    await waitFor(() => expect(mockPreview).toHaveBeenCalledTimes(2)); // carrier switch → re-price
  });

  it('does not re-fetch on the first carrier population (mount already fetches)', async () => {
    renderWithProviders(<Harness from="" to="BCAA Insurance" />);
    await waitFor(() => expect(mockPreview).toHaveBeenCalledTimes(1)); // mount fetch

    fireEvent.click(screen.getByRole('button', { name: 'flip-carrier' })); // '' → carrier: skip
    await new Promise((r) => setTimeout(r, 50)); // give any (unwanted) refetch a chance
    expect(mockPreview).toHaveBeenCalledTimes(1);
  });
});
