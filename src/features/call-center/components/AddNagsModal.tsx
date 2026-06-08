import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Tabs, TabsList, TabsTrigger } from '../../../components/ui/Tabs';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import {
  claimsApi,
  type NagsPartRow,
  type NagsPrefix,
} from '../api/claims.api';

interface Props {
  isOpen:           boolean;
  onClose:          () => void;
  claimIdOrRef:     string;
  /** Called with the saved Part (parent glass row) so caller can open AccessoryWizard.
   *  nagsGlassId is the catalog ref (NVarChar(7) string) used by the wizard's
   *  accessory query — null for catalog rows missing the id (rare; wizard
   *  should be skipped). */
  onPartAdded:      (parent: { id: string; partNumber: string; nagsGlassId: string | null }) => void;
}

function formatMoney(n: number | null): string {
  if (n == null) return '—';
  return `$${n.toFixed(2)}`;
}

/** apiClient throws `{statusCode, error, message}` plain objects, not Error
 *  instances. Walk the common shapes and fall back to a generic message. */
function extractApiError(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null) {
    const e = err as { message?: unknown; error?: unknown; statusCode?: unknown };
    if (typeof e.message === 'string' && e.message.length > 0) return e.message;
    if (typeof e.error   === 'string' && e.error.length   > 0) return e.error;
    if (typeof e.statusCode === 'number') return `Server error ${e.statusCode}`;
  }
  return fallback;
}

/**
 * Sprint 3 — Add a NAGS glass part. SINGLE Sale Price column (no
 * PGW/Pilkington — supplier ingest deferred to Sprint 4). After Add, calls
 * onPartAdded so the parent can immediately open AccessoryWizard.
 */
export function AddNagsModal({ isOpen, onClose, claimIdOrRef, onPartAdded }: Props) {
  const [prefixes,       setPrefixes]       = useState<NagsPrefix[]>([]);
  const [prefixesLoaded, setPrefixesLoaded] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [searchQ,        setSearchQ]        = useState('');
  const [loading,        setLoading]        = useState(false);
  const [error,          setError]          = useState<string | null>(null);
  const [rows,           setRows]           = useState<NagsPartRow[]>([]);
  const [addingId,       setAddingId]       = useState<string | null>(null);

  // Fetch the vehicle-specific prefix list ONCE per open. Builds the
  // dynamic tab row — Honda gets F_ prefixes (FW/FB/FD/FQ/FR), Ford gets
  // D_ prefixes (DW/DB/DD/DQ/DR), special vehicles may have a mix.
  // Hardcoding the tabs broke Domestic claims entirely.
  useEffect(() => {
    if (!isOpen) return;
    let aborted = false;
    setPrefixesLoaded(false);
    setPrefixes([]);
    setActiveCategory('');
    setError(null);
    claimsApi
      .getNagsPrefixes(claimIdOrRef)
      .then((list) => {
        if (aborted) return;
        setPrefixes(list);
        // Prefer a windshield prefix if present (FW, DW, FL, DL), else first.
        const windshield = list.find((p) => ['FW', 'DW', 'FL', 'DL'].includes(p.code));
        setActiveCategory((windshield ?? list[0])?.code ?? '');
        setPrefixesLoaded(true);
      })
      .catch((err: unknown) => {
        if (aborted) return;
        setError(extractApiError(err, 'Failed to load NAGS categories for this vehicle'));
        setPrefixesLoaded(true);
      });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef]);

  // Re-load parts whenever the active category changes (and we have one).
  useEffect(() => {
    if (!isOpen || !activeCategory) return;
    let aborted = false;
    setLoading(true);
    setError(null);
    setRows([]);
    claimsApi
      .getNagsParts(claimIdOrRef, activeCategory)
      .then((parts) => {
        if (aborted) return;
        setRows(parts);
      })
      .catch((err: unknown) => {
        if (aborted) return;
        setError(extractApiError(err, 'Failed to load NAGS parts'));
      })
      .finally(() => {
        if (aborted) return;
        setLoading(false);
      });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef, activeCategory]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      (r.partNumber ?? '').toLowerCase().includes(q) ||
      (r.description ?? '').toLowerCase().includes(q),
    );
  }, [rows, searchQ]);

  async function handleAdd(row: NagsPartRow) {
    if (!row.partNumber) return;
    setAddingId(row.nagsGlassId);
    try {
      const updated = await claimsApi.addPart(claimIdOrRef, {
        partNumber:    row.partNumber,
        description:   row.description ?? undefined,
        lineType:      'GLASS',
        glassCategory: row.glassCategory,
        prefixCd:      row.prefixCd ?? undefined,
        listPrice:     row.listPrice    ?? 0,
        shopPrice:     row.shopPrice    ?? 0,
        carrierPrice:  row.carrierPrice ?? 0,
        labourHours:   row.labourHours  ?? undefined,
      });
      // Find the just-added glass part by partNumber (server returns full claim).
      // nagsGlassId is threaded from the modal's closure — Part has no
      // nagsGlassId column, the wizard needs it as a transient FE-only ref
      // into the NAGS accessory endpoint.
      const parent = updated.parts.find((p) => p.partNumber === row.partNumber);
      toast.success(`${row.partNumber} added`);
      onClose();
      if (parent) {
        onPartAdded({
          id:           parent.id,
          partNumber:   row.partNumber,
          nagsGlassId:  row.nagsGlassId,
        });
      }
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Failed to add part'));
    } finally {
      setAddingId(null);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add from NAGS" maxWidth="3xl">
      {/* The Modal caps at max-h-[90vh]; everything below the header has to
          live inside that budget. flex-1 + min-h-0 lets the table area shrink
          to whatever space remains after Tabs + Input, then overflow-y-auto
          gives it its own scrollbar. */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
        {prefixesLoaded && prefixes.length > 0 && (
          <Tabs value={activeCategory} onValueChange={(v) => setActiveCategory(v)}>
            <TabsList>
              {prefixes.map((p) => (
                <TabsTrigger key={p.code} value={p.code}>
                  {p.code} — {p.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        {prefixesLoaded && prefixes.length === 0 && !error && (
          <p className="text-sm text-muted-foreground">
            No NAGS glass categories found for this vehicle.
          </p>
        )}

        <Input
          data-autofocus
          placeholder="Search by part number or description"
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
        />

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-160 text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/50 text-left text-foreground">
                <th className="px-3 py-2 font-semibold">Part #</th>
                <th className="px-3 py-2 font-semibold">Description</th>
                <th className="px-3 py-2 font-semibold text-right">List $</th>
                <th className="px-3 py-2 font-semibold text-right">Sale $</th>
                <th className="px-3 py-2 font-semibold text-right">Labor h</th>
                <th className="px-3 py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">Loading NAGS parts…</td></tr>
              )}
              {!loading && error && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-destructive">{error}</td></tr>
              )}
              {!loading && !error && filtered.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No parts found for this vehicle / category.
                </td></tr>
              )}
              {!loading && !error && filtered.map((r) => (
                <tr key={`${r.nagsGlassId}-${r.partNumber}`} className="border-b border-border/60 last:border-b-0">
                  <td className="px-3 py-3 font-mono text-xs">{r.partNumber}</td>
                  <td className="px-3 py-3">{r.description}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{formatMoney(r.listPrice)}</td>
                  <td className="px-3 py-3 text-right font-semibold">{formatMoney(r.shopPrice)}</td>
                  <td className="px-3 py-3 text-right">{r.labourHours ?? '—'}</td>
                  <td className="px-3 py-3 text-right">
                    <Button
                      size="sm"
                      isLoading={addingId === r.nagsGlassId}
                      disabled={addingId !== null}
                      onClick={() => handleAdd(r)}
                    >
                      Add
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
