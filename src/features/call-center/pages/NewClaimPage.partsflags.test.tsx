import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PartsAndInvoiceTab } from './NewClaimPage';

// PartsAndInvoiceTab reads the country via useCountry(); the test store has no
// country slice, so stub it (matches NewClaimPage.vin/address tests).
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({
    code: 'CA',
    country: { code: 'CA', name: 'Canada' },
    setCountry: vi.fn(),
  }),
}));

/**
 * Parts & Invoice tab presentational fixes (Claude-design handoff #2 + #3):
 *  - a line priced $0 across List/Shop/Carrier is flagged "No price — confirm
 *    before invoicing" (non-blocking catch, not a gate);
 *  - each price column header explains itself via an info-tooltip button whose
 *    aria-label carries the definition.
 * Rendered with claimIdOrRef=null so the totals fetch + modals stay dormant and
 * the parts table renders straight from the `parts` prop.
 */
type Part = React.ComponentProps<typeof PartsAndInvoiceTab>['parts'][number];

const pricedPart: Part = {
  id: 'p1',
  partNumber: 'DW02795GTYN',
  description: 'Green Tint Windshield',
  quantity: 1,
  taxable: true,
  listPrice: 892.93,
  shopPrice: 758.99,
  carrierPrice: 758.99,
  nagsPartId: null,
};

const zeroPart: Part = {
  id: 'p2',
  partNumber: 'HBR023527',
  description: 'Bracket',
  quantity: 1,
  taxable: true,
  listPrice: 0,
  shopPrice: 0,
  carrierPrice: 0,
  nagsPartId: null,
};

// A 2nd/3rd repair chip under flat-per-job: $0 across the board, but that price
// is rule-driven and intended — it must NOT trip the "No price" flag.
const zeroRepairPart: Part = {
  id: 'p3',
  partNumber: 'WR-2',
  description: 'Chip repair',
  quantity: 1,
  taxable: true,
  listPrice: 0,
  shopPrice: 0,
  carrierPrice: 0,
  nagsPartId: null,
  lineType: 'REPAIR',
};

function renderTab(parts: Part[]) {
  return renderWithProviders(
    <PartsAndInvoiceTab
      claimIdOrRef={null}
      isClaimSaved={false}
      carrierValue=""
      workshopValue=""
      vehicleYear={null}
      vehicleMake=""
      vehicleModel=""
      vehicleBodyStyle=""
      deductible={null}
      parts={parts}
      onItemsChanged={() => {}}
    />,
  );
}

describe('Parts & Invoice tab — $0 line flag + price tooltips (FE)', () => {
  it('flags a line priced $0 across List/Shop/Carrier', () => {
    renderTab([pricedPart, zeroPart]);
    expect(
      screen.getByText(/no price.*confirm before invoicing/i),
    ).toBeInTheDocument();
  });

  it('does not flag a normally-priced line', () => {
    renderTab([pricedPart]);
    expect(
      screen.queryByText(/no price.*confirm before invoicing/i),
    ).not.toBeInTheDocument();
  });

  it('does not flag a $0 REPAIR line (flat-per-job — $0 is rule-driven, not a miss)', () => {
    renderTab([pricedPart, zeroRepairPart]);
    expect(
      screen.queryByText(/no price.*confirm before invoicing/i),
    ).not.toBeInTheDocument();
  });

  it('explains each price column through an info tooltip', () => {
    renderTab([pricedPart]);
    expect(
      screen.getByRole('button', { name: /manufacturer \/ nags list price/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /what the shop charges/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /what the insurer is billed/i }),
    ).toBeInTheDocument();
  });
});
