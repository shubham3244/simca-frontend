import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { TotalsPanel } from './TotalsPanel';
import { claimsApi } from '../api/claims.api';

// The shop admin fee is taxed at the region's GST/HST (exempt PST/QST), a separate
// line from the province tax on parts/labour (Julie 2026-07-16). The panel must
// show that line (generic "Admin fee tax" label — region-dependent) or the
// displayed rows won't sum to the total.
vi.mock('../api/claims.api', () => ({
  claimsApi: { getPricingPreview: vi.fn() },
}));

// BCAA glass claim: 276 glass @ HST 13% = 35.88, + $15 admin @ GST 5% = 0.75.
const bcaaPreview = (over: Partial<Record<string, unknown>> = {}) => ({
  rule: {
    id: 'r1', version: 1, name: 'BCAA Insurance - Extenso default',
    calibration: { static: 250, dynamic: 250, double: 500 },
    glassLaborRate: 137, defaultHourlyRate: 65, kitFlatByHours: {},
  },
  lines: [], labour: [],
  subtotals: {
    glass: 276, adhesive: 0, moulding: 0, hardware: 0, calibration: 0,
    labour: 0, repair: 0, credit: 0, materials: 276, labor: 0,
  },
  preTaxAmount: 276, adminFee: 15, adminFeeKind: 'REPLACE',
  adminFeeTax: 0.75,
  tax: { components: [{ name: 'HST', rate: 13, base: 'PRE_TAX', amount: 35.88 }], total: 35.88 },
  total: 296.13, deductible: 0, appliedDeductible: 0,
  deductibleExceedsCost: false, totalDue: 296.13,
  ...over,
});

describe('TotalsPanel — admin fee GST tax line', () => {
  it('shows the "Admin fee tax (GST)" line so the rows reconcile to the total', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(bcaaPreview());
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} />);

    expect(await screen.findByText(/admin fee tax/i)).toBeInTheDocument();
    expect(screen.getByText('-$15.00')).toBeInTheDocument(); // shop admin fee DEDUCTED (WO view)
    expect(screen.getByText('-$0.75')).toBeInTheDocument();  // admin GST DEDUCTED (5% of $15)
    expect(screen.getByText('$35.88')).toBeInTheDocument();  // province HST (13% of glass, admin excluded)
    expect(screen.getByText('$296.13')).toBeInTheDocument(); // WO total = 276 + 35.88 − 15 − 0.75
  });

  it('hides the admin-tax line when the backend omits adminFeeTax (version skew)', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(
      bcaaPreview({ adminFeeTax: undefined }),
    );
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-2" refreshKey={0} />);

    expect(await screen.findByText('Total')).toBeInTheDocument();
    expect(screen.queryByText(/admin fee tax/i)).not.toBeInTheDocument();
  });
});
