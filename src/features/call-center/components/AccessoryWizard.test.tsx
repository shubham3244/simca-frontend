import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { AccessoryWizard } from './AccessoryWizard';
import { claimsApi, type NagsAccessoryRow } from '../api/claims.api';

vi.mock('../api/claims.api', () => ({
  claimsApi: {
    getNagsAccessories: vi.fn(),
    getPricingPreview:  vi.fn(),
    addPart:            vi.fn(),
  },
}));

const mockAcc = claimsApi.getNagsAccessories as ReturnType<typeof vi.fn>;

function mouldingRow(over: Partial<NagsAccessoryRow> = {}): NagsAccessoryRow {
  return {
    nagsHwId: 'HML039676',
    description: '(Moulding) Underside',
    hwTypeCd: 'ML',
    defaultQuantity: 1,
    placementSeq: 1,
    callout: 'M',
    manufacturer: 'Gold Glass Group',
    hasNotes: false,
    price: 42.5, // NAGS list price surfaced by the BE
    ...over,
  };
}

describe('AccessoryWizard — NAGS price pre-fill for moulding/hardware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (claimsApi.getPricingPreview as ReturnType<typeof vi.fn>).mockResolvedValue({
      rule: { kitFlatByHours: {}, calibration: { static: 0, dynamic: 0, double: 0 } },
    });
    // Adhesive step empty; moulding step returns one priced row.
    mockAcc.mockImplementation((_id: string, _glass: string, kind: string) =>
      Promise.resolve(kind === 'MOULDING' ? [mouldingRow()] : []),
    );
  });

  it("pre-fills the moulding line with the NAGS price instead of $0", async () => {
    renderWithProviders(
      <AccessoryWizard
        isOpen
        onClose={() => {}}
        claimIdOrRef="WC-1"
        parentPartId="p1"
        parentPartNumber="FW04768GTYN"
        glassId="FW04260"
        parentDescription="Windshield"
        onComplete={() => {}}
      />,
    );

    // Wizard opens on the Adhesive step; advance to Moulding.
    await screen.findByRole('button', { name: /next/i });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    // The moulding row's Price input shows the NAGS list price (42.5), not 0 —
    // so the CSR never has to key in a price for a part they don't handle.
    await waitFor(() => expect(screen.getByDisplayValue('42.5')).toBeInTheDocument());
  });
});
