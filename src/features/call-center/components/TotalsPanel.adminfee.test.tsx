import { screen, within } from '@testing-library/react';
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

describe('TotalsPanel — admin fee GST tax line (left "System total" column)', () => {
  it('shows the admin-fee + admin-fee-tax deduction lines so the rows reconcile to the system total', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(bcaaPreview());
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-1" refreshKey={0} />);

    // Scope to the left column — labels like "Shop admin fee tax" also appear as
    // field labels in the right (shop invoice) column.
    const sysCol = within(await screen.findByTestId('system-total-col'));
    expect(sysCol.getByText(/shop admin fee tax/i)).toBeInTheDocument();
    expect(sysCol.getByText('-$15.00')).toBeInTheDocument(); // shop admin fee DEDUCTED (WO view)
    expect(sysCol.getByText('-$0.75')).toBeInTheDocument();  // admin GST DEDUCTED (5% of $15)
    expect(sysCol.getByText('$35.88')).toBeInTheDocument();  // province HST (13% of glass, admin excluded)
    // System total = 276 + 35.88 − 15 − 0.75 (deductible 0)
    expect(sysCol.getByText('$296.13')).toBeInTheDocument();
    expect(sysCol.getByText('System total')).toBeInTheDocument();
  });

  it('hides the admin-tax line when the backend omits adminFeeTax (version skew)', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(
      bcaaPreview({ adminFeeTax: undefined }),
    );
    renderWithProviders(<TotalsPanel claimIdOrRef="BC-2" refreshKey={0} />);

    const sysCol = within(await screen.findByTestId('system-total-col'));
    expect(sysCol.getByText('System total')).toBeInTheDocument();
    expect(sysCol.queryByText(/shop admin fee tax/i)).not.toBeInTheDocument();
  });
});
