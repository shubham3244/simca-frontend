import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { TotalsPanel } from './TotalsPanel';
import { claimsApi } from '../api/claims.api';

// Julie (2026-07-10): when the deductible exceeds the repair cost, the claim
// does not proceed through insurance — amount due floors to $0, the deductible
// line is capped at the total, and a warning is shown. No credit is owed.
vi.mock('../api/claims.api', () => ({
  claimsApi: { getPricingPreview: vi.fn() },
}));

const preview = (over: Partial<Record<string, unknown>> = {}) => ({
  rule: {
    id: 'r1', version: 1, name: 'default',
    calibration: { static: 0, dynamic: 0, double: 0 },
    glassLaborRate: 0, defaultHourlyRate: 0, kitFlatByHours: {},
  },
  lines: [], labour: [],
  subtotals: {
    glass: 0, adhesive: 0, moulding: 0, hardware: 0, calibration: 0,
    labour: 0, repair: 0, credit: 0, materials: 100, labor: 0,
  },
  preTaxAmount: 100, adminFee: 0, adminFeeKind: 'NONE',
  tax: { components: [], total: 0 },
  total: 100, deductible: 500, appliedDeductible: 100,
  deductibleExceedsCost: true, totalDue: 0,
  ...over,
});

describe('TotalsPanel — deductible exceeds repair cost', () => {
  it('floors amount due to $0, caps the deductible line, and warns', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(preview());
    renderWithProviders(<TotalsPanel claimIdOrRef="WC-1" refreshKey={0} />);

    // warning shown
    expect(
      await screen.findByText(/does not proceed through insurance/i),
    ).toBeInTheDocument();
    // deductible line capped at the total (-$100.00), NOT the full -$500.00
    expect(screen.getByText('-$100.00')).toBeInTheDocument();
    expect(screen.queryByText('-$500.00')).not.toBeInTheDocument();
    expect(screen.getByText(/less deductible \(capped at total\)/i)).toBeInTheDocument();
  });

  it('no warning and full deductible applied when it is within the total', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(
      preview({ total: 1000, deductible: 300, appliedDeductible: 300, deductibleExceedsCost: false, totalDue: 700 }),
    );
    renderWithProviders(<TotalsPanel claimIdOrRef="WC-2" refreshKey={0} />);

    expect(await screen.findByText('Amount due')).toBeInTheDocument();
    expect(
      screen.queryByText(/does not proceed through insurance/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText('-$300.00')).toBeInTheDocument();
  });

  it('never shows $NaN when the backend omits appliedDeductible/totalDue (version skew) — derives them', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(
      preview({
        total: 1000,
        deductible: 100,
        // Older BE (pre-4dc7fde) returns deductible but not these:
        appliedDeductible: undefined,
        totalDue: undefined,
        deductibleExceedsCost: undefined,
      }),
    );
    renderWithProviders(<TotalsPanel claimIdOrRef="WC-3" refreshKey={0} />);

    expect(await screen.findByText('Amount due')).toBeInTheDocument();
    expect(screen.queryByText('$NaN')).not.toBeInTheDocument();
    expect(screen.getByText('-$100.00')).toBeInTheDocument(); // derived: min(100, 1000)
    expect(screen.getByText('$900.00')).toBeInTheDocument();  // derived: 1000 - 100
  });
});
