import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  ShopLocatorField,
  ShopPickerModal,
  type ShopLocatorShop,
} from './ShopLocatorField';

// Shop Locator port (design handoff, states 1/2/4 field + 3/3b/3c/3d modal).
// Covers the location gate, the two-step select→assign flow, the rural-empty
// vs search-failed distinction, out-of-network handling, the assigned field's
// data-gated badges, and the always-enabled full-list escape hatch.

const CALGARY = '2321 4 St SW, Calgary, AB T2S 1X6';
const VULCAN_ADDR = '4400 Range Rd 12, Vulcan, AB T0L 2B0';

function makeShop(
  partial: Pick<ShopLocatorShop, 'id' | 'name' | 'rank'> & Partial<ShopLocatorShop>,
): ShopLocatorShop {
  return { address: null, distanceKm: null, network: null, mobile: null, ...partial };
}

const CITY = makeShop({
  id: 's1', name: 'City Auto Glass Experts', rank: 1,
  address: '88 4 Ave SW, Calgary, AB T2P 0K7', distanceKm: 0.6, network: 'preferred', mobile: true,
});
const DOWNTOWN = makeShop({
  id: 's2', name: 'Downtown Glass & Mirrors', rank: 2,
  address: '201 17 Ave SW, Calgary, AB T2S 0A2', distanceKm: 1.9, network: 'in', mobile: false,
});
const VULCAN = makeShop({
  id: 's3', name: 'Vulcan Windshield & Glass', rank: 1,
  address: '112 Centre St, Vulcan, AB T0L 2B0', distanceKm: 3.1, network: 'out', mobile: false,
});
const HIGH_RIVER = makeShop({
  id: 's4', name: 'High River Auto Glass', rank: 2,
  address: '610 1 St SW, High River, AB T1V 1M5', distanceKm: 54, network: 'in', mobile: true,
});

function renderModal(over: Partial<Parameters<typeof ShopPickerModal>[0]> = {}) {
  const props = {
    anchorAddress: CALGARY,
    carrier: 'Allstate',
    shops: [CITY, DOWNTOWN],
    onAssign: vi.fn(),
    onClose: vi.fn(),
    onChangeAddress: vi.fn(),
    ...over,
  };
  render(<ShopPickerModal {...props} />);
  return props;
}

describe('ShopLocatorField — the claim-form field', () => {
  it('gates the trigger (really disabled) with an aria-describedby note when no location', () => {
    renderFn({ customerLocation: null });

    const trigger = screen.getByRole('button', { name: /find nearby shops/i });
    expect(trigger).toBeDisabled();

    const noteId = trigger.getAttribute('aria-describedby') ?? '';
    expect(noteId).not.toBe('');
    const note = document.getElementById(noteId);
    expect(note).not.toBeNull();
    expect(note?.textContent).toMatch(/postal code or city \+ province/i);

    // Empty field styling companion: no shop yet.
    expect(screen.getByText('No shop selected yet')).toBeInTheDocument();
  });

  it('enables the trigger and shows the green "Ready to search near" note once a location exists', () => {
    renderFn({ customerLocation: CALGARY });

    const trigger = screen.getByRole('button', { name: /find nearby shops/i });
    expect(trigger).toBeEnabled();

    const noteId = trigger.getAttribute('aria-describedby') ?? '';
    const note = document.getElementById(noteId);
    expect(note?.textContent).toMatch(/ready to search near/i);
    expect(note?.textContent).toContain(CALGARY);
  });

  it('shows the inline spinner state ("Finding shops…") while searching', () => {
    renderFn({ customerLocation: CALGARY, searching: true });
    expect(screen.getByRole('button', { name: /finding shops/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /find nearby shops/i })).not.toBeInTheDocument();
  });

  it('assigned: shop name + "at assignment" + Change shop; null distance/network render no badges', () => {
    const onFindShops = vi.fn();
    renderFn({
      customerLocation: CALGARY,
      assignedShop: {
        id: 's9', name: 'City Auto Glass Experts',
        address: '88 4 Ave SW, Calgary, AB T2P 0K7', distanceKm: null, network: null,
      },
      onFindShops,
    });

    expect(screen.getByText('City Auto Glass Experts')).toBeInTheDocument();
    expect(screen.getByText('at assignment')).toBeInTheDocument();

    // v1 data gaps: no km badge when distanceKm is null, no network badge when network is null.
    expect(screen.queryByText(/\d+(\.\d+)?\s?km/)).not.toBeInTheDocument();
    expect(screen.queryByText(/in-network|preferred|out-of-network/i)).not.toBeInTheDocument();

    // Read-only field — changed only via the picker.
    expect(screen.queryByRole('button', { name: /find nearby shops/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /change shop/i }));
    expect(onFindShops).toHaveBeenCalledTimes(1);
  });

  it('assigned with data: renders the km badge and network badge', () => {
    renderFn({
      customerLocation: CALGARY,
      assignedShop: {
        id: 's1', name: 'City Auto Glass Experts',
        address: '88 4 Ave SW, Calgary, AB T2P 0K7', distanceKm: 0.6, network: 'preferred',
      },
    });
    expect(screen.getByText('0.6 km')).toBeInTheDocument();
    expect(screen.getByText('Preferred · Allstate')).toBeInTheDocument();
  });

  it('the "or pick from the full list" escape link stays enabled with no location and fires onOpenFullList', () => {
    const onOpenFullList = vi.fn();
    renderFn({ customerLocation: null, onOpenFullList });

    const link = screen.getByRole('button', { name: /or pick from the full list/i });
    expect(link).toBeEnabled();
    fireEvent.click(link);
    expect(onOpenFullList).toHaveBeenCalledTimes(1);
  });

  function renderFn(over: Partial<Parameters<typeof ShopLocatorField>[0]> = {}) {
    const props = {
      customerLocation: null,
      assignedShop: null,
      carrier: 'Allstate',
      onFindShops: vi.fn(),
      onOpenFullList: vi.fn(),
      ...over,
    };
    render(<ShopLocatorField {...props} />);
    return props;
  }
});

describe('ShopPickerModal — ranked list (state 3)', () => {
  it('is a labeled modal dialog with a Close button and the static "Nearest first" sub-header', () => {
    renderModal();

    const dialog = screen.getByRole('dialog', { name: 'Find a shop near the customer' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(within(dialog).getByText('Nearest first')).toBeInTheDocument();
  });

  it('two-step select → assign: Assign is disabled until a row is Selected, then emits the shop', () => {
    const { onAssign } = renderModal();

    // No selection yet → footer primary disabled with the generic label.
    const assign = screen.getByRole('button', { name: 'Assign selected shop' });
    expect(assign).toBeDisabled();

    // Select the NON-recommended row: green ring is independent of the blue reco ring.
    const row2 = screen.getByTestId('shop-card-s2');
    fireEvent.click(within(row2).getByRole('button', { name: 'Select' }));
    expect(within(row2).getByRole('button', { name: 'Selected' })).toBeInTheDocument();
    expect(row2.className).toContain('border-[#0F9D58]'); // green = selected

    const row1 = screen.getByTestId('shop-card-s1');
    expect(row1.className).toContain('border-[#BCD3FF]'); // blue = recommended, still
    expect(row1.className).not.toContain('border-[#0F9D58]');
    expect(within(row1).getByText('Nearest in-network')).toBeInTheDocument();

    // Primary relabels to the selected shop and enables.
    const assignNow = screen.getByRole('button', { name: 'Assign · Downtown Glass & Mirrors' });
    expect(assignNow).toBeEnabled();
    fireEvent.click(assignNow);
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(onAssign).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2', name: 'Downtown Glass & Mirrors' }),
    );
  });

  it('NEAR anchor row shows the address with a Change button wired to onChangeAddress', () => {
    const { onChangeAddress } = renderModal();
    expect(screen.getByText('Near')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent(CALGARY);
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChangeAddress).toHaveBeenCalledTimes(1);
  });

  it('v1 gating: network + mobile pills hidden by default; Next-day appt rendered but disabled', () => {
    renderModal();

    expect(screen.queryByRole('button', { name: /network only/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mobile service/i })).not.toBeInTheDocument();

    const nextDay = screen.getByRole('button', { name: /next-day appt/i });
    expect(nextDay).toBeDisabled();
    expect(nextDay).toHaveAttribute('title', 'Planned — needs scheduling data');

    // No onRadiusChange handler → the radius control is hidden, never dead.
    expect(screen.queryByRole('combobox', { name: /search radius/i })).not.toBeInTheDocument();
  });

  it('radius select (when wired) is a real control that reports the new radius', () => {
    const onRadiusChange = vi.fn();
    renderModal({ shops: [CITY], anchorAddress: CALGARY, onRadiusChange });
    const select = screen.getByRole('combobox', { name: /search radius/i });
    expect(select).toHaveValue('25');
    fireEvent.change(select, { target: { value: '50' } });
    expect(onRadiusChange).toHaveBeenCalledWith(50);
  });

  it('network pill (when enabled) is a real aria-pressed toggle, default ON, revealing OON rows when off', () => {
    renderModal({ shops: [VULCAN, HIGH_RIVER], showNetworkFilter: true, anchorAddress: VULCAN_ADDR });

    const pill = screen.getByRole('button', { name: /allstate network only/i });
    expect(pill).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('shop-card-s3')).not.toBeInTheDocument(); // OON filtered out

    fireEvent.click(pill);
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('shop-card-s3')).toBeInTheDocument();
  });
});

describe('ShopPickerModal — empty vs failed (states 3b / 3c)', () => {
  it('3b rural-empty (v1, no network data): honest copy without "in-network", polite live region, nearest-beyond primary', () => {
    const onShowNearestBeyond = vi.fn();
    renderModal({
      shops: [], nearestBeyondKm: 60, anchorAddress: VULCAN_ADDR, onShowNearestBeyond,
    });

    // v1 has no shop↔carrier network data, so the copy must not claim "in-network".
    expect(screen.getByText('No shops within 25 km')).toBeInTheDocument();
    expect(screen.getByTestId('shop-picker-results')).toHaveAttribute('aria-live', 'polite');

    const cta = screen.getByRole('button', { name: 'Show nearest shop (60 km)' });
    fireEvent.click(cta);
    expect(onShowNearestBeyond).toHaveBeenCalledTimes(1);

    // "Include out-of-network" is a network-filter recovery — hidden without the filter.
    expect(screen.queryByRole('button', { name: 'Include out-of-network shops' })).not.toBeInTheDocument();
    expect(screen.getByText('0 shops within 25 km')).toBeInTheDocument();
    // No Assign primary in the empty state.
    expect(screen.queryByRole('button', { name: /^assign/i })).not.toBeInTheDocument();
  });

  it('3b rural-empty with the network filter (phase 2): in-network copy + OON recovery', () => {
    renderModal({
      shops: [], nearestBeyondKm: 60, anchorAddress: VULCAN_ADDR, showNetworkFilter: true,
    });
    expect(screen.getByText('No in-network shops within 25 km')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show nearest in-network shop (60 km)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Include out-of-network shops' })).toBeInTheDocument();
  });

  it('3b without nearestBeyondKm: no nearest-beyond primary, fallback copy', () => {
    renderModal({ shops: [], anchorAddress: VULCAN_ADDR });
    expect(screen.queryByRole('button', { name: /show nearest in-network shop/i })).not.toBeInTheDocument();
    expect(screen.getByText(/no shops match/i)).toBeInTheDocument();
  });

  it('3c search-failed: distinct error copy, retry actions, honest footer, assertive live region', () => {
    const onChangeAddress = vi.fn();
    const onOpenFullList = vi.fn();
    renderModal({
      shops: [CITY],
      searchError: 'geocode-failed',
      anchorAddress: 'T0L 2BO — postal code not recognized',
      onChangeAddress,
      onOpenFullList,
    });

    expect(screen.getByText(/couldn.t locate this address/i)).toBeInTheDocument();
    expect(screen.getByText(/search didn.t run — nothing was filtered out/i)).toBeInTheDocument();
    expect(screen.getByTestId('shop-picker-results')).toHaveAttribute('aria-live', 'assertive');

    fireEvent.click(screen.getByRole('button', { name: 'Edit address & retry' }));
    expect(onChangeAddress).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pick from full list' }));
    expect(onOpenFullList).toHaveBeenCalledTimes(1);

    // The failed state renders no shop rows and no Assign primary.
    expect(screen.queryByTestId('shop-card-s1')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^assign/i })).not.toBeInTheDocument();
  });
});

describe('ShopPickerModal — out-of-network included (state 3d)', () => {
  it('OON row gets the amber badge; selecting it relabels the primary "(needs approval)"; footer counts OON', () => {
    const { onAssign } = renderModal({ shops: [VULCAN, HIGH_RIVER], anchorAddress: VULCAN_ADDR });

    const oonRow = screen.getByTestId('shop-card-s3');
    expect(within(oonRow).getByText('Out-of-network · may need approval')).toBeInTheDocument();

    // Top-ranked row is OON → nothing may claim "Nearest in-network".
    expect(screen.queryByText('Nearest in-network')).not.toBeInTheDocument();

    fireEvent.click(within(oonRow).getByRole('button', { name: 'Select' }));
    const assign = screen.getByRole('button', {
      name: 'Assign · Vulcan Windshield & Glass (needs approval)',
    });
    expect(assign).toBeEnabled();
    fireEvent.click(assign);
    expect(onAssign).toHaveBeenCalledWith(expect.objectContaining({ id: 's3', network: 'out' }));

    expect(screen.getByText('2 shops within 25 km · 1 out-of-network')).toBeInTheDocument();
  });
});
