import { apiClient } from '../../../api/apiClient';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface ShopSummary {
  id:   string;
  name: string;
}

export const shopsApi = {
  async list(): Promise<ShopSummary[]> {
    const env = await apiClient.get<Envelope<{ items: ShopSummary[] }>>('/shops');
    return env.data.items;
  },
};
