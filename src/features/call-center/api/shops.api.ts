import { apiClient } from '../../../api/apiClient';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface ShopSummary {
  id:    string;
  name:  string;
  /** Body-shop inbox — used to prefill the Work Order send recipient. Null when
   *  the shop has no email on file yet. */
  email: string | null;
}

export const shopsApi = {
  async list(): Promise<ShopSummary[]> {
    const env = await apiClient.get<Envelope<{ items: ShopSummary[] }>>('/shops');
    return env.data.items;
  },
};
