import { useForm } from 'react-hook-form';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { WorkshopSection, defaultValues } from './NewClaimPage';
import type { AssignedShop } from '../components/ShopLocatorField';

/**
 * Drives the real WorkshopSection (now the shop-locator field) with a live
 * react-hook-form instance. Invariants under test:
 *  - the distance search is gated on a geocodable customer location, but the
 *    "pick from the full list" escape stays enabled — shopId is SAVE-tier
 *    while the address is SEND-tier, so a claim must remain savable without a
 *    location (2026-07-09 finding);
 *  - edit mode (locked) renders the assignment read-only (creation-only on
 *    the BE — UpdateClaimDto rejects shopId);
 *  - the stale-distance warning surfaces when the location changed after
 *    assignment.
 */
function Harness({
  customerLocation = null,
  assignedShop = null,
  locked = false,
  staleDistance = false,
  onFindShops = () => {},
  onOpenFullList = () => {},
}: {
  customerLocation?: string | null;
  assignedShop?: AssignedShop | null;
  locked?: boolean;
  staleDistance?: boolean;
  onFindShops?: () => void;
  onOpenFullList?: () => void;
}) {
  const {
    register,
    formState: { errors },
  } = useForm({ defaultValues: defaultValues() });

  return (
    <WorkshopSection
      register={register}
      errors={errors}
      customerLocation={customerLocation}
      assignedShop={assignedShop}
      searching={false}
      locked={locked}
      staleDistance={staleDistance}
      onFindShops={onFindShops}
      onOpenFullList={onOpenFullList}
    />
  );
}

const ASSIGNED: AssignedShop = {
  id: 'shop-1',
  name: 'Speedy Glass of Abbotsford',
  address: '31893 South Fraser Way, Abbotsford BC, V2T1V4',
  distanceKm: 0.6,
  network: null,
};

describe('New Claim — Workshop/Shop locator field (FE)', () => {
  it('gates the distance search on location, but keeps the full-list escape enabled (save-tier)', () => {
    const onOpenFullList = vi.fn();
    renderWithProviders(<Harness customerLocation={null} onOpenFullList={onOpenFullList} />);

    expect(screen.getByRole('button', { name: /find nearby shops/i })).toBeDisabled();
    // Save-tier escape: a shop must be assignable with NO location.
    const escape = screen.getByRole('button', { name: /pick from the full list/i });
    expect(escape).toBeEnabled();
    fireEvent.click(escape);
    expect(onOpenFullList).toHaveBeenCalledTimes(1);
  });

  it('clicking the (input-looking) empty field opens the right flow: full list without location, search with one', () => {
    const onFindShops = vi.fn();
    const onOpenFullList = vi.fn();
    const { unmount } = renderWithProviders(
      <Harness customerLocation={null} onFindShops={onFindShops} onOpenFullList={onOpenFullList} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /choose a shop/i }));
    expect(onOpenFullList).toHaveBeenCalledTimes(1);
    expect(onFindShops).not.toHaveBeenCalled();
    unmount();

    renderWithProviders(
      <Harness customerLocation="Calgary, AB" onFindShops={onFindShops} onOpenFullList={onOpenFullList} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /choose a shop/i }));
    expect(onFindShops).toHaveBeenCalledTimes(1);
    expect(onOpenFullList).toHaveBeenCalledTimes(1); // unchanged from the first render
  });

  it('enables the search once a geocodable location exists, showing the anchor', () => {
    const onFindShops = vi.fn();
    renderWithProviders(
      <Harness customerLocation="Calgary, AB, T2S 1X6" onFindShops={onFindShops} />,
    );

    const trigger = screen.getByRole('button', { name: /find nearby shops/i });
    expect(trigger).toBeEnabled();
    expect(screen.getByText(/ready to search near/i)).toBeInTheDocument();
    expect(screen.getByText('Calgary, AB, T2S 1X6')).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(onFindShops).toHaveBeenCalledTimes(1);
  });

  it('renders the assignment with distance + "at assignment", and Change shop when unlocked', () => {
    renderWithProviders(<Harness assignedShop={ASSIGNED} />);

    expect(screen.getByText('Speedy Glass of Abbotsford')).toBeInTheDocument();
    expect(screen.getByText('0.6 km')).toBeInTheDocument();
    expect(screen.getByText('at assignment')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /change shop/i })).toBeInTheDocument();
  });

  it('locked (edit mode): read-only — no Change shop, "set at creation" note instead', () => {
    renderWithProviders(<Harness assignedShop={ASSIGNED} locked />);

    expect(screen.queryByRole('button', { name: /change shop/i })).not.toBeInTheDocument();
    // The exact in-field note (the Section description ALSO mentions "set at
    // creation", so match the note's precise text).
    expect(screen.getByText('set at creation')).toBeInTheDocument();
  });

  it('hides the km badge for legacy assignments with no distance snapshot', () => {
    renderWithProviders(
      <Harness assignedShop={{ ...ASSIGNED, distanceKm: null, address: null }} />,
    );
    expect(screen.getByText('Speedy Glass of Abbotsford')).toBeInTheDocument();
    expect(screen.queryByText(/km$/)).not.toBeInTheDocument();
  });

  it('surfaces the stale-distance warning when the location changed after assignment', () => {
    renderWithProviders(<Harness assignedShop={ASSIGNED} staleDistance />);
    expect(screen.getByText(/location changed after this shop was assigned/i)).toBeInTheDocument();
  });
});
