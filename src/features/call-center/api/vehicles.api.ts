import { apiClient } from '../../../api/apiClient';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface VehicleLookupItem {
  id:    number;
  label: string;
}

export interface VinLookupResult {
  vin: string;
  /** External decode (Sednove) — present even when NAGS has no match. */
  decoded: {
    year:  number;
    make:  string;
    model: string;
    bodyClass?:        string;
    trim?:             string;
    manufacturerName?: string;
  } | null;
  /** NAGS cascade match — null when the decoded vehicle isn't in the
   *  catalog; FE falls back to the manual cascade. */
  matched: {
    vehicleId:     number;
    makeId:        number;
    makeName:      string;
    modelId:       number;
    modelName:     string;
    bodyStyleId:   number;
    bodyStyleName: string;
  } | null;
  /** Partial match — make + model resolved but the body style was
   *  ambiguous (e.g. decoded "Pickup" vs NAGS cab-style names). FE
   *  pre-selects make/model and asks the user to pick from bodyStyles. */
  suggestion?: {
    makeId:     number;
    makeName:   string;
    modelId:    number;
    modelName:  string;
    bodyStyles: VehicleLookupItem[];
  } | null;
}

/**
 * Vehicle cascade + VIN lookups, proxied through simca-core (the NAGS API
 * key stays server-side). Feeds the GB-style searchable comboboxes on the
 * claim form's Vehicle Information section.
 *
 * Cascade order matters: makes(year) → models(year, makeId) →
 * bodyStyles(year, modelId). VIN lookup short-circuits all three.
 */
export const vehiclesApi = {
  async makes(year: number): Promise<VehicleLookupItem[]> {
    const env = await apiClient.get<Envelope<VehicleLookupItem[]>>(
      `/vehicles/makes?year=${year}`,
    );
    return env.data;
  },

  async models(year: number, makeId: number): Promise<VehicleLookupItem[]> {
    const env = await apiClient.get<Envelope<VehicleLookupItem[]>>(
      `/vehicles/models?year=${year}&makeId=${makeId}`,
    );
    return env.data;
  },

  async bodyStyles(year: number, modelId: number): Promise<VehicleLookupItem[]> {
    const env = await apiClient.get<Envelope<VehicleLookupItem[]>>(
      `/vehicles/body-styles?year=${year}&modelId=${modelId}`,
    );
    return env.data;
  },

  async vinLookup(vin: string): Promise<VinLookupResult> {
    const env = await apiClient.get<Envelope<VinLookupResult>>(
      `/vehicles/vin-lookup?vin=${encodeURIComponent(vin.trim().toUpperCase())}`,
    );
    return env.data;
  },
};
