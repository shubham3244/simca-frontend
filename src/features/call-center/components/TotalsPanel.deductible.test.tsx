import { screen, within } from '@testing-library/react';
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

describe('TotalsPanel — deductible exceeds repair cost (left "System total" column)', () => {
  it('floors the system total to $0, caps the deductible line, and warns', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(preview());
    renderWithProviders(<TotalsPanel claimIdOrRef="WC-1" refreshKey={0} />);

    // warning shown
    expect(
      await screen.findByText(/does not proceed through insurance/i),
    ).toBeInTheDocument();
    const sysCol = within(screen.getByTestId('system-total-col'));
    // deductible line capped at the total (-$100.00), NOT the full -$500.00
    expect(sysCol.getByText('-$100.00')).toBeInTheDocument();
    expect(sysCol.queryByText('-$500.00')).not.toBeInTheDocument();
    expect(sysCol.getByText(/deductible \(capped at total\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('system-total-amount')).toHaveTextContent('$0.00'); // floored
  });

  it('no warning and full deductible applied when it is within the total', async () => {
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue(
      preview({ total: 1000, deductible: 300, appliedDeductible: 300, deductibleExceedsCost: false, totalDue: 700 }),
    );
    renderWithProviders(<TotalsPanel claimIdOrRef="WC-2" refreshKey={0} />);

    const sysCol = within(await screen.findByTestId('system-total-col'));
    expect(sysCol.getByText('System total')).toBeInTheDocument();
    expect(
      screen.queryByText(/does not proceed through insurance/i),
    ).not.toBeInTheDocument();
    expect(sysCol.getByText('-$300.00')).toBeInTheDocument();
    expect(screen.getByTestId('system-total-amount')).toHaveTextContent('$700.00'); // after deductible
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

    const sysCol = within(await screen.findByTestId('system-total-col'));
    expect(sysCol.getByText('System total')).toBeInTheDocument();
    expect(sysCol.queryByText('$NaN')).not.toBeInTheDocument();
    expect(sysCol.getByText('-$100.00')).toBeInTheDocument(); // derived: min(100, 1000)
    expect(screen.getByTestId('system-total-amount')).toHaveTextContent('$900.00'); // derived: 1000 - 100
  });
});
