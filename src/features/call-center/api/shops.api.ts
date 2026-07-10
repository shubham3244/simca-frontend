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
  /** Number of jobs (claims) this shop has handled. The list arrives sorted by
   *  this desc so the picker surfaces the most-used shops first (preferred-shop
   *  suggestion — Julie 2026-07-10). */
  jobCount: number;
  /** Preferred-vendor ranking: > 0 = preferred (shown with a marker, sorted to
   *  the top), < 0 = avoided (sorted last), 0 = neutral. */
  priority: number;
}

export const shopsApi = {
  async list(): Promise<ShopSummary[]> {
    const env = await apiClient.get<Envelope<{ items: ShopSummary[] }>>('/shops');
    return env.data.items;
  },
};
