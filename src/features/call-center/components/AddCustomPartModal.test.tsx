import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { AddCustomPartModal } from './AddCustomPartModal';
import { claimsApi } from '../api/claims.api';

// The custom-part modal is the fallback path for mouldings/hardware when the
// NAGS accessory wizard is gated off. It must carry the chosen line type so the
// backend rule-prices a $0 moulding instead of dropping it into an untyped
// 'OTHER' sundry at $0.
vi.mock('../api/claims.api', () => ({
  claimsApi: { addPart: vi.fn() },
}));

const mockAdd = claimsApi.addPart as ReturnType<typeof vi.fn>;

describe('AddCustomPartModal — line-type routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAdd.mockResolvedValue({});
  });

  function open() {
    renderWithProviders(
      <AddCustomPartModal isOpen onClose={() => {}} claimIdOrRef="WC-1" onComplete={() => {}} />,
    );
  }

  it('defaults to OTHER when the line type is left unchanged', async () => {
    open();
    fireEvent.change(screen.getByPlaceholderText(/OEM-73111/i), {
      target: { value: 'SUPPLIES-001' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add part/i }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(1));
    expect(mockAdd.mock.calls[0][1]).toMatchObject({
      partNumber: 'SUPPLIES-001',
      lineType: 'OTHER',
    });
  });

  it('sends lineType MOULDING at $0 so the backend applies the rule rate', async () => {
    open();
    fireEvent.change(screen.getByPlaceholderText(/OEM-73111/i), {
      target: { value: 'MLD-1' },
    });
    fireEvent.change(screen.getByLabelText(/line type/i), {
      target: { value: 'MOULDING' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add part/i }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(1));
    expect(mockAdd.mock.calls[0][1]).toMatchObject({
      partNumber: 'MLD-1',
      lineType: 'MOULDING',
      shopPrice: 0,
    });
  });

  it('sends a split accessory type (GEL_PAD) at $0 so the backend rule-prices it', async () => {
    open();
    fireEvent.change(screen.getByPlaceholderText(/OEM-73111/i), {
      target: { value: 'GEL-1' },
    });
    fireEvent.change(screen.getByLabelText(/line type/i), {
      target: { value: 'GEL_PAD' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add part/i }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(1));
    expect(mockAdd.mock.calls[0][1]).toMatchObject({
      partNumber: 'GEL-1',
      lineType: 'GEL_PAD',
      shopPrice: 0,
    });
  });

  it('sends lineType HARDWARE when Hardware is picked', async () => {
    open();
    fireEvent.change(screen.getByPlaceholderText(/OEM-73111/i), {
      target: { value: 'HW-1' },
    });
    fireEvent.change(screen.getByLabelText(/line type/i), {
      target: { value: 'HARDWARE' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add part/i }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(1));
    expect(mockAdd.mock.calls[0][1]).toMatchObject({
      partNumber: 'HW-1',
      lineType: 'HARDWARE',
    });
  });

  it('sends lineType ADHESIVE with a kitSize so the backend rule-prices it', async () => {
    open();
    fireEvent.change(screen.getByPlaceholderText(/OEM-73111/i), {
      target: { value: 'ADH-1' },
    });
    fireEvent.change(screen.getByLabelText(/line type/i), {
      target: { value: 'ADHESIVE' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add part/i }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(1));
    expect(mockAdd.mock.calls[0][1]).toMatchObject({
      partNumber: 'ADH-1',
      lineType: 'ADHESIVE',
      shopPrice: 0,
      kitSize: 1, // default so kitFlatByHours resolves to the carrier's rate
    });
  });
});
