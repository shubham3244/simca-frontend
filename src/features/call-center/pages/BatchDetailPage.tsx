import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatCurrency, formatDate } from '../../../utils/format';
import { batchesApi, type BatchInvoice } from '../api/batches.api';
import type { ApiErrorResponse } from '../../../types/api.types';

/**
 * Batch detail — the invoices inside one finance export batch (drill-down
 * from BatchedInvoicesPage). Read-only. Reached via /batched-invoices/:batchNo.
 * The BE (GET /batches/:batchNo) returns invoice-level rows only — claim /
 * customer metadata isn't in scope here.
 */
export function BatchDetailPage() {
  const { batchNo = '' } = useParams<{ batchNo: string }>();
  const [rows, setRows]       = useState<BatchInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // setState only in async callbacks (not synchronously in the effect body),
    // and `loading` starts true — so navigating in resolves cleanly.
    batchesApi
      .getBatch(batchNo)
      .then((items) => { if (!cancelled) { setRows(items); setError(null); } })
      .catch((err: ApiErrorResponse | undefined) => {
        if (!cancelled) setError(err?.message ?? 'Failed to load this batch.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [batchNo]);

  const total = rows.reduce((sum, r) => sum + r.totalSum, 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          to="/call-center/batched-invoices"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          Back to Batched Invoices
        </Link>
      </div>

      <div className="rounded-lg bg-card p-6 shadow-sm">
        <header className="flex flex-col gap-1">
          <p className="text-sm font-medium text-muted-foreground">Batch</p>
          <h1 className="text-xl font-semibold text-foreground">{batchNo}</h1>
          {!loading && !error && (
            <p className="text-sm text-muted-foreground">
              {rows.length} invoice{rows.length === 1 ? '' : 's'} · {formatCurrency(total)} total
            </p>
          )}
        </header>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-3 pr-4 font-medium">Claim No.</th>
                <th className="py-3 pr-4 font-medium">Customer</th>
                <th className="py-3 pr-4 font-medium">Vehicle</th>
                <th className="py-3 pr-4 font-medium">Invoice No.</th>
                <th className="py-3 pr-4 font-medium">Invoice Date</th>
                <th className="py-3 pr-4 text-right font-medium">Pre-tax</th>
                <th className="py-3 pr-4 text-right font-medium">Tax</th>
                <th className="py-3 pr-4 text-right font-medium">Admin Fee</th>
                <th className="py-3 pr-4 text-right font-medium">Admin Tax</th>
                <th className="py-3 pr-4 text-right font-medium">Deductible</th>
                <th className="py-3 pr-4 text-right font-medium">Total</th>
                <th className="py-3 pr-4 font-medium">Exported</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={12} className="py-12 text-center text-sm text-muted-foreground">Loading…</td></tr>
              ) : error ? (
                <tr><td colSpan={12} className="py-12 text-center text-sm text-destructive">{error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={12} className="py-12 text-center text-sm text-muted-foreground">No invoices in this batch.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-b border-border/60 last:border-b-0">
                    <td className="py-4 pr-4 font-medium text-foreground">{r.controlNo || '—'}</td>
                    <td className="py-4 pr-4 text-foreground">{r.customerName || '—'}</td>
                    <td className="py-4 pr-4 text-foreground">{r.vehicle || '—'}</td>
                    <td className="py-4 pr-4 text-foreground">{r.invoiceNumber}</td>
                    <td className="py-4 pr-4 text-foreground">{r.invoiceDate ? formatDate(r.invoiceDate) : '—'}</td>
                    <td className="py-4 pr-4 text-right text-foreground">{formatCurrency(r.preTaxAmount)}</td>
                    <td className="py-4 pr-4 text-right text-foreground">{formatCurrency(r.taxAmount)}</td>
                    <td className="py-4 pr-4 text-right text-foreground">{formatCurrency(r.shopAdminFee)}</td>
                    <td className="py-4 pr-4 text-right text-foreground">{formatCurrency(r.shopAdminTax)}</td>
                    <td className="py-4 pr-4 text-right text-foreground">{formatCurrency(r.deductible)}</td>
                    <td className="py-4 pr-4 text-right font-medium text-foreground">{formatCurrency(r.totalSum)}</td>
                    <td className="py-4 pr-4 text-foreground">{r.exportedAt ? formatDate(r.exportedAt) : '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
