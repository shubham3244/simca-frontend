import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { cn } from '../../../utils/cn';
import { useAppSelector } from '../../../hooks/useAppStore';
import { formatCurrency, formatDate } from '../../../utils/format';
import { batchesApi, type ExportRow } from '../api/batches.api';
import type { ApiErrorResponse } from '../../../types/api.types';
import type { BatchedInvoice } from '../types/batch.types';

export function BatchedInvoicesPage() {
  const navigate = useNavigate();
  // The export endpoint is ADMIN-only — hide the action for everyone else
  // (defense-in-depth: the page itself is URL-reachable by CSR for read-only
  // viewing, but a non-admin clicking Export would just 403).
  const isAdmin = useAppSelector((s) => s.auth.user?.role) === 'ADMIN';
  const [batches, setBatches]           = useState<BatchedInvoice[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading]           = useState(true);
  const [error,   setError]             = useState<string | null>(null);
  const [exporting, setExporting]       = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([batchesApi.list(), batchesApi.pendingExport()])
      .then(([rows, pending]) => { if (!cancelled) { setBatches(rows); setPendingCount(pending); } })
      .catch((err: ApiErrorResponse | undefined) => {
        if (!cancelled) setError(err?.message ?? 'Failed to load batches.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Finance bulk export (Row 10): flip all INVOICED claims to EXPORTED as one
  // batch, download the raw rows as CSV (finance reformats → Dynamics 365).
  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await batchesApi.exportInvoiced();
      if (!res.batchNo || res.count === 0) {
        toast('No invoiced claims to export right now.');
        return;
      }
      downloadCsv(`${res.batchNo}.csv`, toCsv(res.rows));
      toast.success(`Exported ${res.count} claim${res.count === 1 ? '' : 's'} as ${res.batchNo}`);
      const [rows, pending] = await Promise.all([batchesApi.list(), batchesApi.pendingExport()]);
      setBatches(rows);
      setPendingCount(pending);
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          to="/call-center/claims"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          Back to Claims
        </Link>
      </div>

      <div className="rounded-lg bg-card p-6 shadow-sm">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <h1 className="text-xl font-semibold text-foreground">Batched Invoices</h1>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <Button
                onClick={() => void handleExport()}
                isLoading={exporting}
                disabled={pendingCount === 0}
                title={pendingCount === 0 ? 'No invoiced claims awaiting export' : 'Export all invoiced claims as a batch (finance → Dynamics 365)'}
                leftIcon={
                  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                }
              >
                Export invoiced{pendingCount > 0 ? ` (${pendingCount})` : ''}
              </Button>
            )}
            {pendingCount > 0 && (
              <Button
                variant="outline"
                onClick={() => navigate('/call-center/claims?status=INVOICED')}
                title="See the invoiced claims awaiting export — these are what the export will sweep"
                leftIcon={
                  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                }
              >
                View invoiced ({pendingCount})
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => navigate('/call-center/claims')}
              leftIcon={
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              }
            >
              View Claims
            </Button>
            <Button
              variant="outline"
              onClick={() => window.print()}
              leftIcon={
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" />
                </svg>
              }
            >
              Print
            </Button>
          </div>
        </header>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-160 text-sm">
            <thead>
              <tr className="border-b border-border text-left text-foreground">
                <th className="py-3 pr-4 font-semibold">No.</th>
                <th className="py-3 pr-4 font-semibold">Total</th>
                <th className="py-3 pr-4 font-semibold">Date Created</th>
                <th className="py-3 pr-4 font-semibold">Exported</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-sm text-muted-foreground">
                    Loading batches…
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-sm text-destructive">
                    {error}
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-12 text-center text-sm text-muted-foreground"
                  >
                    No batched invoices yet.
                  </td>
                </tr>
              ) : (
                batches.map((batch) => (
                  <tr
                    key={batch.batchNo}
                    className="border-b border-border/60 last:border-b-0"
                  >
                    <td className="py-4 pr-4">
                      <Link
                        to={`/call-center/batched-invoices/${batch.batchNo}`}
                        className="font-medium text-foreground underline-offset-2 hover:underline"
                      >
                        {batch.batchNo}
                      </Link>
                    </td>
                    <td className="py-4 pr-4 text-foreground">
                      {formatCurrency(batch.totalAmount)}
                    </td>
                    <td className="py-4 pr-4 text-foreground">
                      {formatDate(batch.dateCreated)}
                    </td>
                    <td className="py-4 pr-4">
                      <ExportedBadge exported={batch.exported} />
                    </td>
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

const EXPORT_COLUMNS: (keyof ExportRow)[] = [
  'batchNo', 'controlNo', 'shopName', 'carrier', 'customerName', 'vehicle',
  'invoiceNumber', 'invoiceDate', 'preTaxAmount', 'taxAmount', 'deductible', 'totalSum', 'exportedAt',
];

/**
 * Columns Excel must read as TEXT, not numbers.
 *
 * controlNo went all-digit on 2026-07-31, so Excel now types "2000015" and a
 * migrated "918170" as numbers while a legacy credit "C910222" stays text — a
 * mixed-type key column in the sheet finance reformats for Dynamics 365, where
 * a VLOOKUP/MATCH keyed on it silently fails to join across the two families.
 * Leading zeros on a migrated number would be eaten too.
 */
const TEXT_COLUMNS = new Set(['controlNo', 'invoiceNumber']);

function toCsv(rows: ExportRow[]): string {
  // ="…" is the form Excel honours as text on import; quoting alone does not
  // stop it coercing a digit string to a number.
  const asText = (v: unknown) =>
    `"=""${String(v ?? '').replace(/"/g, '""')}"""`;
  const esc = (v: unknown) => {
    let s = String(v ?? '');
    // Formula-injection guard — finance opens this raw CSV in Excel, and
    // customer/shop names are free text. Neutralise leading =, +, -, @, tab, CR.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = EXPORT_COLUMNS.join(',');
  const body = rows
    .map((r) => EXPORT_COLUMNS.map((c) => (TEXT_COLUMNS.has(c) ? asText(r[c]) : esc(r[c]))).join(','))
    .join('\n');
  return `${header}\n${body}\n`;
}

function downloadCsv(filename: string, csv: string) {
  // Raw export for finance to reformat + upload to Dynamics 365.
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ExportedBadge({ exported }: { exported: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold',
        exported
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-amber-100 text-amber-800',
      )}
    >
      {exported ? 'Yes' : 'No'}
    </span>
  );
}
