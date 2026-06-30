import { apiClient } from '../../../api/apiClient';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface AddressSuggestion {
  description: string;
  placeId: string;
}

export interface ResolvedAddress {
  streetAddress: string;
  city: string;
  provinceState: string;
  postalCode: string;
  country: string;
  formattedAddress: string;
}

/**
 * Address autocomplete, proxied through simca-core (the Google API key stays
 * server-side — the browser never sees it). Mirrors vehicles.api's envelope
 * unwrap.
 *
 *   typing → autocomplete(input) → [{ description, placeId }]
 *   pick   → details(placeId)    → flat address that fills the form
 */
export const placesApi = {
  async autocomplete(input: string): Promise<AddressSuggestion[]> {
    const env = await apiClient.get<Envelope<AddressSuggestion[]>>(
      `/places/autocomplete?input=${encodeURIComponent(input)}`,
    );
    return env.data;
  },

  async details(placeId: string): Promise<ResolvedAddress> {
    const env = await apiClient.get<Envelope<ResolvedAddress>>(
      `/places/details?placeId=${encodeURIComponent(placeId)}`,
    );
    return env.data;
  },
};
