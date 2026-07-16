import { apiClient } from '../../../api/apiClient';
import type { BatchedInvoice } from '../types/batch.types';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

/** One raw export row (per claim/invoice) returned by the finance bulk export. */
export interface ExportRow {
  batchNo:       string;
  controlNo:     string;
  shopName:      string;
  carrier:       string;
  customerName:  string;
  vehicle:       string;
  invoiceNumber: string;
  invoiceDate:   string;
  preTaxAmount:  number;
  taxAmount:     number;
  deductible:    number;
  totalSum:      number;
  exportedAt:    string;
}

export interface ExportResult {
  batchNo:    string | null;
  count:      number;
  exportedAt: string | null;
  rows:       ExportRow[];
}

/** One invoice inside a batch (GET /batches/:batchNo) — invoice fields plus
 *  the claim context the BE enriches in for the drill-down. */
export interface BatchInvoice {
  id:            string;
  invoiceNumber: string;
  invoiceDate:   string | null;
  controlNo:     string;
  customerName:  string;
  vehicle:       string;
  preTaxAmount:  number;
  taxAmount:     number;
  shopAdminFee:  number;
  /** GST on the admin fee (5%), separate from taxAmount (province tax on
   *  parts/labour). Needed so the row reconciles: preTax + tax + adminTax
   *  − deductible = totalSum. */
  shopAdminTax:  number;
  deductible:    number;
  totalSum:      number;
  exportedAt:    string | null;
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

  /** Invoices inside a single batch (GET /batches/:batchNo). */
  async getBatch(batchNo: string): Promise<BatchInvoice[]> {
    const env = await apiClient.get<Envelope<{ batchNo: string; items: BatchInvoice[] }>>(
      `/batches/${encodeURIComponent(batchNo)}`,
    );
    return env.data.items;
  },

  /** Count of INVOICED claims awaiting the finance batch export. */
  async pendingExport(): Promise<number> {
    const env = await apiClient.get<Envelope<{ count: number }>>('/invoices/export/pending');
    return env.data.count;
  },

  /**
   * Finance bulk export (Row 10): flip all INVOICED claims to EXPORTED as one
   * batch and return the raw rows for upload to Dynamics 365. MANAGER/ADMIN.
   */
  async exportInvoiced(): Promise<ExportResult> {
    const env = await apiClient.post<Envelope<ExportResult>>('/invoices/export');
    return env.data;
  },
};
