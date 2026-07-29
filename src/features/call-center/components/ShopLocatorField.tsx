import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '../../../utils/cn';
import { Button } from '../../../components/ui/Button';

/**
 * Shop Locator — CSR claim page.
 *
 * Pixel port of the design handoff ("Shop Locator - CSR Claim Page.html" +
 * ShopLocatorField.jsx): `ShopLocatorField` is the claim-form Shop field
 * (states 1 gated / 2 ready / 4 assigned); `ShopPickerModal` is the ranked
 * nearest-first picker (states 3 list / 3b rural-empty / 3c search-failed /
 * 3d out-of-network included). Exact colors/spacing/radii come from the
 * mock's scoped CSS as Tailwind arbitrary values.
 *
 * v1 adjustments (verified against today's backend data):
 *  - `distanceKm` / `network` / `mobile` are nullable — Shop has no geo data
 *    and no shop↔carrier network table yet. Missing data hides the badge; it
 *    never renders a guess.
 *  - The "<carrier> network only" and "Mobile service" filter pills are
 *    render-gated behind `showNetworkFilter` / `showMobileFilter` (default
 *    false = hidden, not disabled) — default-ON network filtering with no
 *    network table would filter out everything.
 *  - "Next-day appt" renders disabled (planned — needs scheduling data).
 *  - The always-enabled "or pick from the full list" link under the trigger
 *    is the save-tier escape hatch when no location/geo search is possible.
 */

export type ShopNetwork = 'in' | 'out' | 'preferred';

/** A shop as persisted on the claim ("at assignment" snapshot). Distance and
 *  network are nullable because v1 backend data may not have them. */
export interface AssignedShop {
  id:   string;
  name: string;
  address: string | null;
  /** Distance from the customer's location, in km. null = unknown (no geo data). */
  distanceKm: number | null;
  /** Carrier-network status. null = unknown (no shop↔carrier network table). */
  network: ShopNetwork | null;
}

/** A ranked candidate row in the picker. */
export interface ShopLocatorShop extends AssignedShop {
  /** Server-computed nearest-first rank — the sort key (works when distanceKm is null). */
  rank: number;
  /** Mobile-service capability. null/undefined = unknown → the badge is hidden. */
  mobile?: boolean | null;
}

export interface ShopLocatorFieldProps {
  /** The customer address/postal anchor from Customer Information. null/blank gates the trigger. */
  customerLocation: string | null;
  assignedShop: AssignedShop | null;
  /** Claim's carrier name — used in the "Preferred · {carrier}" badge. */
  carrier?: string | null;
  /** True while the parent fetches nearby shops — spinner + "Finding shops…" on the trigger. */
  searching?: boolean;
  /** Edit mode: the shop is creation-only on the BE (UpdateClaimDto rejects
   *  shopId), so hide "Change shop" and render the assignment read-only. */
  locked?: boolean;
  /** "Find nearby shops" / "Change shop" — parent runs the search and opens the picker. */
  onFindShops: () => void;
  /** Save-tier escape hatch: open the plain full shop list (no distances). Always enabled. */
  onOpenFullList: () => void;
}

export interface ShopPickerModalProps {
  /** The customer address the search is anchored on (shown in the NEAR row). */
  anchorAddress: string;
  carrier?: string | null;
  shops?: readonly ShopLocatorShop[];
  /** Search radius shown in the copy. Default 25 (open config — Akash). */
  radiusKm?: number;
  /** Distance (km) to the nearest in-network shop beyond the radius — powers the
   *  rural empty state's "Show nearest in-network shop (N km)" primary. */
  nearestBeyondKm?: number | null;
  /** Non-null = the search itself failed (geocode error / bad postal / service
   *  down) — state 3c. Must look different from "no shops". */
  searchError?: string | null;
  /** Render the "<carrier> network only" pill. Default false (v1: no network table). */
  showNetworkFilter?: boolean;
  /** Render the "Mobile service" pill. Default false (v1: no mobile data). */
  showMobileFilter?: boolean;
  /** Full-list escape mode: an honest plain list (no distances, no radius) —
   *  ranked by preferred vendors & usage, not proximity. */
  plainList?: boolean;
  /** In-modal refetch underway (radius change / widen) — dims the results. */
  loading?: boolean;
  /** Makes the radius pill a real control (refetch on change). Absent → the
   *  pill is hidden rather than rendered dead. */
  onRadiusChange?: (km: number) => void;
  onAssign: (shop: ShopLocatorShop) => void;
  onClose: () => void;
  /** "Change" on the NEAR anchor row / "Edit address & retry" in state 3c. */
  onChangeAddress: () => void;
  /** State 3c "Pick from full list" — the no-distances fallback. */
  onOpenFullList?: () => void;
  /** State 3b "Show nearest in-network shop (N km)" primary. */
  onShowNearestBeyond?: () => void;
}

// ── Shared style fragments (exact values from the mock's scoped CSS) ─────────

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5BFF]';

const BADGE =
  'inline-flex items-center gap-[5px] rounded-full px-[9px] py-[3px] text-[11px] font-bold tracking-[0.01em]';

const PILL =
  'flex items-center gap-1.5 rounded-full border border-[#E1E6EE] bg-white px-[13px] py-[7px] text-[12.5px] font-semibold text-[#33445A]';
const PILL_ON = 'border-[#BCD3FF] bg-[#E8EFFF] text-[#123A9E]';

const BTN_GHOST =
  'rounded-lg border border-[#E1E6EE] bg-white px-4 py-[9px] text-[13px] font-semibold text-[#33445A]';
const BTN_PRIMARY =
  'max-w-[300px] overflow-hidden text-ellipsis whitespace-nowrap rounded-lg bg-[#0E1B2C] px-[18px] py-[9px] text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-[#E3E7EE] disabled:text-[#94A3B8]';

/** Transient success tint on the field after an assignment (~1.2s fade). */
const ASSIGN_FLASH_MS = 1200;

// ── Badges (data-gated: no data → no badge, never a guess) ────────────────────

function DistanceBadge({ km }: { km: number }) {
  return <span className={cn(BADGE, 'bg-[#EEF2F7] text-[#33445A]')}>{km} km</span>;
}

function NetworkBadge({ network, carrier }: { network: ShopNetwork | null; carrier?: string | null }) {
  if (network === null) return null;
  if (network === 'preferred') {
    return (
      <span className={cn(BADGE, 'bg-[#E8EFFF] text-[#123A9E]')}>
        {carrier ? `Preferred · ${carrier}` : 'Preferred'}
      </span>
    );
  }
  if (network === 'in') {
    return <span className={cn(BADGE, 'border border-[#C9DBFF] text-[#123A9E]')}>In-network</span>;
  }
  return (
    <span className={cn(BADGE, 'border border-[#EBCF94] bg-[#FBF3E2] text-[#8A5A12]')}>
      Out-of-network · may need approval
    </span>
  );
}

function MobileBadge({ mobile }: { mobile: boolean | null | undefined }) {
  if (mobile == null) return null;
  return (
    <span className={cn(BADGE, mobile ? 'bg-[#D6F0F2] text-[#0E7C86]' : 'bg-[#EEF2F7] text-[#64748B]')}>
      {mobile ? 'In-shop & Mobile' : 'In-shop only'}
    </span>
  );
}

// ── The picker modal (states 3 / 3b / 3c / 3d) ───────────────────────────────

export function ShopPickerModal({
  anchorAddress,
  carrier,
  shops = [],
  radiusKm = 25,
  nearestBeyondKm = null,
  searchError = null,
  showNetworkFilter = false,
  showMobileFilter = false,
  plainList = false,
  loading = false,
  onRadiusChange,
  onAssign,
  onClose,
  onChangeAddress,
  onOpenFullList,
  onShowNearestBeyond,
}: ShopPickerModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Default ON only when the pill is actually rendered — a hidden default-ON
  // network filter would silently drop rows with no way to turn it off.
  const [inNetOnly, setInNetOnly] = useState(showNetworkFilter);
  const [mobileOnly, setMobileOnly] = useState(false);

  // Escape closes (parity with the app Modal primitive; the mock has none).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const list = useMemo(() => {
    // TODO phase-2: blend distance + historical work in the area + familiarity (Julie).
    return shops
      .filter((s) => (!inNetOnly || s.network !== 'out') && (!mobileOnly || s.mobile === true))
      .sort((a, b) => a.rank - b.rank);
  }, [shops, inNetOnly, mobileOnly]);

  // Blue "recommended" = the top row, and only when it's verifiably in-network
  // ("Nearest in-network" must not be claimed for an OON or unknown-network row).
  const top = list.length > 0 ? list[0] : null;
  const recoId = top && (top.network === 'in' || top.network === 'preferred') ? top.id : null;
  const selected = list.find((s) => s.id === selectedId) ?? null;
  const empty = list.length === 0;
  const oonCount = list.filter((s) => s.network === 'out').length;

  // "in-network" wording only when the network concept is actually in play —
  // v1 has no shop↔carrier data, so claiming "in-network" would be a lie.
  const networkWord = showNetworkFilter ? 'in-network ' : '';
  let countLine: string;
  if (searchError) {
    countLine = 'Search didn’t run — nothing was filtered out';
  } else if (plainList) {
    countLine = `${list.length} shop${list.length === 1 ? '' : 's'} — ranked by preferred vendors & usage`;
  } else if (empty) {
    countLine = `0 ${networkWord}shops within ${radiusKm} km`;
  } else {
    countLine =
      `${list.length} shop${list.length === 1 ? '' : 's'} within ${radiusKm} km` +
      (oonCount > 0 ? ` · ${oonCount} out-of-network` : '');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(14,27,44,0.32)] px-5 py-[30px]"
      onClick={onClose}
    >
      {/* Capped to the viewport with the results as the ONLY flexing region, so
          the footer (Cancel / Assign) is always on screen — on a short/zoomed
          display the mock's fixed height pushed Assign below the fold with no
          way to reach it (manual-test finding). */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Find a shop near the customer"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-60px)] w-[720px] max-w-full flex-col overflow-hidden rounded-2xl bg-white text-[#1B2735] shadow-[0_24px_70px_rgba(16,27,44,0.22)]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start gap-[14px] border-b border-[#EEF1F6] px-[22px] pb-4 pt-5">
          <span className="flex size-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[#E8EFFF] text-[#1F5BFF]">
            <PinIcon size={20} />
          </span>
          <div>
            <h3 className="text-[16.5px] font-bold text-[#0E1B2C]">
              {plainList ? 'Pick a shop' : 'Find a shop near the customer'}
            </h3>
            <p className="mt-[3px] text-[12.5px] text-[#64748B]">
              {plainList ? 'Full list — ranked by preferred vendors & usage' : 'Nearest first'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className={cn(
              'ml-auto rounded-[7px] px-[9px] py-0.5 text-[20px] leading-none text-[#94A3B8] hover:bg-[#F0F3F8] hover:text-[#33445A]',
              FOCUS,
            )}
          >
            ×
          </button>
        </div>

        {/* NEAR anchor — meaningless in plain-list mode (no proximity search ran) */}
        {!plainList && (
          <div className="mx-[22px] mt-[14px] flex shrink-0 items-center gap-[9px] rounded-[10px] border border-[#E1E6EE] bg-[#F7F9FC] px-[13px] py-[11px] text-[13px] text-[#33445A]">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#94A3B8]">Near</span>
            <PinIcon size={15} />
            {anchorAddress}
            <button
              type="button"
              onClick={onChangeAddress}
              className={cn('ml-auto text-[12px] font-semibold text-[#1F5BFF]', FOCUS)}
            >
              Change
            </button>
          </div>
        )}

        {/* Filter pills — none apply to the plain full list */}
        {!plainList && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 px-[22px] pb-1 pt-[14px]">
            {showNetworkFilter && (
              <button
                type="button"
                aria-pressed={inNetOnly}
                onClick={() => setInNetOnly((v) => !v)}
                className={cn(PILL, inNetOnly && PILL_ON, FOCUS)}
              >
                {inNetOnly && <CheckIcon size={14} strokeWidth={3} />} {carrier ? `${carrier} network only` : 'In-network only'}
              </button>
            )}
            {showMobileFilter && (
              <button
                type="button"
                aria-pressed={mobileOnly}
                onClick={() => setMobileOnly((v) => !v)}
                className={cn(PILL, mobileOnly && PILL_ON, FOCUS)}
              >
                Mobile service
              </button>
            )}
            <button
              type="button"
              disabled
              title="Planned — needs scheduling data"
              className={cn(PILL, 'disabled:cursor-not-allowed disabled:opacity-55')}
            >
              Next-day appt <span className="text-[9px] font-bold">(if avail.)</span>
            </button>
            {/* Radius: a REAL control when the parent can refetch — never a dead button */}
            {onRadiusChange && (
              <label className={cn(PILL, 'ml-auto gap-[5px] bg-white text-[#1B2735]')}>
                <span className="sr-only">Search radius</span>
                <RadiusIcon />
                <select
                  value={radiusKm}
                  onChange={(e) => onRadiusChange(Number(e.target.value))}
                  className={cn('cursor-pointer appearance-none bg-transparent pr-0.5 font-semibold', FOCUS)}
                >
                  {/* Include the live radius so a nearest-beyond widen (e.g. 61 km)
                      still displays instead of blanking the select. */}
                  {[...new Set([10, 25, 50, 100, radiusKm])]
                    .sort((a, b) => a - b)
                    .map((km) => (
                      <option key={km} value={km}>
                        Within {km} km
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
        )}

        {/* Results — polite for lists/empty, assertive for a failed search */}
        <div
          data-testid="shop-picker-results"
          aria-live={searchError ? 'assertive' : 'polite'}
          aria-busy={loading || undefined}
          className={cn(
            // 344px as designed on a tall screen, but min-h-0 lets it SHRINK
            // (and scroll internally) when the viewport is short — the footer
            // must never leave the screen.
            'min-h-0 max-h-[344px] overflow-auto px-3 pb-1 pt-2 transition-opacity',
            loading && 'pointer-events-none opacity-50',
          )}
        >
          {searchError ? (
            <div className="px-[30px] pb-[30px] pt-[34px] text-center">
              <div className="mx-auto mb-[14px] flex size-14 items-center justify-center rounded-[14px] bg-[#FCEBEE] text-[#C8312A]">
                <AlertIcon />
              </div>
              <div className="mb-1.5 text-[15px] font-bold text-[#1B2735]">Couldn’t locate this address</div>
              <p className="mx-auto mb-[18px] max-w-[420px] text-[13px] leading-[1.55] text-[#64748B]">
                The postal code didn’t resolve (or the location service is unavailable). Check it with
                the customer and retry — or pick from the full shop list without distances.
              </p>
              <div className="flex justify-center gap-2.5">
                <button type="button" onClick={onOpenFullList} className={cn(BTN_GHOST, FOCUS)}>
                  Pick from full list
                </button>
                <button type="button" onClick={onChangeAddress} className={cn(BTN_PRIMARY, FOCUS)}>
                  Edit address & retry
                </button>
              </div>
            </div>
          ) : empty ? (
            <div className="px-[30px] pb-[30px] pt-[34px] text-center">
              <div className="mx-auto mb-[14px] flex size-14 items-center justify-center rounded-[14px] bg-[#F0F3F8] text-[#94A3B8]">
                <SearchIcon size={26} strokeWidth={1.8} />
              </div>
              <div className="mb-1.5 text-[15px] font-bold text-[#1B2735]">
                {plainList ? 'No shops available' : `No ${networkWord}shops within ${radiusKm} km`}
              </div>
              <p className="mx-auto mb-[18px] max-w-[420px] text-[13px] leading-[1.55] text-[#64748B]">
                {nearestBeyondKm != null ? (
                  <>
                    The nearest {showNetworkFilter ? (carrier ? `${carrier}-network` : 'in-network') + ' ' : ''}
                    shop is <b>{nearestBeyondKm} km away</b>.{' '}
                    {showNetworkFilter
                      ? 'Show it directly, or include out-of-network shops — those may need carrier approval.'
                      : 'Show it directly, or widen the search radius.'}
                  </>
                ) : showNetworkFilter ? (
                  <>No shops match. Include out-of-network shops — those may need carrier approval.</>
                ) : (
                  <>No shops match this search.</>
                )}
              </p>
              <div className="flex justify-center gap-2.5">
                {showNetworkFilter && (
                  <button
                    type="button"
                    onClick={() => setInNetOnly(false)}
                    className={cn(BTN_GHOST, FOCUS)}
                  >
                    Include out-of-network shops
                  </button>
                )}
                {nearestBeyondKm != null && (
                  <button type="button" onClick={onShowNearestBeyond} className={cn(BTN_PRIMARY, FOCUS)}>
                    Show nearest {showNetworkFilter ? 'in-network ' : ''}shop ({nearestBeyondKm} km)
                  </button>
                )}
              </div>
            </div>
          ) : (
            list.map((shop, i) => (
              <div
                key={shop.id}
                data-testid={`shop-card-${shop.id}`}
                className={cn(
                  'relative mx-[10px] my-2 flex gap-[13px] rounded-xl border border-[#E1E6EE] p-[14px]',
                  // Blue = recommended, green = selected — independent states;
                  // green border/ring wins when both apply (mock CSS order).
                  shop.id === recoId && 'border-[#BCD3FF] bg-[#FAFBFF] shadow-[0_0_0_1px_#BCD3FF]',
                  shop.id === selectedId && 'border-[#0F9D58] shadow-[0_0_0_1px_#0F9D58]',
                )}
              >
                {shop.id === recoId && (
                  <span className="absolute -top-[9px] left-[14px] rounded-full bg-[#1F5BFF] px-[9px] py-0.5 text-[10px] font-bold uppercase tracking-[0.03em] text-white">
                    Nearest in-network
                  </span>
                )}
                <span
                  className={cn(
                    'flex size-[26px] shrink-0 items-center justify-center rounded-full text-[12.5px] font-bold text-white',
                    shop.id === recoId ? 'bg-[#1F5BFF]' : 'bg-[#0E1B2C]',
                  )}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-bold text-[#1B2735]">{shop.name}</div>
                  <div className="mb-2 mt-0.5 text-[12.5px] text-[#64748B]">{shop.address}</div>
                  <div className="flex flex-wrap gap-[7px]">
                    {shop.distanceKm != null && <DistanceBadge km={shop.distanceKm} />}
                    <NetworkBadge network={shop.network} carrier={carrier} />
                    <MobileBadge mobile={shop.mobile} />
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end justify-center">
                  {shop.id === selectedId ? (
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      className={cn(
                        'flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#0F9D58] bg-[#E4F6EC] px-[14px] py-[9px] text-[13px] font-bold text-[#0F9D58]',
                        FOCUS,
                      )}
                    >
                      <CheckIcon strokeWidth={3} /> Selected
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelectedId(shop.id)}
                      className={cn(
                        'whitespace-nowrap rounded-lg bg-[#1F5BFF] px-4 py-[9px] text-[13px] font-semibold text-white hover:bg-[#123A9E]',
                        FOCUS,
                      )}
                    >
                      Select
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-[#EEF1F6] bg-[#FAFBFC] px-[22px] py-[14px]">
          <span className="text-[12.5px] text-[#64748B]">{countLine}</span>
          <div className="flex gap-2.5">
            <button type="button" onClick={onClose} className={cn(BTN_GHOST, FOCUS)}>
              Cancel
            </button>
            {!empty && !searchError && (
              <button
                type="button"
                disabled={!selected}
                onClick={() => {
                  if (selected) onAssign(selected);
                }}
                className={cn(BTN_PRIMARY, FOCUS)}
              >
                {selected
                  ? `Assign · ${selected.name}${selected.network === 'out' ? ' (needs approval)' : ''}`
                  : 'Assign selected shop'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── The claim-form field (states 1 / 2 / 4) ──────────────────────────────────

export function ShopLocatorField({
  customerLocation,
  assignedShop,
  carrier,
  searching = false,
  locked = false,
  onFindShops,
  onOpenFullList,
}: ShopLocatorFieldProps) {
  const gateNoteId = useId();
  const hasLocation = customerLocation !== null && customerLocation.trim() !== '';

  // Transient green tint when a (new) shop lands — driven by the assignedShop
  // prop changing, so it works however the parent wires assignment.
  const [justAssigned, setJustAssigned] = useState(false);
  const prevShopIdRef = useRef<string | null | undefined>(undefined);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevShopIdRef.current;
    const curr = assignedShop?.id ?? null;
    prevShopIdRef.current = curr;
    if (prev === undefined || curr === null || curr === prev) return; // initial mount / unassign / no change
    setJustAssigned(true);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setJustAssigned(false), ASSIGN_FLASH_MS);
  }, [assignedShop?.id]);

  useEffect(
    () => () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    },
    [],
  );

  return (
    // No internal "Shop *" header — the form's Section wrapper provides the
    // title/description (the mock's h3 was standalone-page framing).
    <div className="text-[#1B2735]">
      <div className="flex items-center gap-[14px]">
        <div className="min-w-0 flex-1">
          {assignedShop ? (
            <div
              className={cn(
                'flex items-center gap-3 rounded-[10px] border px-[14px] py-[11px] transition-colors duration-500',
                justAssigned ? 'border-[#B9E4CE] bg-[#E4F6EC]' : 'border-[#E1E6EE] bg-[#F7F9FC]',
              )}
            >
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#E8EFFF] text-[#1F5BFF]">
                <PinIcon />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold text-[#1B2735]">
                  {assignedShop.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
                  {assignedShop.address}
                  {assignedShop.distanceKm != null && <DistanceBadge km={assignedShop.distanceKm} />}
                  <NetworkBadge network={assignedShop.network} carrier={carrier} />
                  <span className="text-[10.5px] italic text-[#94A3B8]">at assignment</span>
                </div>
              </div>
              {locked ? (
                <span
                  className="ml-auto shrink-0 whitespace-nowrap text-[11px] italic text-[#94A3B8]"
                  title="Shop is set at claim creation and cannot be changed."
                >
                  set at creation
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onFindShops}
                  className={cn(
                    'ml-auto shrink-0 whitespace-nowrap rounded-lg border border-[#E1E6EE] bg-white px-3 py-[7px] text-[12.5px] font-semibold text-[#1F5BFF]',
                    FOCUS,
                  )}
                >
                  Change shop
                </button>
              )}
            </div>
          ) : (
            // Not a text input — a shop is always assigned via the picker,
            // never typed. But the box LOOKS like an input, so clicking it must
            // do the sensible thing: open the search (or the full list when no
            // location is entered yet) instead of nothing.
            <button
              type="button"
              aria-label="Choose a shop"
              onClick={() => {
                if (searching) return;
                if (hasLocation) onFindShops();
                else onOpenFullList();
              }}
              className={cn(
                'flex w-full items-center gap-3 rounded-[10px] border border-[#E1E6EE] bg-[#F7F9FC] px-[14px] py-[11px] text-left italic text-[#64748B] hover:border-[#BCD3FF] hover:bg-[#F2F6FF]',
                FOCUS,
              )}
            >
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#EEF2F7] text-[#94A3B8]">
                <PinIcon />
              </span>
              No shop selected yet
            </button>
          )}
        </div>

        {!assignedShop && (
          <div className="flex shrink-0 flex-col items-center gap-1">
            <button
              type="button"
              disabled={!hasLocation}
              aria-describedby={gateNoteId}
              aria-busy={searching || undefined}
              onClick={() => {
                if (!searching) onFindShops();
              }}
              className={cn(
                'flex items-center gap-2 whitespace-nowrap rounded-[9px] bg-[#0E1B2C] px-[18px] py-3 text-[13.5px] font-semibold text-white hover:bg-[#12233C] disabled:cursor-not-allowed disabled:bg-[#E3E7EE] disabled:text-[#94A3B8]',
                FOCUS,
              )}
            >
              {searching ? (
                <>
                  <SpinnerIcon /> Finding shops…
                </>
              ) : (
                <>
                  <SearchIcon /> Find nearby shops
                </>
              )}
            </button>
            {/* Save-tier escape hatch — deliberately usable with NO location. */}
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenFullList}
              className="h-auto px-1.5 py-0.5 text-[12px] font-semibold text-[#1F5BFF] hover:bg-[#E8EFFF]"
            >
              or pick from the full list
            </Button>
          </div>
        )}
      </div>

      {!assignedShop && (
        <div id={gateNoteId} className="mt-[9px] flex items-center gap-1.5 text-[11.5px] text-[#64748B]">
          {hasLocation ? (
            <>
              <CheckIcon color="#0F9D58" /> Ready to search near{' '}
              <b className="mx-[3px]">{customerLocation}</b>
            </>
          ) : (
            <>
              <InfoIcon /> Enter the customer’s{' '}
              <b className="mx-[3px]">postal code or city + province</b> to search nearby shops.
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ── Icons (inline, stroke = currentColor; exact paths from the mock) ─────────

function PinIcon({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function SearchIcon({ size = 16, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function CheckIcon({
  size = 14,
  strokeWidth = 2,
  color = 'currentColor',
}: {
  size?: number;
  strokeWidth?: number;
  color?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

function RadiusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg className="size-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}
