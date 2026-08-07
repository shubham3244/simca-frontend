import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';

// ── Mock the data layer so the page mounts without real network ─────────────
vi.mock('../api/vehicles.api', () => ({
  vehiclesApi: {
    makes: vi.fn().mockResolvedValue([]),
    models: vi.fn().mockResolvedValue([]),
    bodyStyles: vi.fn().mockResolvedValue([]),
    vinLookup: vi.fn(),
  },
}));
vi.mock('../api/shops.api', () => ({ shopsApi: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../api/claims.api', () => ({
  claimsApi: {
    // The claim form reads its carrier options from the Insurer table now,
    // so every test that renders the page has to answer this call.
    selectableCarriers: vi.fn().mockResolvedValue([
      { code: 'BCAA INSURANCE', name: 'BCAA Insurance' },
      { code: 'ALLSTATE',       name: 'Allstate' },
    ]),
    findOne: vi.fn(), create: vi.fn(), update: vi.fn(), abort: vi.fn(),
    printWorkOrderPdf: vi.fn(), removePart: vi.fn(),
  },
}));
vi.mock('../api/customers.api', () => ({ customersApi: { create: vi.fn(), update: vi.fn() } }));
// Form seeds customerCountry from the topbar country → CA. This is the exact
// state that triggered the bug: pick a US address and the country flips CA→US.
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
  COUNTRIES: [{ code: 'CA', name: 'Canada' }],
}));
vi.mock('../api/places.api', () => ({
  placesApi: { autocomplete: vi.fn(), details: vi.fn() },
}));

// Imported AFTER the mocks are registered.
import { NewClaimPage } from './NewClaimPage';
import { placesApi, type ResolvedAddress } from '../api/places.api';

const autoMock = () => placesApi.autocomplete as ReturnType<typeof vi.fn>;
const detailsMock = () => placesApi.details as ReturnType<typeof vi.fn>;

/** Type into Address, click the single suggestion, and wait for onResolved. */
async function pickAddress(description: string, resolved: ResolvedAddress) {
  autoMock().mockResolvedValue([{ description, placeId: 'p1' }]);
  detailsMock().mockResolvedValue(resolved);

  fireEvent.change(screen.getByLabelText('Address'), { target: { value: '100 King' } });
  fireEvent.click(await screen.findByText(description, {}, { timeout: 2000 }));
  await waitFor(() => expect(detailsMock()).toHaveBeenCalledWith('p1'), { timeout: 2000 });
}

describe('NewClaimPage — address pick fills Province/State across countries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function renderForm() {
    renderWithProviders(<NewClaimPage />, { initialEntries: ['/call-center/claims/new'] });
    return screen.findByLabelText('Address');
  }

  it('fills a US state on a cross-country pick (CA-seeded form → US address)', async () => {
    await renderForm();

    await pickAddress('100 North Carolwood Drive, Los Angeles, CA, USA', {
      streetAddress: '100 North Carolwood Drive',
      city: 'Los Angeles',
      provinceState: 'CA', // Google shortText for California
      postalCode: '90077',
      country: 'US',
      formattedAddress: '100 North Carolwood Drive, Los Angeles, CA 90077, USA',
    });

    const province = screen.getByLabelText('Province/State') as HTMLSelectElement;
    // 'CA' only exists as a *US* option (California) — so a filled value proves
    // both the country flipped to US AND the province survived the switch.
    await waitFor(() => expect(province.value).toBe('CA'));
    expect(province.selectedOptions[0]?.textContent).toBe('California');
  });

  it('fills QC from the localized name "Québec" (same-country pick)', async () => {
    await renderForm();

    await pickAddress('1001 Boulevard Décarie, Montreal, QC, Canada', {
      streetAddress: '1001 Boulevard Décarie',
      city: 'Montréal',
      provinceState: 'Québec', // localized full name, not the code
      postalCode: 'H4A 3J1',
      country: 'CA',
      formattedAddress: '1001 Bd Décarie, Montréal, QC H4A 3J1, Canada',
    });

    const province = screen.getByLabelText('Province/State') as HTMLSelectElement;
    await waitFor(() => expect(province.value).toBe('QC'));
    expect(province.selectedOptions[0]?.textContent).toBe('Quebec');
  });
});
