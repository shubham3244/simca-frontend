import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';

// ── Mock the data layer so the page mounts without real network ─────────────
vi.mock('../api/vehicles.api', () => ({
  vehiclesApi: {
    makes: vi.fn().mockResolvedValue([]),
    models: vi.fn().mockResolvedValue([]),
    bodyStyles: vi.fn().mockResolvedValue([]),
    // Returns a NAGS match so handleVinLookup fills vehicleMake — that lets us
    // verify the make-filled guard on a second VIN edit.
    vinLookup: vi.fn().mockResolvedValue({
      vin: '1HGBH41JXMN109186',
      decoded: null,
      matched: {
        vehicleId: 1, makeId: 10, makeName: 'Honda',
        modelId: 20, modelName: 'Civic',
        bodyStyleId: 30, bodyStyleName: 'Sedan',
      },
      suggestion: null,
    }),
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
// useCountry is a redux hook; the test store has no country slice, so stub it.
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({ code: 'CA', country: { code: 'CA', name: 'Canada' }, setCountry: vi.fn() }),
  COUNTRIES: [{ code: 'CA', name: 'Canada' }],
}));

// Imported AFTER the mocks are registered.
import { NewClaimPage } from './NewClaimPage';
import { vehiclesApi } from '../api/vehicles.api';

const VALID_VIN = '1HGBH41JXMN109186';
const OTHER_VIN = '2HGES16575H123456';
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('NewClaimPage — VIN auto-decode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function renderForm() {
    renderWithProviders(<NewClaimPage />, { initialEntries: ['/call-center/claims/new'] });
    // The VIN field renders immediately; awaiting it also flushes mount effects.
    return screen.findByPlaceholderText(VALID_VIN);
  }

  it('auto-decodes a complete VIN after the debounce, exactly once', async () => {
    const vin = await renderForm();

    fireEvent.change(vin, { target: { value: VALID_VIN } });
    expect(vehiclesApi.vinLookup).not.toHaveBeenCalled(); // still within the 600ms debounce

    await waitFor(
      () => expect(vehiclesApi.vinLookup).toHaveBeenCalledWith(VALID_VIN),
      { timeout: 2000 },
    );
    expect(vehiclesApi.vinLookup).toHaveBeenCalledTimes(1);
  });

  it('does not auto-decode an incomplete VIN', async () => {
    const vin = await renderForm();

    fireEvent.change(vin, { target: { value: '1HGBH41' } }); // 7 chars, not a full VIN
    await delay(800); // well past the debounce

    expect(vehiclesApi.vinLookup).not.toHaveBeenCalled();
  });

  it('does NOT re-decode once the vehicle is resolved (Akash: no re-run on a resolved vehicle)', async () => {
    const vin = await renderForm();

    fireEvent.change(vin, { target: { value: VALID_VIN } });
    await waitFor(
      () => expect(vehiclesApi.vinLookup).toHaveBeenCalledTimes(1),
      { timeout: 2000 },
    );
    // Deterministically wait for the decoded make to land — 'Honda' in the Make
    // field is the state that guards against a re-decode. (A fixed 100ms delay
    // here was flaky under full-suite parallel load: when the async setState
    // hadn't applied yet, the guard wasn't set and a 2nd decode fired.)
    await screen.findByDisplayValue('Honda');

    // Changing the VIN now (make already filled) must NOT trigger a 2nd decode.
    fireEvent.change(vin, { target: { value: OTHER_VIN } });
    await delay(800);

    expect(vehiclesApi.vinLookup).toHaveBeenCalledTimes(1);
  });

  it('auto-selects the decoded make on a VIN no-match so the model cascade loads (Bug B)', async () => {
    vi.mocked(vehiclesApi.vinLookup).mockResolvedValueOnce({
      vin: OTHER_VIN,
      decoded: { make: 'Ford', model: 'F-350', year: 2022 },
      matched: null,
      suggestion: null,
    } as never);
    // The year's makes include Ford → the resolve effect can auto-select it.
    vi.mocked(vehiclesApi.makes).mockResolvedValue([{ id: '10', label: 'Ford' }] as never);

    const vin = await renderForm();
    fireEvent.change(vin, { target: { value: OTHER_VIN } });

    // After the no-match, once makes load the effect auto-selects Ford and loads
    // its models — proving the cascade no longer dead-ends on "pick a make first".
    await waitFor(
      () => expect(vehiclesApi.models).toHaveBeenCalledWith(expect.anything(), 10),
      { timeout: 3000 },
    );
  });
});
