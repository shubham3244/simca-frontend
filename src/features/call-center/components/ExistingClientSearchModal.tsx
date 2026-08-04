import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { formatDate } from '../../../utils/format';
import { claimsApi } from '../api/claims.api';
import type { ClaimSummary } from '../types/claim.types';

interface ExistingClientSearchModalProps {
  isOpen:  boolean;
  onClose: () => void;
  /** Fired when the CSR clicks Copy on a result row. Parent decides what
   *  happens next — in Chunk 3 this will switch to the copy-blocks view. */
  onSelect: (source: ClaimSummary) => void;
}

interface Filters {
  controlNo: string;
  firstName: string;
  lastName:  string;
  phone:     string;
}

const EMPTY_FILTERS: Filters = { controlNo: '', firstName: '', lastName: '', phone: '' };
const PAGE_SIZE = 25;

export function ExistingClientSearchModal({
  isOpen,
  onClose,
  onSelect,
}: ExistingClientSearchModalProps) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page,    setPage]    = useState(1);
  const [results, setResults] = useState<ClaimSummary[]>([]);
  const [total,   setTotal]   = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchPage = useCallback(async (targetPage: number, currentFilters: Filters) => {
    setLoading(true);
    try {
      const response = await claimsApi.list({
        page:      targetPage,
        limit:     PAGE_SIZE,
        controlNo: currentFilters.controlNo.trim() || undefined,
        firstName: currentFilters.firstName.trim() || undefined,
        lastName:  currentFilters.lastName.trim()  || undefined,
        phone:     currentFilters.phone.trim()     || undefined,
      });
      setResults(response.items);
      setTotal(response.total);
      setPage(response.page);
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to search claims';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-load page 1 on open; reset state on close.
  useEffect(() => {
    if (isOpen) {
      fetchPage(1, EMPTY_FILTERS);
      setFilters(EMPTY_FILTERS);
    } else {
      setResults([]);
      setTotal(0);
      setPage(1);
      setFilters(EMPTY_FILTERS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSearch = () => fetchPage(1, filters);
  const handleReset  = () => {
    setFilters(EMPTY_FILTERS);
    fetchPage(1, EMPTY_FILTERS);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Existing Client Search" maxWidth="2xl">
      <div className="flex flex-col gap-4 p-5">
        {/* Filter row */}
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            handleSearch();
          }}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Input
              label="Control #"
              /* Claim numbers are plain digits from 2000000 (Akash 2026-07-31);
                 migrated legacy claims are 6 digits and legacy credits carry a
                 letter prefix. The old "WC-…" hint returned zero rows for every
                 claim created after the change. */
              placeholder="e.g. 2000015"
              value={filters.controlNo}
              onChange={(e) => setFilters((f) => ({ ...f, controlNo: e.target.value }))}
            />
            <Input
              label="First Name"
              value={filters.firstName}
              onChange={(e) => setFilters((f) => ({ ...f, firstName: e.target.value }))}
            />
            <Input
              label="Last Name"
              value={filters.lastName}
              onChange={(e) => setFilters((f) => ({ ...f, lastName: e.target.value }))}
            />
            <Input
              label="Phone #"
              placeholder="555-1234"
              value={filters.phone}
              onChange={(e) => setFilters((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleReset}>
              Reset
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={loading}>
              Search
            </Button>
          </div>
        </form>

        {/* Results table */}
        <div className="max-h-[50vh] overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left text-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Control #</th>
                <th className="px-3 py-2 font-semibold">Creation Date</th>
                <th className="px-3 py-2 font-semibold">Customer</th>
                <th className="px-3 py-2 font-semibold">Phone</th>
                <th className="px-3 py-2 font-semibold">Postal / ZIP</th>
                <th className="px-3 py-2 font-semibold">Vehicle</th>
                <th className="px-3 py-2 font-semibold">Insurer / Carrier</th>
                <th className="px-3 py-2 font-semibold">Shop</th>
                <th className="px-3 py-2 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {results.length === 0 && !loading && (
                <tr>
                  <td colSpan={9} className="px-3 py-10 text-center text-sm text-muted-foreground">
                    No claims found.
                  </td>
                </tr>
              )}
              {results.map((r) => {
                const customerName = `${r.customerFirstName} ${r.customerLastName}`.trim() || '—';
                const vehicle = [r.vehicleYear, r.vehicleMake, r.vehicleModel]
                  .filter((v) => v !== null && v !== undefined && v !== '')
                  .join(' ');
                return (
                  <tr
                    key={r.id ?? r.controlNo}
                    className="border-t border-border hover:bg-muted/40"
                  >
                    <td className="px-3 py-2 font-mono text-foreground">{r.controlNo}</td>
                    <td className="px-3 py-2 text-foreground">
                      {r.createdAt ? formatDate(r.createdAt) : '—'}
                    </td>
                    <td className="px-3 py-2 text-foreground">{customerName}</td>
                    <td className="px-3 py-2 text-foreground">{r.phone || '—'}</td>
                    <td className="px-3 py-2 text-foreground">{r.postalCode || '—'}</td>
                    <td className="px-3 py-2 text-foreground">{vehicle || '—'}</td>
                    <td className="px-3 py-2 text-foreground">{r.carrier}</td>
                    <td className="px-3 py-2 text-foreground">{r.shopName}</td>
                    <td className="px-3 py-2">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => onSelect(r)}
                      >
                        Copy
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              {total} result{total === 1 ? '' : 's'} — page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => fetchPage(page - 1, filters)}
              >
                Prev
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => fetchPage(page + 1, filters)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
