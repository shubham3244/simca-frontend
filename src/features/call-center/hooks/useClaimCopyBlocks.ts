import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { claimsApi, type BlockCopyKey } from '../api/claims.api';
import type { ClaimDetail } from '../types/claim-detail.types';
import type { ClaimSummary } from '../types/claim.types';

// ─────────────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Subset of NewClaimFormValues that the copy patches into the target form.
 * Kept loose (Partial-like) since each block only touches its own keys.
 * Mirrors the literal field names on NewClaimFormValues — we don't import
 * that type to avoid a circular dep between the hook and the page.
 */
export interface CopyPatch {
  // Insurer / Carrier
  carrier?:           string;
  policyNumber?:      string;
  claimNumber?:       string;
  deductible?:        string;
  replacementCost?:   'YES' | 'NO' | '';
  // Customer
  customerFirstName?:     string;
  customerLastName?:      string;
  customerAddress?:       string;
  customerCity?:          string;
  customerProvinceState?: string;
  customerPostalCode?:    string;
  customerEmail?:         string;
  customerPhone?:         string;
  // Vehicle
  vehicleYear?:         string;
  vehicleMake?:         string;
  vehicleModel?:        string;
  vehicleBodyStyle?:    string;
  vehicleVin?:          string;
  vehicleLicensePlate?: string;
  vehicleOdometerKm?:   string;
}

/** Block keys the UI exposes (subset of the BE enum; `notes` reserved). */
export type ActiveBlockKey = Extract<BlockCopyKey, 'insurer' | 'shop' | 'customer' | 'vehicle'>;

/** Per-block selected state. Shop is always false today (block is disabled). */
export type BlockSelection = Record<ActiveBlockKey, boolean>;

const INITIAL_SELECTION: BlockSelection = {
  insurer:  false,
  shop:     false,
  customer: false,
  vehicle:  false,
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers (pure)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * NewClaimFormValues stores numbers as strings ('500', '2024', '45000').
 * Zero is treated as "unknown" by the form (the BE adapter zeroes out
 * null odometer/year/deductible at claims.api.ts), so we represent it as
 * '' too — the form's number-min validators won't fire on empty.
 */
function numberToFormString(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  if (!Number.isFinite(n)) return '';
  if (n === 0) return '';
  return String(n);
}

/** Booleans become the form's tri-state. We never produce '' from a real bool. */
function boolToYesNo(b: boolean | null | undefined): 'YES' | 'NO' | '' {
  if (b === true)  return 'YES';
  if (b === false) return 'NO';
  return '';
}

/** Hard-coded carrier allowlist mirrored from NewClaimPage.tsx CARRIERS const. */
const CARRIERS_ALLOWLIST = ['State Farm', 'Geico', 'Allstate', 'Progressive', 'Liberty Mutual', 'BCAA Insurance'];

/**
 * Pure function: given a source ClaimDetail and the set of selected blocks,
 * produce a partial form patch. Never copies `customer.id` (the target's
 * customer is separate; copying would corrupt the PATCH-vs-POST branch).
 * Drops `carrier` when it's not in the FE allowlist (the Select widget
 * wouldn't show it anyway).
 */
export function buildCopyPatch(
  source:   ClaimDetail,
  selected: BlockSelection,
): CopyPatch {
  const patch: CopyPatch = {};

  if (selected.insurer) {
    if (source.carrier) {
      if (CARRIERS_ALLOWLIST.includes(source.carrier)) {
        patch.carrier = source.carrier;
      } else {
        toast.warning(
          `Carrier "${source.carrier}" is not in this build's allowlist — skipped from copy.`,
        );
      }
    }
    if (source.policyNumber) patch.policyNumber = source.policyNumber;
    if (source.claimNumber)  patch.claimNumber  = source.claimNumber;
    patch.deductible      = numberToFormString(source.deductible);
    patch.replacementCost = boolToYesNo(source.replacementCost);
  }

  if (selected.customer) {
    patch.customerFirstName     = source.customer.firstName ?? '';
    patch.customerLastName      = source.customer.lastName  ?? '';
    patch.customerAddress       = source.customer.address       ?? '';
    patch.customerCity          = source.customer.city          ?? '';
    patch.customerProvinceState = source.customer.provinceState ?? '';
    patch.customerPostalCode    = source.customer.postalCode    ?? '';
    patch.customerEmail         = source.customer.email ?? '';
    patch.customerPhone         = source.customer.phone ?? '';
    // Intentionally NOT copying source.customer.id — it would point the
    // target form at the source customer's row and the next Save changes
    // would PATCH that wrong customer.
  }

  if (selected.vehicle) {
    patch.vehicleYear         = numberToFormString(source.vehicle.year);
    patch.vehicleMake         = source.vehicle.make         ?? '';
    patch.vehicleModel        = source.vehicle.model        ?? '';
    patch.vehicleBodyStyle    = source.vehicle.bodyStyle    ?? '';
    patch.vehicleVin          = source.vehicle.vin          ?? '';
    patch.vehicleLicensePlate = source.vehicle.licensePlate ?? '';
    patch.vehicleOdometerKm   = numberToFormString(source.vehicle.odometerKm);
  }

  // Shop block — disabled in UI today; nothing to copy.

  return patch;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────────────────────

export interface UseClaimCopyBlocksOptions {
  /** controlNo of the currently-saved claim — used as the audit target. */
  targetControlNo: string | undefined;
  /** Called with the built patch when Confirm fires. Caller does form.reset. */
  onApply: (patch: CopyPatch) => void;
}

export interface UseClaimCopyBlocks {
  isOpen:      boolean;
  source:      ClaimSummary | null;
  detail:      ClaimDetail | null;
  isLoading:   boolean;
  error:       string | null;
  selected:    BlockSelection;
  canConfirm:  boolean;
  openWith:    (s: ClaimSummary) => void;
  close:       () => void;
  toggle:      (block: ActiveBlockKey) => void;
  retry:       () => void;
  confirm:     () => Promise<void>;
}

export function useClaimCopyBlocks({
  targetControlNo,
  onApply,
}: UseClaimCopyBlocksOptions): UseClaimCopyBlocks {
  const [isOpen,    setIsOpen]    = useState(false);
  const [source,    setSource]    = useState<ClaimSummary | null>(null);
  const [detail,    setDetail]    = useState<ClaimDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const [selected,  setSelected]  = useState<BlockSelection>(INITIAL_SELECTION);

  const loadDetail = useCallback(async (claim: ClaimSummary) => {
    setIsLoading(true);
    setError(null);
    setDetail(null);
    try {
      const ref = claim.id ?? claim.controlNo;
      const d = await claimsApi.findOne(ref);
      setDetail(d);
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to load source claim';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const openWith = useCallback((s: ClaimSummary) => {
    setSelected(INITIAL_SELECTION);
    setSource(s);
    setIsOpen(true);
    void loadDetail(s);
  }, [loadDetail]);

  const close = useCallback(() => {
    setIsOpen(false);
    setSource(null);
    setDetail(null);
    setError(null);
    setSelected(INITIAL_SELECTION);
    setIsLoading(false);
  }, []);

  const toggle = useCallback((block: ActiveBlockKey) => {
    setSelected((prev) => ({ ...prev, [block]: !prev[block] }));
  }, []);

  const retry = useCallback(() => {
    if (source) void loadDetail(source);
  }, [source, loadDetail]);

  // canConfirm: at least one ACTIVE block selected (Shop is intentionally
  // excluded — it's disabled in UI), detail loaded, no in-flight load, and
  // source isn't the same as the target (the BE rejects this too but we
  // disable Confirm so the user never sees the 400).
  const activeSelectedCount =
    (selected.insurer ? 1 : 0) +
    (selected.customer ? 1 : 0) +
    (selected.vehicle ? 1 : 0);
  const sourceEqualsTarget =
    !!targetControlNo && !!source && source.controlNo === targetControlNo;
  const canConfirm =
    !isLoading && !error && detail !== null && activeSelectedCount > 0 && !sourceEqualsTarget;

  const confirm = useCallback(async () => {
    // We allow Confirm on a NOT-yet-saved claim too — copying customer info
    // before saving is the natural flow. In that case `targetControlNo` is
    // undefined, we apply the patch, and skip the audit POST. The copied
    // values will still appear in the eventual `claim.created` audit's
    // initial-values snapshot (see ClaimsService.create), so the trail
    // isn't fully lost — we just don't get the explicit "copied from WC-X"
    // breadcrumb until the target claim has been saved.
    if (!detail || !source) return;

    const patch = buildCopyPatch(detail, selected);
    onApply(patch);

    const blocks: BlockCopyKey[] = [];
    if (selected.insurer)  blocks.push('insurer');
    if (selected.customer) blocks.push('customer');
    if (selected.vehicle)  blocks.push('vehicle');

    if (targetControlNo) {
      // Saved target → record audit. Failure here does NOT roll back the
      // form merge (that would be worse UX — user already saw the fields fill).
      try {
        await claimsApi.recordBlockCopyAudit(targetControlNo, {
          sourceClaimIdOrRef: source.id ?? source.controlNo,
          blocks,
        });
        toast.success(`Copied: ${blocks.join(', ')}`);
      } catch (err) {
        const message = (err as { message?: string })?.message ?? 'Audit log write failed';
        toast.error(`Copy applied but audit log failed: ${message}`);
      }
    } else {
      // Pre-save target → no audit endpoint to call. Just confirm to user.
      toast.success(`Copied: ${blocks.join(', ')}`);
    }

    close();
  }, [detail, source, targetControlNo, selected, onApply, close]);

  return {
    isOpen,
    source,
    detail,
    isLoading,
    error,
    selected,
    canConfirm,
    openWith,
    close,
    toggle,
    retry,
    confirm,
  };
}
