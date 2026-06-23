import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Tabs, TabsList, TabsTrigger } from '../../../components/ui/Tabs';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Button } from '../../../components/ui/Button';
import {
  claimsApi,
  type AddPartInput,
  type NagsPartRow,
  type OemPartRow,
  type NagsPrefix,
} from '../api/claims.api';

interface Props {
  isOpen:           boolean;
  onClose:          () => void;
  claimIdOrRef:     string;
  /** "2024 Honda Civic" — shown in the Vehicle cell so the CSR can confirm
   *  they're picking parts for the right claim. */
  vehicleLabel?:    string;
  /** Claim customer country ('CA' | 'US' | 'AU') — drives the currency prefix
   *  (CA$ / US$ / AU$). Falls back to a bare "$" when absent. */
  country?:         string;
  /** Called with the saved GLASS Part (NAGS or OEM) so the caller can open
   *  AccessoryWizard. nagsGlassId is the catalog ref (NVarChar(7)) the wizard's
   *  accessory query needs — null for rows missing the id (wizard skipped). */
  onPartAdded:      (parent: {
    id:           string;
    partNumber:   string;
    nagsGlassId:  string | null;
    description:  string | null;
  }) => void;
  /** Called after a REPAIR line is added. Repairs aren't glass, so they skip
   *  AccessoryWizard — the parent just refreshes parts/totals. */
  onRepairAdded?:   () => void;
}

type Action     = 'replace' | 'repair';
type Source     = 'nags' | 'oem';
type RepairType = 'CHIP' | 'CRACK';

// Windshield prefixes — repair shows the 9-zone picker for these; other glass
// (FB/FD/FQ) swaps to a driver/passenger side selector (shatters → replace).
const WINDSHIELD_PREFIXES = ['FW', 'DW', 'FL', 'DL'];

const CHIP_TYPES = [
  'Bullseye break',
  'Star break — small',
  'Star break — large',
  'Combination break',
  'Half-moon break',
  'Bottle cap break',
];

// Crack length bands confirmed via GlassBooking (Akash, 2026-06-17). Only the
// integer `tier` reaches the backend → CR-1/2/3; the label is recorded text.
const CRACK_BANDS = [
  { tier: 1, label: '0–6 in',  code: 'CR-1' },
  { tier: 2, label: '6–12 in', code: 'CR-2' },
  { tier: 3, label: '12+ in',  code: 'CR-3' },
];

// 9 windshield locations, positioned over the SVG (% of the visual box).
// Location is recorded-only metadata — it does NOT drive repair price.
const WINDSHIELD_ZONES = [
  { id: 'PASSENGER_TOP',    label: 'Passenger Top',    left: '30%', top: '28%' },
  { id: 'CENTER_TOP',       label: 'Center Top',       left: '50%', top: '31%' },
  { id: 'DRIVER_TOP',       label: 'Driver Top',       left: '70%', top: '28%' },
  { id: 'PASSENGER_MIDDLE', label: 'Passenger Middle', left: '23%', top: '53%' },
  { id: 'CENTER',           label: 'Center',           left: '50%', top: '53%' },
  { id: 'DRIVER_MIDDLE',    label: 'Driver Middle',    left: '77%', top: '53%' },
  { id: 'PASSENGER_BOTTOM', label: 'Passenger Bottom', left: '21%', top: '77%' },
  { id: 'CENTER_BOTTOM',    label: 'Center Bottom',    left: '50%', top: '78%' },
  { id: 'DRIVER_BOTTOM',    label: 'Driver Bottom',    left: '79%', top: '77%' },
];

function curPrefix(country?: string): string {
  switch ((country ?? '').toUpperCase()) {
    case 'CA': return 'CA$';
    case 'US': return 'US$';
    case 'AU': return 'AU$';
    default:   return '$';
  }
}

function money(n: number | null | undefined, prefix: string): string {
  if (n == null) return '—';
  return `${prefix}${n.toFixed(2)}`;
}

/** Inline color-coded pill for the four pricing buckets. */
function GlassCategoryPill({ category }: { category: NagsPartRow['glassCategory'] }) {
  if (!category || category === 'NONE') return null;
  const label = category
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  const tone =
    category === 'DOMESTIC_WINDSHIELD' ? 'bg-blue-100 text-blue-800 border-blue-200' :
    category === 'FOREIGN_WINDSHIELD'  ? 'bg-amber-100 text-amber-800 border-amber-200' :
    category === 'DOMESTIC_TEMPERED'   ? 'bg-blue-50  text-blue-700 border-blue-100'  :
                                         'bg-amber-50  text-amber-700 border-amber-100';
  return (
    <span className={`ml-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${tone}`}>
      {label}
    </span>
  );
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

const InfoIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
    <circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" />
  </svg>
);

/**
 * NAGS Parts Search — full picker (Sprint 3/4). One shell, two paths:
 *   Replace → NAGS | OEM source tabs → priced glass table → Add.
 *   Repair  → one chip/crack line at a time ("confirm & add one more").
 * Glass adds fire onPartAdded so the parent opens AccessoryWizard; repair adds
 * fire onRepairAdded (no wizard). Price is server-driven for repairs — the FE
 * sends type/length/location only (see Akash's resolved model).
 */
export function AddNagsModal({
  isOpen, onClose, claimIdOrRef, vehicleLabel, country, onPartAdded, onRepairAdded,
}: Props) {
  const cur = curPrefix(country);
  // Synchronous re-entry guard — blocks a rapid second click from firing a
  // duplicate POST before React flushes the disabled/loading state.
  const busyRef = useRef(false);

  const [action,         setAction]         = useState<Action>('replace');
  const [source,         setSource]         = useState<Source>('nags');
  const [prefixes,       setPrefixes]       = useState<NagsPrefix[]>([]);
  const [prefixesLoaded, setPrefixesLoaded] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [searchQ,        setSearchQ]        = useState('');
  const [loading,        setLoading]        = useState(false);
  const [error,          setError]          = useState<string | null>(null);
  const [rows,           setRows]           = useState<NagsPartRow[]>([]);
  const [oemRows,        setOemRows]        = useState<OemPartRow[]>([]);
  const [oemPrices,      setOemPrices]      = useState<Record<string, string>>({});
  const [addingKey,      setAddingKey]      = useState<string | null>(null);
  const [retryNonce,     setRetryNonce]     = useState(0);

  // ── Repair state (session-local) ──────────────────────────────────────────
  const [repairType,   setRepairType]   = useState<RepairType>('CHIP');
  const [chipType,     setChipType]     = useState<string>(CHIP_TYPES[0]);
  const [crackTier,    setCrackTier]    = useState<number | null>(null);
  const [lineOfVision, setLineOfVision] = useState<'' | 'yes' | 'no'>('');
  const [selectedZone, setSelectedZone] = useState<string | null>(null);
  const [glassSide,    setGlassSide]    = useState<string | null>(null);
  const [submitting,   setSubmitting]   = useState(false);
  // Repairs added in THIS session — drives the "Repairs on this claim" list and
  // the chip-sequence hint. NOTE: it counts session adds only, so the WR hint
  // can under-count if chips were added in a prior session; the BACKEND is
  // authoritative for the actual price (it counts every chip on the claim).
  const [addedRepairs, setAddedRepairs] = useState<{ code: string; summary: string }[]>([]);

  const isWindshield = WINDSHIELD_PREFIXES.includes(activeCategory);

  // Reset transient picker state on each open.
  useEffect(() => {
    if (!isOpen) return;
    setAction('replace');
    setSource('nags');
    setSearchQ('');
    setOemPrices({});
    setRepairType('CHIP');
    setChipType(CHIP_TYPES[0]);
    setCrackTier(null);
    setLineOfVision('');
    setSelectedZone(null);
    setGlassSide(null);
    setAddedRepairs([]);
  }, [isOpen]);

  // Fetch the vehicle-specific prefix list ONCE per open → the Claim Type
  // dropdown. Honda gets F_ prefixes, Ford gets D_; never hardcoded.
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
        const windshield = list.find((p) => WINDSHIELD_PREFIXES.includes(p.code));
        setActiveCategory((windshield ?? list[0])?.code ?? '');
        setPrefixesLoaded(true);
      })
      .catch((err: unknown) => {
        if (aborted) return;
        setError(extractApiError(err, 'Failed to load NAGS categories for this vehicle'));
        setPrefixesLoaded(true);
      });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef, retryNonce]);

  // Re-load parts for the active (category × source) while in Replace mode.
  useEffect(() => {
    if (!isOpen || !activeCategory || action !== 'replace') return;
    let aborted = false;
    setLoading(true);
    setError(null);
    if (source === 'oem') setOemRows([]); else setRows([]);
    (async () => {
      try {
        if (source === 'oem') {
          const parts = await claimsApi.getOemParts(claimIdOrRef, activeCategory);
          if (!aborted) setOemRows(parts);
        } else {
          const parts = await claimsApi.getNagsParts(claimIdOrRef, activeCategory);
          if (!aborted) setRows(parts);
        }
      } catch (err: unknown) {
        if (!aborted) setError(extractApiError(err, 'Failed to load parts'));
      } finally {
        if (!aborted) setLoading(false);
      }
    })();
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef, activeCategory, source, action, retryNonce]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      (r.partNumber ?? '').toLowerCase().includes(q) ||
      (r.description ?? '').toLowerCase().includes(q) ||
      (r.oemCross ?? '').toLowerCase().includes(q),
    );
  }, [rows, searchQ]);

  const filteredOem = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return oemRows;
    return oemRows.filter((r) =>
      (r.partNumber ?? '').toLowerCase().includes(q) ||
      (r.description ?? '').toLowerCase().includes(q) ||
      (r.manufacturer ?? '').toLowerCase().includes(q),
    );
  }, [oemRows, searchQ]);

  // ── Chip sequence (session) ────────────────────────────────────────────────
  const sessionChipCount = addedRepairs.filter((r) => r.code.startsWith('WR')).length;
  const nextChipSeq      = Math.min(sessionChipCount + 1, 3);
  const crackBand        = CRACK_BANDS.find((b) => b.tier === crackTier);

  function canAddRepair(): boolean {
    if (repairType === 'CRACK' && crackTier == null) return false;
    if (isWindshield && !selectedZone) return false;
    if (!isWindshield && !glassSide) return false;
    return true;
  }

  async function handleAddGlass(row: NagsPartRow) {
    if (!row.partNumber || busyRef.current) return;
    busyRef.current = true;
    setAddingKey(`nags-${row.nagsGlassId}`);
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
      const parent = updated.parts.find((p) => p.partNumber === row.partNumber);
      toast.success(`${row.partNumber} added`);
      onClose();
      if (parent) {
        onPartAdded({
          id:          parent.id,
          partNumber:  row.partNumber,
          nagsGlassId: row.nagsGlassId,
          description: row.description ?? null,
        });
      }
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Failed to add part'));
    } finally {
      busyRef.current = false;
      setAddingKey(null);
    }
  }

  async function handleAddOem(row: OemPartRow) {
    const key = row.oemGlassId ?? '';
    // Server-priced OEM rows (NAGS has a PRC) pre-fill the shop input from
    // row.shopPrice; use that unless the CSR typed an override. Unpriced rows
    // (NAGS carries no OEM dealer price) require manual entry.
    const typed = oemPrices[key];
    const shopPrice =
      typed != null && typed.trim() !== '' ? parseFloat(typed) : (row.shopPrice ?? NaN);
    if (!row.oemGlassId || !Number.isFinite(shopPrice) || shopPrice <= 0) {
      toast.error('Enter a shop price for this OEM glass');
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    setAddingKey(`oem-${row.oemGlassId}`);
    try {
      const updated = await claimsApi.addPart(claimIdOrRef, {
        partNumber:    row.partNumber ?? undefined,
        description:   row.description ?? undefined,
        lineType:      'GLASS',
        // Flags this as OEM so the backend prices it from the rule's OEM bucket
        // (NAGS list / list±5% per carrier) instead of the aftermarket discounts.
        isOem:         true,
        glassCategory: row.glassCategory,
        prefixCd:      row.prefixCd ?? undefined,
        // Preserve the NAGS OEM list price when present ($0 only for unpriced
        // rows the CSR keyed by hand); carrier == shop in v1 and tracks any
        // CSR override of the shop price.
        listPrice:     row.listPrice ?? 0,
        shopPrice,
        carrierPrice:  shopPrice,
        labourHours:   row.labourHours ?? undefined,
      });
      const parent = updated.parts.find((p) => p.partNumber === row.partNumber);
      toast.success(`${row.partNumber ?? 'OEM glass'} added`);
      onClose();
      if (parent) {
        onPartAdded({
          id:          parent.id,
          partNumber:  row.partNumber ?? '',
          nagsGlassId: row.nagsGlassId,
          description: row.description ?? null,
        });
      }
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Failed to add OEM part'));
    } finally {
      busyRef.current = false;
      setAddingKey(null);
    }
  }

  async function handleAddRepair(addAnother: boolean) {
    if (busyRef.current) return;
    if (!canAddRepair()) {
      toast.error(
        repairType === 'CRACK' && crackTier == null
          ? 'Pick the crack length and the damage location'
          : 'Mark the damage location',
      );
      return;
    }
    busyRef.current = true;
    setSubmitting(true);
    try {
      const lov = lineOfVision === 'yes' ? true : lineOfVision === 'no' ? false : undefined;
      const location = isWindshield ? selectedZone! : glassSide!;
      const dto: AddPartInput =
        repairType === 'CHIP'
          ? {
              lineType:       'REPAIR',
              repairType:     'CHIP',
              repairSizeCode: chipType,
              lineOfVision:   lov,
              damageZones:    [location],
            }
          : {
              lineType:       'REPAIR',
              repairType:     'CRACK',
              repairTier:     crackTier!,
              repairSizeCode: crackBand?.label,
              lineOfVision:   lov,
              damageZones:    [location],
            };
      await claimsApi.addPart(claimIdOrRef, dto);

      // Mirror the backend's code for the session list (backend is authoritative).
      const code = repairType === 'CHIP' ? `WR-${nextChipSeq}` : `CR-${crackTier}`;
      const locLabel = isWindshield
        ? (WINDSHIELD_ZONES.find((z) => z.id === selectedZone)?.label ?? location)
        : location;
      const detail = repairType === 'CHIP' ? chipType : (crackBand?.label ?? '');
      setAddedRepairs((prev) => [
        ...prev,
        { code, summary: `${repairType === 'CHIP' ? 'Chip' : 'Crack'} · ${detail} · ${locLabel}` },
      ]);
      onRepairAdded?.();
      toast.success(`Repair added (${code})`);

      if (addAnother) {
        // Keep type/length, clear the location for the next chip/crack.
        setSelectedZone(null);
        setGlassSide(null);
      } else {
        onClose();
      }
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Failed to add repair'));
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }

  const ctrlLbl = 'mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="3xl" title="NAGS Parts Search">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* ── Controls: Claim Type × Action × Vehicle ── */}
        <div className="grid grid-cols-1 gap-4 border-b border-border px-5 py-4 sm:grid-cols-3">
          <div>
            <div className={ctrlLbl}>Claim type</div>
            <Select
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
              disabled={!prefixesLoaded || prefixes.length === 0}
            >
              {prefixes.length === 0 && <option value="">—</option>}
              {prefixes.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} — {p.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <div className={ctrlLbl}>Action</div>
            <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5">
              {(['replace', 'repair'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAction(a)}
                  className={`rounded-md px-4 py-1.5 text-sm font-semibold capitalize transition ${
                    action === a
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className={ctrlLbl}>Vehicle</div>
            <div className="text-sm font-semibold text-foreground">{vehicleLabel ?? '—'}</div>
          </div>
        </div>

        {/* ── Request banner ── */}
        <div className="bg-primary px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-primary-foreground">
          {action === 'repair' ? 'Repair request' : 'Replace request'}
        </div>

        {/* ── Body ── */}
        <div className="min-h-0 flex-1 overflow-auto">
          {action === 'replace' ? (
            <div className="flex flex-col gap-4 p-5">
              <Tabs value={source} onValueChange={(v) => setSource(v as Source)}>
                <TabsList>
                  <TabsTrigger value="nags">NAGS</TabsTrigger>
                  <TabsTrigger value="oem">OEM</TabsTrigger>
                </TabsList>
              </Tabs>

              <Input
                data-autofocus
                placeholder={
                  source === 'oem'
                    ? 'Search by part number, manufacturer, or description'
                    : 'Search by part number, description, or OEM cross'
                }
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
              />

              {source === 'oem' && (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                  <InfoIcon />
                  OEM glass has no catalog price — enter the shop price you were quoted.
                </div>
              )}

              <div className="min-h-0 overflow-auto rounded-lg border border-border">
                {source === 'nags' ? (
                  <table className="w-full min-w-192 text-sm">
                    <thead>
                      <tr className="border-b border-border bg-secondary/50 text-left text-foreground">
                        <th className="px-3 py-2 font-semibold">Part #</th>
                        <th className="px-3 py-2 font-semibold">Glass type</th>
                        <th className="px-3 py-2 font-semibold">Color</th>
                        <th className="px-3 py-2 font-semibold">OEM Cross</th>
                        <th className="px-3 py-2 font-semibold">List</th>
                        <th className="px-3 py-2 font-semibold">Shop</th>
                        <th className="px-3 py-2 font-semibold">Insurer</th>
                        <th className="px-3 py-2 font-semibold">Labour</th>
                        <th className="px-3 py-2 font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading && (
                        <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Loading NAGS parts…</td></tr>
                      )}
                      {!loading && error && (
                        <tr><td colSpan={9} className="px-3 py-8 text-center">
                          <p className="text-destructive">{error}</p>
                          <button type="button" onClick={() => setRetryNonce((n) => n + 1)} className="mt-2 text-sm font-medium text-blue-600 hover:underline">Retry</button>
                        </td></tr>
                      )}
                      {!loading && !error && filtered.length === 0 && (
                        <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                          {rows.length > 0 ? 'No parts match your search.' : 'No parts listed for this category on this vehicle.'}
                        </td></tr>
                      )}
                      {!loading && !error && filtered.map((r) => (
                        <tr key={`${r.nagsGlassId}-${r.partNumber}`} className="border-b border-border/60 last:border-b-0">
                          <td className="px-3 py-3 font-mono text-xs">{r.partNumber}</td>
                          <td className="px-3 py-3">
                            <span className="align-middle">{r.description}</span>
                            <GlassCategoryPill category={r.glassCategory} />
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">{r.glassColor ?? '—'}</td>
                          <td className="px-3 py-3 font-mono text-xs text-muted-foreground">{r.oemCross ?? '—'}</td>
                          <td className="px-3 py-3 text-muted-foreground">{money(r.listPrice, cur)}</td>
                          <td className="px-3 py-3 font-semibold">{money(r.shopPrice, cur)}</td>
                          <td className="px-3 py-3 text-muted-foreground">{money(r.carrierPrice, cur)}</td>
                          <td className="px-3 py-3">{r.labourHours ?? '—'}</td>
                          <td className="px-3 py-3">
                            <Button size="sm" isLoading={addingKey === `nags-${r.nagsGlassId}`} disabled={addingKey !== null} onClick={() => handleAddGlass(r)}>Add</Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full min-w-192 text-sm">
                    <thead>
                      <tr className="border-b border-border bg-secondary/50 text-left text-foreground">
                        <th className="px-3 py-2 font-semibold">Part #</th>
                        <th className="px-3 py-2 font-semibold">Manufacturer</th>
                        <th className="px-3 py-2 font-semibold">Glass type</th>
                        <th className="px-3 py-2 font-semibold">Color</th>
                        <th className="px-3 py-2 font-semibold">List price</th>
                        <th className="px-3 py-2 font-semibold">Shop price</th>
                        <th className="px-3 py-2 font-semibold">Insurer price</th>
                        <th className="px-3 py-2 font-semibold">Labour</th>
                        <th className="px-3 py-2 font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading && (
                        <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Loading OEM parts…</td></tr>
                      )}
                      {!loading && error && (
                        <tr><td colSpan={9} className="px-3 py-8 text-center">
                          <p className="text-destructive">{error}</p>
                          <button type="button" onClick={() => setRetryNonce((n) => n + 1)} className="mt-2 text-sm font-medium text-blue-600 hover:underline">Retry</button>
                        </td></tr>
                      )}
                      {!loading && !error && filteredOem.length === 0 && (
                        <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                          {oemRows.length > 0 ? 'No OEM parts match your search.' : 'No OEM glass listed for this category on this vehicle.'}
                        </td></tr>
                      )}
                      {!loading && !error && filteredOem.map((r) => {
                        const key = r.oemGlassId ?? '';
                        return (
                          <tr key={`${r.oemGlassId}-${r.partNumber}`} className="border-b border-border/60 last:border-b-0">
                            <td className="px-3 py-3 font-mono text-xs">{r.partNumber}</td>
                            <td className="px-3 py-3 text-muted-foreground">{r.manufacturer ?? '—'}</td>
                            <td className="px-3 py-3">
                              <span className="align-middle">{r.description}</span>
                              <GlassCategoryPill category={r.glassCategory} />
                            </td>
                            <td className="px-3 py-3 text-muted-foreground">{r.glassColor ?? '—'}</td>
                            <td className="px-3 py-3 text-muted-foreground">{money(r.listPrice, cur)}</td>
                            <td className="px-3 py-3">
                              <div className="flex items-center justify-start gap-1">
                                <span className="text-xs text-muted-foreground">{cur}</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="Enter"
                                  value={oemPrices[key] ?? (r.shopPrice != null ? String(r.shopPrice) : '')}
                                  onChange={(e) => setOemPrices((p) => ({ ...p, [key]: e.target.value }))}
                                  className="w-24 rounded-md border border-border bg-background px-2 py-1 text-right font-mono text-xs outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
                                />
                              </div>
                            </td>
                            <td className="px-3 py-3 text-muted-foreground">{money(r.carrierPrice, cur)}</td>
                            <td className="px-3 py-3">{r.labourHours ?? '—'}</td>
                            <td className="px-3 py-3">
                              <Button size="sm" isLoading={addingKey === `oem-${r.oemGlassId}`} disabled={addingKey !== null} onClick={() => handleAddOem(r)}>Add</Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : (
            // ── REPAIR ──
            <div className="grid grid-cols-1 gap-7 p-5 lg:grid-cols-2">
              {/* left: form */}
              <div className="flex flex-col gap-5">
                <div>
                  <div className={ctrlLbl}>Type of repair</div>
                  <div className="flex gap-2.5">
                    {([['CHIP', 'Chip', 'Single impact point'], ['CRACK', 'Crack', 'Linear / spreading']] as const).map(
                      ([val, title, sub]) => {
                        const on = repairType === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setRepairType(val)}
                            className={`flex flex-1 items-center gap-2.5 rounded-lg border px-3.5 py-3 text-left transition ${
                              on ? 'border-primary bg-secondary' : 'border-border bg-background hover:border-primary/40'
                            }`}
                          >
                            <span className={`relative size-4 rounded-full border ${on ? 'border-primary' : 'border-muted-foreground/40'}`}>
                              {on && <span className="absolute inset-1 rounded-full bg-primary" />}
                            </span>
                            <span>
                              <span className="block text-sm font-semibold">{title}</span>
                              <span className="block text-[11px] text-muted-foreground">{sub}</span>
                            </span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                {repairType === 'CHIP' ? (
                  <div>
                    <div className={ctrlLbl}>
                      Chip type <span className="ml-1 text-[10px] normal-case text-muted-foreground/70">recorded</span>
                    </div>
                    <Select value={chipType} onChange={(e) => setChipType(e.target.value)}>
                      {CHIP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                    <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-muted-foreground"><InfoIcon /> Chip type is recorded for the file — it doesn't change the price.</p>
                  </div>
                ) : (
                  <div>
                    <div className={ctrlLbl}>
                      Crack length <span className="ml-1 text-[10px] font-semibold normal-case text-primary">sets price</span>
                    </div>
                    <Select value={crackTier ?? ''} onChange={(e) => setCrackTier(e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Select length…</option>
                      {CRACK_BANDS.map((b) => <option key={b.tier} value={b.tier}>{b.label} → {b.code}</option>)}
                    </Select>
                    <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-muted-foreground"><InfoIcon /> 3 tiers map to CR-1/2/3 (0–6 / 6–12 / 12+ in). Dollar rates pending from Akash.</p>
                  </div>
                )}

                <div>
                  <div className={ctrlLbl}>
                    Line of vision? <span className="ml-1 text-[10px] normal-case text-muted-foreground/70">recorded</span>
                  </div>
                  <Select value={lineOfVision} onChange={(e) => setLineOfVision(e.target.value as '' | 'yes' | 'no')}>
                    <option value="">Choose…</option>
                    <option value="no">No — outside driver's sightline</option>
                    <option value="yes">Yes — in driver's primary sightline</option>
                  </Select>
                  <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-muted-foreground"><InfoIcon /> Recorded for the file — it doesn't gate or price the repair (eligibility is the CSR's call).</p>
                </div>

                <div>
                  <div className={ctrlLbl}>Repairs on this claim</div>
                  {addedRepairs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">None yet — add the first chip or crack.</p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {addedRepairs.map((r, i) => (
                        <div key={i} className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs">
                          <span className="font-mono font-semibold text-primary">{r.code}</span>
                          <span className="text-foreground">{r.summary}</span>
                          <span className="ml-auto text-muted-foreground">repair #{i + 1}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {repairType === 'CHIP' ? (
                    <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                      <InfoIcon /> This chip is priced by sequence — it'll be <b className="text-foreground">repair #{sessionChipCount + 1} → WR-{nextChipSeq}</b>.
                    </p>
                  ) : (
                    <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                      <InfoIcon /> Crack price comes from the <b className="text-foreground">length</b> above (CR-1/2/3), not the sequence.
                    </p>
                  )}
                  {repairType === 'CHIP' && sessionChipCount >= 3 && (
                    <div className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 shrink-0"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4M12 17h.01" /></svg>
                      <span>Already 3 chip repairs — consider a <b>replacement</b>. A 4th still prices as WR-3 (not blocked).</span>
                    </div>
                  )}
                </div>
              </div>

              {/* right: location */}
              <div>
                {isWindshield ? (
                  <>
                    <div className="text-xs font-semibold text-foreground">Select the damage area</div>
                    <p className="mb-3 text-[11px] text-muted-foreground">Hover a point for its label · tap to mark where this chip / crack is.</p>
                    <div className="relative mx-auto mt-1 w-full max-w-sm aspect-[4/3]">
                      <svg viewBox="0 0 400 300" preserveAspectRatio="none" className="absolute inset-0 size-full">
                        <path d="M44 268 Q34 72 96 48 L304 48 Q366 72 356 268 Q200 288 44 268 Z" fill="#D7ECF6" stroke="#0A233F" strokeWidth="9" strokeLinejoin="round" />
                        <path d="M179 50 h42 v7 a21 10 0 0 1 -42 0 Z" fill="#0A233F" />
                      </svg>
                      {WINDSHIELD_ZONES.map((z) => {
                        const on = selectedZone === z.id;
                        const tipBg = on ? 'bg-[#0F9D58]' : 'bg-primary';
                        return (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => setSelectedZone(z.id)}
                            style={{ left: z.left, top: z.top }}
                            className="group absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center hover:z-20 focus-visible:z-20"
                          >
                            <span
                              className={`flex size-7 items-center justify-center rounded-full border-2 transition group-hover:scale-110 ${
                                on
                                  ? 'border-[#0F9D58] bg-[#0F9D58]'
                                  : 'border-[#8FA8BE] bg-white/90 group-hover:border-primary group-hover:bg-primary/10'
                              }`}
                            >
                              {on ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                              ) : (
                                // Center pip so an unselected dot reads as a tappable target
                                // (fixes GB's "inert hollow circle" flaw); fills navy on hover.
                                <span className="size-1.5 rounded-full bg-[#8FA8BE] transition group-hover:bg-primary" />
                              )}
                            </span>
                            {/* GlassBooking-style tooltip: navy pill + white text + caret,
                                green when this point is the selected one. */}
                            <span
                              className={`pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100 ${tipBg}`}
                            >
                              {z.label}
                              <span className={`absolute left-1/2 top-full -ml-1 -mt-1 size-2 rotate-45 ${tipBg}`} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex justify-center gap-4 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: '#0F9D58' }} />Selected</span>
                      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-[#8FA8BE] bg-white" />Available</span>
                    </div>
                    <p className="mt-2 text-center text-[11px] text-muted-foreground">Point of view is from facing the front of the car.</p>
                  </>
                ) : (
                  <div className="rounded-lg border border-border bg-secondary/40 p-4">
                    <p className="mb-3 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <InfoIcon />
                      <span>This glass is a single pane — the 9-zone windshield map doesn't apply. Most damage here is replaced, not repaired. If repairing, mark the side.</span>
                    </p>
                    <div className="flex gap-2">
                      {['Driver side', 'Passenger side'].map((side) => (
                        <button
                          key={side}
                          type="button"
                          onClick={() => setGlassSide(side)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            glassSide === side ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-secondary'
                          }`}
                        >
                          {side}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="flex items-center gap-3 border-t border-border bg-secondary/30 px-5 py-3">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <InfoIcon />
            {action === 'repair'
              ? 'Each chip / crack is its own line — chip priced by sequence, crack by length. "Add one more" to log multiple.'
              : 'Adding a glass opens the accessory & calibration step for that part.'}
          </p>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            {action === 'repair' && (
              <>
                <Button variant="outline" size="sm" disabled={submitting || !canAddRepair()} onClick={() => handleAddRepair(true)}>Confirm &amp; add one more</Button>
                <Button size="sm" isLoading={submitting} disabled={submitting || !canAddRepair()} onClick={() => handleAddRepair(false)}>Add repair</Button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
