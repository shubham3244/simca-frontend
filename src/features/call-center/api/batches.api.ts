import { apiClient } from '../../../api/apiClient';
import type { BatchedInvoice } from '../types/batch.types';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

/**
 * Backend returns `{ items: [...] }`. Frontend's `BatchedInvoice` matches the
 * BE shape exactly (batchNo, totalAmount, dateCreated, exported) so no adapter
 * needed.
 */
export const batchesApi = {
  async list(): Promise<BatchedInvoice[]> {
    const env = await apiClient.get<Envelope<{ items: BatchedInvoice[] }>>('/batches');
    return env.data.items;
  },
};
