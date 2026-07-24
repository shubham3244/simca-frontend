import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PartsAndInvoiceTab } from './NewClaimPage';

vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
}));

vi.mock('../api/claims.api', () => ({
  claimsApi: {
    getPricingPreview:    vi.fn().mockResolvedValue({
      rule: { id: 'r1', version: 1, name: 'default', calibration: { static: 0, dynamic: 0, double: 0 }, glassLaborRate: 137, defaultHourlyRate: 65, kitFlatByHours: {} },
      lines: [], labour: [],
      subtotals: { glass: 0, adhesive: 0, moulding: 0, hardware: 0, calibration: 0, labour: 0, repair: 0, credit: 0, materials: 0, labor: 0 },
      preTaxAmount: 0, adminFee: 0, adminFeeKind: 'NONE', tax: { components: [], total: 0 },
      total: 0, deductible: 0, appliedDeductible: 0, deductibleExceedsCost: false, totalDue: 0,
    }),
    listDocuments: vi.fn(), generateInvoice: vi.fn(), downloadWorkOrderPdf: vi.fn(),
    removePart: vi.fn(), findOne: vi.fn(),
  },
}));

function baseProps(over: Record<string, unknown> = {}) {
  return {
    claimIdOrRef: 'WC-1',
    isClaimSaved: true,
    carrierValue: 'BCAA Insurance',
    workshopValue: 'Some Shop',
    vehicleYear: 2022, vehicleMake: 'Ford', vehicleModel: 'F Series', vehicleBodyStyle: '4 Door Crew Cab',
    deductible: null,
    parts: [],
    labour: [],
    onItemsChanged: async () => {},
    ...over,
  };
}

describe('PartsAndInvoiceTab — labour rows in the parts list (legacy parity)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders a labour line with its label + amount (mirrored to Shop & Carrier, $0 list)', () => {
    renderWithProviders(
      <PartsAndInvoiceTab {...baseProps({ labour: [{ label: '3.4 labour hours for part DW01793GTNN', amount: 137 }] })} />,
    );

    const labourRow = screen.getByText('3.4 labour hours for part DW01793GTNN').closest('tr')!;
    const row = within(labourRow);
    expect(row.getByText('Glass Labour')).toBeInTheDocument();
    // amount appears twice (Shop + Carrier); list is $0.00
    expect(row.getAllByText('$137.00')).toHaveLength(2);
    expect(row.getByText('$0.00')).toBeInTheDocument();
    // read-only: no Remove button on labour rows
    expect(row.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });

  it('shows labour even when there are no parts (does not show the empty state)', () => {
    renderWithProviders(
      <PartsAndInvoiceTab {...baseProps({ parts: [], labour: [{ label: 'Labor for DW01', amount: 90 }] })} />,
    );
    expect(screen.getByText('Labor for DW01')).toBeInTheDocument();
    expect(screen.queryByText(/no parts added yet/i)).not.toBeInTheDocument();
  });

  it('still shows the empty state when there are neither parts nor labour', () => {
    renderWithProviders(<PartsAndInvoiceTab {...baseProps()} />);
    expect(screen.getByText(/no parts added yet/i)).toBeInTheDocument();
  });
});
