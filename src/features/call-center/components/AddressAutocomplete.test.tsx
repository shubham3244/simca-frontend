import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../api/places.api', () => ({
  placesApi: { autocomplete: vi.fn(), details: vi.fn() },
}));

import { AddressAutocomplete } from './AddressAutocomplete';
import { placesApi, type ResolvedAddress } from '../api/places.api';

const SUGGESTION = { description: '123 Main St, Toronto, ON, Canada', placeId: 'abc' };
const RESOLVED: ResolvedAddress = {
  streetAddress: '123 Main Street',
  city: 'Toronto',
  provinceState: 'ON',
  postalCode: 'M5V 2T6',
  country: 'CA',
  formattedAddress: '123 Main St, Toronto, ON M5V 2T6, Canada',
};
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Controlled wrapper — AddressAutocomplete needs a value + onChange owner. */
function Harness({ onResolved = () => {} }: { onResolved?: (a: ResolvedAddress) => void }) {
  const [value, setValue] = useState('');
  return (
    <AddressAutocomplete label="Address" value={value} onChange={setValue} onResolved={onResolved} />
  );
}

describe('AddressAutocomplete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (placesApi.autocomplete as ReturnType<typeof vi.fn>).mockResolvedValue([SUGGESTION]);
    (placesApi.details as ReturnType<typeof vi.fn>).mockResolvedValue(RESOLVED);
  });

  it('debounces, calls autocomplete, and renders suggestions (≥3 chars)', async () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '123 Main' } });

    await waitFor(() => expect(placesApi.autocomplete).toHaveBeenCalledWith('123 Main'), { timeout: 2000 });
    expect(await screen.findByText(SUGGESTION.description)).toBeInTheDocument();
  });

  it('does not call autocomplete for fewer than 3 characters', async () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '12' } });

    await delay(500); // past the 300ms debounce
    expect(placesApi.autocomplete).not.toHaveBeenCalled();
  });

  it('resolves details and fires onResolved when a suggestion is picked', async () => {
    const onResolved = vi.fn();
    render(<Harness onResolved={onResolved} />);
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '123 Main' } });

    fireEvent.click(await screen.findByText(SUGGESTION.description));

    await waitFor(() => expect(placesApi.details).toHaveBeenCalledWith('abc'), { timeout: 2000 });
    await waitFor(() => expect(onResolved).toHaveBeenCalledWith(RESOLVED), { timeout: 2000 });
  });
});
