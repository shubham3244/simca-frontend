import { apiClient } from '../../../api/apiClient';
import type { CountryCode } from '../../../lib/locations';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface CreateCustomerInput {
  shopId?:        string;
  firstName:      string;
  lastName:       string;
  email?:         string;
  phone?:         string;
  streetAddress?: string;
  city?:          string;
  provinceState?: string;
  postalCode?:    string;
  country?:       CountryCode;
}

export interface CustomerSummary {
  id:             string;
  firstName:      string;
  lastName:       string;
  email:          string | null;
  phone:          string | null;
  streetAddress:  string | null;
  city:           string | null;
  provinceState:  string | null;
  postalCode:     string | null;
  country:        string | null;
}

export type UpdateCustomerInput = Partial<Omit<CreateCustomerInput, 'shopId'>>;

export const customersApi = {
  async create(input: CreateCustomerInput): Promise<CustomerSummary> {
    const env = await apiClient.post<Envelope<CustomerSummary>>('/customers', input);
    return env.data;
  },

  /**
   * `claimContextId` (UUID or controlNo) ties any field-level audit entries
   * the BE writes to that claim's View Logs timeline. Pass it whenever the
   * caller is editing a customer through a claim form.
   */
  async update(
    id: string,
    input: UpdateCustomerInput,
    claimContextId?: string,
  ): Promise<CustomerSummary> {
    const qs = claimContextId
      ? `?claimContextId=${encodeURIComponent(claimContextId)}`
      : '';
    const env = await apiClient.patch<Envelope<CustomerSummary>>(
      `/customers/${id}${qs}`,
      input,
    );
    return env.data;
  },
};
