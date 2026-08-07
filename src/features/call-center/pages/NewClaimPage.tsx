import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  useForm,
  Controller,
  type Control,
  type UseFormRegister,
  type UseFormTrigger,
  type UseFormWatch,
  type UseFormSetValue,
  type FieldErrors,
} from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { useConfirm } from '../../../components/ui/ConfirmDialog';
import { DatePicker } from '../../../components/ui/DatePicker';
import { Input } from '../../../components/ui/Input';
import { PhoneInput } from '../../../components/ui/PhoneInput';
import { Select } from '../../../components/ui/Select';
import { Dropdown, DropdownItem } from '../../../components/ui/Dropdown';
import { StatusBadge, statusLabel } from '../../../components/ui/StatusBadge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/Tabs';
import { Textarea } from '../../../components/ui/Textarea';
import { useAppSelector } from '../../../hooks/useAppStore';
import { useCountry } from '../../../store/country.slice';
import { isPhoneComplete } from '../../../utils/phone';
import { formatCurrency } from '../../../utils/format';
import {
  COUNTRIES,
  POSTAL_CODE_REGEX,
  PROVINCES_STATES,
  postalCodeLabel,
  resolveProvinceStateCode,
  type CountryCode,
} from '../../../lib/locations';
import { claimsApi } from '../api/claims.api';
import type { SelectableCarrier } from '../api/claims.api';
import { customersApi } from '../api/customers.api';
import { shopsApi, type ShopSummary, type NearbyShopsResult } from '../api/shops.api';
import {
  ShopLocatorField,
  ShopPickerModal,
  type AssignedShop,
  type ShopLocatorShop,
} from '../components/ShopLocatorField';
import { allowedNextStatuses } from '../utils/claimStatusTransitions';
import { checkPolicyNumber } from '../utils/carrierPolicyValidators';
import { checkPolicyDates } from '../utils/policyDateValidators';
import { AbortClaimModal } from '../components/AbortClaimModal';
import { AddressAutocomplete } from '../components/AddressAutocomplete';
import { ClaimLogsModal } from '../components/ClaimLogsModal';
import { DocumentIcons } from '../components/DocumentIcons';
import { PendingCsrAuditBanner } from '../components/PendingCsrAuditBanner';
import { AddChargeModal, type ChargeKind } from '../components/AddChargeModal';
import { AddCustomPartModal } from '../components/AddCustomPartModal';
import { Combobox } from '../../../components/ui/Combobox';
import { vehiclesApi, type VehicleLookupItem } from '../api/vehicles.api';
import type { ApiErrorResponse } from '../../../types/api.types';
import { CopyBlocksModal } from '../components/CopyBlocksModal';
import { ExistingClientSearchModal } from '../components/ExistingClientSearchModal';
import { SendWorkOrderModal, workOrderToastId } from '../components/SendWorkOrderModal';
import { DocumentsSection } from '../components/DocumentsSection';
import { AddNagsModal } from '../components/AddNagsModal';
import { AccessoryWizard } from '../components/AccessoryWizard';
import { AddCalibrationModal } from '../components/AddCalibrationModal';
import { TotalsPanel, type GenerateInvoicePayload } from '../components/TotalsPanel';
import { ErrorBoundary } from '../../../components/ErrorBoundary';
import { useClaimCopyBlocks } from '../hooks/useClaimCopyBlocks';
import type { ClaimDetail } from '../types/claim-detail.types';
import type { ClaimSummary } from '../types/claim.types';

// Line items the CSR adds on the Parts & Invoice tab. All categories share the
// same row shape per Figma — what differs is the "Add ..." button that creates
// them and (eventually) the form fields surfaced in each modal.
type LineItemCategory =
  | 'PART'
  | 'CUSTOM_PART'
  | 'DEDUCTIBLE_BUY_BACK'
  | 'CALIBRATION'
  | 'LABOUR'        // AU only
  | 'REBATE';       // AU only


type TabValue = 'info' | 'parts';
type ClaimSource = 'CSR' | 'CUSTOMER' | 'WORKSHOP' | 'API';
type YesNo = 'YES' | 'NO' | '';

interface NewClaimFormValues {
  source: ClaimSource;
  carrier: string;
  shopId: string;
  claimNumber: string;
  policyNumber: string;
  effectiveDate: string;
  expiryDate: string;
  lossDate: string;
  deductible: string;
  replacementCost: YesNo;
  windshieldOnPolicy: YesNo;
  causeOfClaim: string;
  description: string;

  customerFirstName: string;
  customerLastName: string;
  customerAddress: string;
  customerCity: string;
  customerProvinceState: string;
  customerPostalCode: string;
  customerEmail: string;
  customerPhone: string;
  /** ISO-3166-1 alpha-2 — '' for unset (legacy customers before Phase A). */
  customerCountry: CountryCode | '';

  vehicleYear: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleBodyStyle: string;
  vehicleVin: string;
  vehicleLicensePlate: string;
  vehicleOdometerKm: string;

  externalNote: string;
  internalNotes: string;
}

/** The two requirement tiers, surfaced as live checklists on the form so the CSR
 *  sees progress instead of a comma-run paragraph. SAVE = the minimum to persist
 *  the record (mirrors the form's required fields). SEND = everything else the
 *  work order needs (mirrors SendWorkOrderModal.findMissingRequiredFields), minus
 *  the save-tier fields so the lists don't overlap. Field membership is the
 *  legacy required-set (pending Julie) — only the presentation changed. */
type ChecklistItem = { label: string; done: boolean };

function saveChecklist(v: NewClaimFormValues): ChecklistItem[] {
  return [
    { label: 'Carrier',          done: v.carrier.trim() !== '' },
    { label: 'Workshop / Shop',  done: v.shopId.trim() !== '' },
    { label: 'Loss Date',        done: v.lossDate !== '' },
    { label: 'Replacement Cost', done: v.replacementCost !== '' },
    { label: 'First Name',       done: v.customerFirstName.trim() !== '' },
    { label: 'Last Name',        done: v.customerLastName.trim() !== '' },
  ];
}

function sendChecklist(v: NewClaimFormValues, hasBillableLine: boolean): ChecklistItem[] {
  return [
    { label: 'Cause of Claim', done: v.causeOfClaim.trim() !== '' },
    { label: 'Effective Date', done: v.effectiveDate !== '' },
    { label: 'Expiry Date',    done: v.expiryDate !== '' },
    { label: 'Policy Number',  done: v.policyNumber.trim() !== '' && checkPolicyNumber(v.carrier, v.policyNumber).ok },
    { label: 'Address',        done: v.customerAddress.trim() !== '' },
    { label: 'City',           done: v.customerCity.trim() !== '' },
    { label: 'Province/State', done: v.customerProvinceState.trim() !== '' },
    { label: 'Postal Code',    done: v.customerPostalCode.trim() !== '' },
    { label: 'Vehicle Make',   done: v.vehicleMake.trim() !== '' },
    { label: 'Vehicle Model',  done: v.vehicleModel.trim() !== '' },
    { label: 'Vehicle Year',   done: v.vehicleYear.trim() !== '' && Number(v.vehicleYear) > 0 },
    { label: 'License Plate',  done: v.vehicleLicensePlate.trim() !== '' },
    { label: 'VIN',            done: v.vehicleVin.trim() !== '' },
    { label: 'At least one part or charge', done: hasBillableLine },
  ];
}

/**
 * The carrier list comes from the INSURER TABLE now, not from here.
 *
 * It was eleven hardcoded names, and four of them — State Farm, Geico,
 * Progressive, Liberty Mutual — matched no Insurer row. A CSR could pick one and
 * the claim would look perfectly normal: it just quietly had no insurerId, so it
 * priced off the shop's own rule rather than the carrier's, and every finance
 * batch then held it back with MISSING_CARRIER_ACCOUNT. Nobody finds out until
 * the batch runs, days later, and the claim on screen still looks fine.
 *
 * Two of the five documents in the run on 2026-08-08 were held for exactly that
 * reason. The fix is not to seed the four missing carriers — it is to stop
 * offering options the system cannot process, which is what `useCarriers` below
 * does by reading the table that resolveInsurerId matches against.
 *
 * The option VALUE stays the display name, not the code, because that is what
 * Claim.carrier stores, what the BE normalises to find the Insurer, and what the
 * per-carrier policy-number check keys on (Maheshwar 2026-07). Sending the code
 * would have silently broken that check.
 */

/**
 * Load the selectable carriers once.
 *
 * A FAILURE HERE IS VISIBLE, not silent. Falling back to the old hardcoded list
 * would reintroduce the exact options this removes; an empty dropdown with no
 * explanation would leave a CSR unable to file a claim and unable to say why. So
 * the state is reported and the field says which of the three it is in.
 */
function useCarriers(): {
  carriers: SelectableCarrier[];
  state: 'loading' | 'ready' | 'error';
  reload: () => void;
} {
  const [carriers, setCarriers] = useState<SelectableCarrier[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    claimsApi.selectableCarriers()
      .then((rows) => { if (!cancelled) { setCarriers(rows); setState('ready'); } })
      .catch(() => { if (!cancelled) setState('error'); });
    return () => { cancelled = true; };
  }, [attempt]);

  return { carriers, state, reload: () => setAttempt((n) => n + 1) };
}
const CAUSES = [
  'Road Debris',
  'Vandalism',
  'Accident',
  'Weather Damage',
  'Other',
];

const NOTE_WORD_LIMIT = 200;

function countWords(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
}

// Today as a yyyy-mm-dd string in the user's LOCAL timezone — matches the value
// format of <input type="date">, so date rules compare lexicographically with no
// UTC drift (a UTC Date would be a day off for negative-offset timezones).
function getTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function defaultValues(): NewClaimFormValues {
  return {
    source: 'CSR',
    carrier: '',
    shopId: '',
    claimNumber: '',
    policyNumber: '',
    effectiveDate: '',
    expiryDate: '',
    lossDate: '',
    deductible: '',
    replacementCost: '',
    windshieldOnPolicy: '',
    causeOfClaim: '',
    description: '',

    customerFirstName: '',
    customerLastName: '',
    customerAddress: '',
    customerCity: '',
    customerProvinceState: '',
    customerPostalCode: '',
    customerEmail: '',
    customerPhone: '',
    customerCountry: '',

    vehicleYear: '',
    vehicleMake: '',
    vehicleModel: '',
    vehicleBodyStyle: '',
    vehicleVin: '',
    vehicleLicensePlate: '',
    vehicleOdometerKm: '',

    externalNote: '',
    internalNotes: '',
  };
}

function yesNoToBool(v: YesNo): boolean | undefined {
  if (v === 'YES') return true;
  if (v === 'NO')  return false;
  return undefined;
}

function boolToYesNo(b: boolean | null | undefined): YesNo {
  if (b === true)  return 'YES';
  if (b === false) return 'NO';
  return '';
}

function nonEmpty(s: string): string | undefined {
  return s.trim() === '' ? undefined : s;
}

function dateToInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  // Form <input type="date"> expects 'YYYY-MM-DD'; the BE returns ISO.
  return iso.slice(0, 10);
}

function numberToString(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  if (!Number.isFinite(n)) return '';
  if (n === 0) return '';
  return String(n);
}

/**
 * ClaimDetail (read shape from BE) → NewClaimFormValues (write shape for the
 * react-hook-form). Centralises every type coercion (Date→YYYY-MM-DD,
 * Decimal→string, boolean→YES/NO) so edit-mode load and any future use of
 * the form-with-existing-data path share the same logic.
 */
function claimDetailToFormValues(claim: ClaimDetail): NewClaimFormValues {
  return {
    source:             claim.source,
    carrier:            claim.carrier,
    shopId:             claim.shopId ?? '',
    claimNumber:        claim.claimNumber  ?? '',
    policyNumber:       claim.policyNumber ?? '',
    effectiveDate:      dateToInputValue(claim.effectiveDate),
    expiryDate:         dateToInputValue(claim.expiryDate),
    lossDate:           dateToInputValue(claim.lossDate),
    deductible:         numberToString(claim.deductible),
    replacementCost:    boolToYesNo(claim.replacementCost),
    windshieldOnPolicy: boolToYesNo(claim.windshieldOnPolicy),
    causeOfClaim:       claim.causeOfClaim ?? '',
    description:        claim.description  ?? '',

    customerFirstName:     claim.customer.firstName ?? '',
    customerLastName:      claim.customer.lastName  ?? '',
    customerAddress:       claim.customer.address       ?? '',
    customerCity:          claim.customer.city          ?? '',
    customerProvinceState: claim.customer.provinceState ?? '',
    customerPostalCode:    claim.customer.postalCode    ?? '',
    customerEmail:         claim.customer.email ?? '',
    customerPhone:         claim.customer.phone ?? '',
    customerCountry:       (claim.customer.country as CountryCode | '') || '',

    vehicleYear:         numberToString(claim.vehicle.year),
    vehicleMake:         claim.vehicle.make         ?? '',
    vehicleModel:        claim.vehicle.model        ?? '',
    vehicleBodyStyle:    claim.vehicle.bodyStyle    ?? '',
    vehicleVin:          claim.vehicle.vin          ?? '',
    vehicleLicensePlate: claim.vehicle.licensePlate ?? '',
    vehicleOdometerKm:   numberToString(claim.vehicle.odometerKm),

    externalNote:  claim.workOrderNotes.externalNote  ?? '',
    internalNotes: claim.workOrderNotes.internalNotes ?? '',
  };
}

const GATED_TOOLTIP = 'Available after the claim is saved.';

export function NewClaimPage() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { controlNo: routeControlNo } = useParams<{ controlNo?: string }>();
  const [tab, setTab] = useState<TabValue>('info');
  // Outstanding-required documents, reported up by DocumentsSection. Drives the
  // top-of-tab nudge on Parts & Invoice so the mandatory shop invoice isn't
  // missed (it lives lower on the same tab — never behind a separate tab).
  // Carriers come from the Insurer table so the form cannot offer one the finance
  // batch will later refuse — see useCarriers.
  const { carriers, state: carrierState, reload: reloadCarriers } = useCarriers();
  const [docStatus, setDocStatus] = useState<{
    count: number; needsInvoice: boolean; needsCalibration: boolean; hasShopInvoiceCopy: boolean;
  }>({ count: 0, needsInvoice: false, needsCalibration: false, hasShopInvoiceCopy: false });
  const handleDocSummary = useCallback(
    (s: { count: number; needsInvoice: boolean; needsCalibration: boolean; hasShopInvoiceCopy: boolean }) =>
      setDocStatus(s),
    [],
  );
  // Populated by onSubmit after both POSTs succeed. While null, the page is in
  // "unsaved draft" state and the action-row buttons that require a real claim
  // (Send WO, View Logs, Print Claim) are disabled.
  const [savedClaim, setSavedClaim] = useState<ClaimDetail | null>(null);
  const [logsOpen, setLogsOpen]     = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [abortOpen, setAbortOpen]   = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [printingClaim, setPrintingClaim] = useState(false);
  // Manual status change is a CSR action; the BE PATCH is @Roles('CSR'), which
  // the role hierarchy also grants MANAGER + ADMIN (but not CALL_CENTER_AGENT).
  // Match that on the FE so an agent sees the status read-only rather than a
  // control that would 403 on change.
  const role = useAppSelector((s) => s.auth.user?.role) ?? null;
  const canEditStatus = role === 'CSR' || role === 'MANAGER' || role === 'ADMIN';
  const [sendOpen, setSendOpen]     = useState(false);
  const [shops, setShops]           = useState<ShopSummary[]>([]);
  const isSaved = savedClaim !== null;

  // The ranked full list (preferred ★, then usage) — feeds the locator's
  // "pick from the full list" escape and the assigned-shop name fallback.
  useEffect(() => {
    let cancelled = false;
    shopsApi
      .list()
      .then((items) => {
        if (cancelled) return;
        setShops(items);
      })
      .catch((err) => {
        if (cancelled) return;
        const message = (err as { message?: string })?.message ?? 'Failed to load shops';
        toast.error(message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Topbar country (CSR's session preference) seeds the customerCountry
  // default for new claims. Captured once at mount; the form is the source
  // of truth thereafter — a CSR working in CA mode can still set a US claim
  // by changing the per-claim Country dropdown.
  const { code: topbarCountry } = useCountry();
  const initialFormValues = defaultValues();
  initialFormValues.customerCountry = topbarCountry;

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
    watch,
    setValue,
    reset,
    control,
    getValues,
    trigger,
  } = useForm<NewClaimFormValues>({
    defaultValues: initialFormValues,
  });

  // ── Auto-save (post-create) ──────────────────────────────────────────────
  // Once the claim exists, edits persist in the background ~1.2s after the CSR
  // stops typing — no repeated "Save" clicks (Akash). The first save (create)
  // stays an explicit button because it needs the required fields valid.
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved' | 'error' | 'unsaved'>('idle');
  const [autoSavedAt, setAutoSavedAt] = useState<Date | null>(null);
  /**
   * WHY the last auto-save failed, in the server's own words.
   *
   * The catch below used to be `catch { setAutoSaveState('error') }` — the message
   * was thrown away, so every rejection looked identical: "Couldn't save changes"
   * with a Retry that might be pointless. That was survivable while the only
   * failures were transient (server down, retry works), and stopped being
   * survivable the moment a PERMANENT one existed: an audited claim refuses a
   * carrier change with a 409 that explains itself, and the CSR saw none of it.
   */
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);
  // Last message toasted, so a re-fire on the next keystroke doesn't stack a
  // fresh toast of the same refusal on top of the one still being read.
  const lastToastedSaveError = useRef<string | null>(null);
  const lastSavedRef = useRef('');
  const autoSaveTimer = useRef<number | null>(null);
  const autoSaveInFlight = useRef(false);
  const autoSavePending = useRef(false);
  const abandonedRef = useRef(false); // set once the claim is aborted/discarded
  const runAutoSaveRef = useRef<() => void>(() => {});
  // Synchronous mirror of savedClaim — the source of truth for the
  // create-vs-update decision. React state lags one render, but the auto-save
  // coalescing replay runs in a finally BEFORE that render commits; reading
  // state there would still see null and create a SECOND claim. persist sets
  // this the instant a claim is created/updated, closing that window.
  const savedClaimRef = useRef<ClaimDetail | null>(savedClaim);
  savedClaimRef.current = savedClaim;

  // When customerCountry changes (user picks a different country), if the
  // current customerProvinceState isn't valid for the new country, clear
  // it. Prevents "ON" with country US, etc.
  const watchedCountry  = watch('customerCountry');
  const watchedProvince = watch('customerProvinceState');
  useEffect(() => {
    if (!watchedCountry) return;
    if (!watchedProvince) return;
    const validCodes = PROVINCES_STATES[watchedCountry as CountryCode]?.map((p) => p.code) ?? [];
    if (!validCodes.includes(watchedProvince)) {
      setValue('customerProvinceState', '', { shouldDirty: false });
    }
  }, [watchedCountry, watchedProvince, setValue]);

  // ── Shop locator (Sprint 5) ───────────────────────────────────────────────
  // Nearest-first shop picker over the imported shop network. The customer's
  // location anchors a server-side geocode + haversine ranking; assigning a
  // shop records the distance snapshot on the claim ("at assignment").
  const watchedStreet = watch('customerAddress');
  const watchedCity   = watch('customerCity');
  const watchedPostal = watch('customerPostalCode');
  const customerLocation = useMemo(() => {
    const street   = watchedStreet.trim();
    const city     = watchedCity.trim();
    const prov     = watchedProvince.trim();
    const postal   = watchedPostal.trim();
    const cityProv = city !== '' && prov !== '' ? `${city}, ${prov}` : '';
    // The minimum geocodable anchor is a postal code OR city + province; a
    // street address alone is too ambiguous to anchor a distance search.
    if (postal === '' && cityProv === '') return null;
    return [street, cityProv, postal].filter((s) => s !== '').join(', ');
  }, [watchedStreet, watchedCity, watchedProvince, watchedPostal]);

  const [pickerOpen,      setPickerOpen]      = useState(false);
  const [pickerPlainList, setPickerPlainList] = useState(false);
  const [pickerSearching, setPickerSearching] = useState(false);
  const [pickerRadius,    setPickerRadius]    = useState(25);
  const [pickerResult,    setPickerResult]    = useState<NearbyShopsResult | null>(null);
  const [pickerError,     setPickerError]     = useState<string | null>(null);
  // What the CSR assigned + the anchor the distance was measured against —
  // drives the field's "at assignment" display and the stale-distance warning.
  const [assignedShopInfo, setAssignedShopInfo] = useState<AssignedShop | null>(null);
  const [anchorAtAssign,   setAnchorAtAssign]   = useState<string | null>(null);

  const runNearbySearch = async (radiusKm: number) => {
    if (!customerLocation) return;
    setPickerSearching(true);
    try {
      const res = await shopsApi.nearby(customerLocation, radiusKm);
      setPickerResult(res);
      setPickerError(null);
      setPickerRadius(radiusKm);
      setPickerPlainList(false);
      setPickerOpen(true);
    } catch (err) {
      // 422 (couldn't geocode) and 5xx (lookup service down) both land on the
      // picker's search-failed state — its copy covers both causes, and the
      // footer says "Search didn't run" either way.
      setPickerError(
        (err as { message?: string })?.message ?? 'The location service is unavailable right now.',
      );
      setPickerResult(null);
      setPickerPlainList(false);
      setPickerOpen(true);
    } finally {
      setPickerSearching(false);
    }
  };

  const openFullList = () => {
    setPickerPlainList(true);
    setPickerError(null);
    setPickerOpen(true);
  };

  // The plain full list (no distances) — the save-tier escape hatch (a claim is
  // savable before the customer's address is collected) and the search-failed
  // recovery. Same ranking as the old dropdown: preferred (★), then usage.
  const fullListShops: ShopLocatorShop[] = useMemo(
    () =>
      shops.map((s, i) => ({
        id:         s.id,
        name:       s.priority > 0 ? `★ ${s.name}` : s.name,
        address:    s.jobCount > 0 ? `${s.jobCount} job${s.jobCount === 1 ? '' : 's'} completed` : null,
        distanceKm: null,
        network:    null,
        rank:       i + 1,
      })),
    [shops],
  );

  const nearbyPickerShops: ShopLocatorShop[] = useMemo(
    () =>
      (pickerResult?.items ?? []).map((s, i) => ({
        id:         s.id,
        name:       s.name,
        address:
          [s.address, [s.city, s.province].filter(Boolean).join(' '), s.postalCode]
            .filter(Boolean)
            .join(', ') || null,
        distanceKm: s.distanceKm,
        network:    s.network,
        rank:       i + 1,
      })),
    [pickerResult],
  );

  const handleAssignShop = (shop: ShopLocatorShop) => {
    setValue('shopId', shop.id, { shouldDirty: true, shouldValidate: true });
    setAssignedShopInfo({
      id:         shop.id,
      name:       shop.name,
      address:    shop.distanceKm != null ? shop.address : null, // full-list "N jobs" line isn't an address
      distanceKm: shop.distanceKm,
      network:    shop.network,
    });
    setAnchorAtAssign(shop.distanceKm != null ? customerLocation : null);
    setPickerOpen(false);
  };

  // Edit mode / after save: seed the assigned display from the claim (joined
  // workshopName + the persisted distance snapshot). Keep the CSR's richer
  // in-session pick (it carries the address) when the ids already match.
  useEffect(() => {
    if (!savedClaim?.shopId) return;
    const { shopId, workshopName, shopDistanceKm } = savedClaim;
    setAssignedShopInfo((prev) =>
      prev?.id === shopId
        ? prev
        : {
            id:         shopId,
            name:       workshopName || 'Assigned shop',
            address:    null,
            distanceKm: shopDistanceKm,
            network:    null,
          },
    );
  }, [savedClaim]);

  // Stale-distance warning: the customer's location no longer matches what the
  // distance was measured against. Only knowable for in-session assignments
  // (loaded claims don't carry their original anchor).
  const staleDistance =
    assignedShopInfo?.distanceKm != null &&
    anchorAtAssign !== null &&
    customerLocation !== anchorAtAssign;

  // Edit-mode load — when the URL has a :controlNo, fetch that claim,
  // hydrate the form, and flip into edit mode. Runs once on mount.
  useEffect(() => {
    if (!routeControlNo) return;
    let cancelled = false;
    claimsApi
      .findOne(routeControlNo)
      .then((claim) => {
        if (cancelled) return;
        reset(claimDetailToFormValues(claim));
        setSavedClaim(claim);
        // Baseline the auto-save snapshot to the loaded values so a stray
        // change notification can't re-persist an untouched claim.
        lastSavedRef.current = JSON.stringify(getValues());
      })
      .catch((err) => {
        if (cancelled) return;
        const message = (err as { message?: string })?.message ?? 'Failed to load claim';
        toast.error(message);
        navigate('/call-center/claims');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeControlNo]);

  // Copy-blocks hook — onApply applies the patch field-by-field via
  // setValue so subsequent copies overwrite previous ones (form.reset()
  // with keepDirtyValues:true would block re-copies of an already-copied
  // block). `shouldDirty: true` keeps the global isDirty flag truthy so
  // the cancel-confirm dialog still fires.
  const copyBlocks = useClaimCopyBlocks({
    targetControlNo: savedClaim?.controlNo,
    onApply: (patch) => {
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        setValue(
          key as keyof NewClaimFormValues,
          value as NewClaimFormValues[keyof NewClaimFormValues],
          { shouldDirty: true, shouldTouch: false, shouldValidate: false },
        );
      }
    },
  });

  const externalNoteWords = countWords(watch('externalNote'));
  // Live "what's still needed to send the work order" — surfaces the hard-gate
  // requirements on the form so they aren't a surprise at Send. Shown only once
  // the claim is saved (a fresh draft would list everything and read as noise).
  // A work order needs something to action — a part/charge or a non-zero
  // estimate. Read off the saved claim (parts persist server-side, not in the
  // form); refreshed by onItemsChanged after every add/remove.
  const hasBillableLine =
    (savedClaim?.parts.length ?? 0) > 0 ||
    (savedClaim?.labour.length ?? 0) > 0 ||
    (savedClaim?.totalEstimate ?? 0) > 0;
  const formValues = watch();
  const saveItems  = saveChecklist(formValues);
  const sendItems  = sendChecklist(formValues, hasBillableLine);
  const saveDone   = saveItems.filter((f) => f.done).length;
  const sendDone   = sendItems.filter((f) => f.done).length;
  const sendReady  = saveDone === saveItems.length && sendDone === sendItems.length;
  const internalNotesWords = countWords(watch('internalNotes'));

  const handleCancel = async () => {
    // Saved claim — abort flow: persist a status note and soft-delete via
    // the BE. Modal owns its submit; we just open it here.
    if (isSaved) {
      setAbortOpen(true);
      return;
    }
    // Unsaved draft — discard with the usual confirm dialog when dirty.
    if (isDirty) {
      const ok = await confirm({
        title: 'Discard this claim?',
        message: 'Your unsaved changes will be lost.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        variant: 'destructive',
      });
      if (!ok) return;
    }
    navigate('/call-center/claims');
  };

  // Manual status override (CSR) — immediate PATCH, no form save needed. The
  // BE writes a claim.status_changed audit row; we refresh savedClaim so the
  // dropdown, totals and audit log reflect the new state.
  const handleStatusChange = async (next: ClaimDetail['status']) => {
    if (!savedClaim || next === savedClaim.status) return;
    setStatusSaving(true);
    try {
      const updated = await claimsApi.update(savedClaim.controlNo, { status: next });
      setSavedClaim(updated);
      toast.success(`Status changed to ${statusLabel(next)}`);
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Could not change status');
    } finally {
      setStatusSaving(false);
    }
  };

  // "Print Claim" opens the Work Order PDF in a new tab to view/print — the
  // same PDF that's emailed and downloaded (Akash). Not window.print() of the
  // page, which would print the form, not the work order.
  const handlePrintClaim = async () => {
    if (!savedClaim) return;
    setPrintingClaim(true);
    try {
      await claimsApi.printWorkOrderPdf(savedClaim.controlNo);
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Could not open the work order PDF');
    } finally {
      setPrintingClaim(false);
    }
  };

  const handleAbortConfirm = async (note: string) => {
    if (!savedClaim) return;
    try {
      await claimsApi.abort(savedClaim.controlNo, { note });
      // Stop any queued/next auto-save from re-touching the aborted claim.
      abandonedRef.current = true;
      if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
      autoSavePending.current = false;
      setAbortOpen(false);
      toast.success(`Claim ${savedClaim.controlNo} aborted`);
      navigate('/call-center/claims');
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to abort claim';
      toast.error(message);
      throw err; // re-throw so the modal can reset its submitting state
    }
  };

  // Build the customer + claim payloads from form values. Shared by the manual
  // save and the background auto-save.
  const buildPayloads = (values: NewClaimFormValues) => {
    const customerPayload = {
      firstName:     values.customerFirstName,
      lastName:      values.customerLastName,
      email:         nonEmpty(values.customerEmail),
      phone:         nonEmpty(values.customerPhone),
      streetAddress: nonEmpty(values.customerAddress),
      city:          nonEmpty(values.customerCity),
      provinceState: nonEmpty(values.customerProvinceState),
      postalCode:    nonEmpty(values.customerPostalCode),
      // `''` is the legacy/unset sentinel — keep the field out of the
      // payload entirely rather than sending an empty string the BE would
      // reject (CreateCustomerDto.country has IsIn(['CA','US','AU'])).
      country:       values.customerCountry || undefined,
    };

    // Fields accepted by BOTH POST /v1/claims and PATCH /v1/claims/:id.
    // `source`, `shopId`, `customerId` are creation-only — they live on the
    // create branch below. ValidationPipe({forbidNonWhitelisted}) would
    // reject those properties on PATCH if we included them here.
    const claimUpdatableFields = {
      carrier:             values.carrier,
      claimNumber:         nonEmpty(values.claimNumber),
      policyNumber:        nonEmpty(values.policyNumber),
      effectiveDate:       nonEmpty(values.effectiveDate),
      expiryDate:          nonEmpty(values.expiryDate),
      lossDate:            nonEmpty(values.lossDate),
      deductible:          values.deductible ? Number(values.deductible) : undefined,
      replacementCost:     yesNoToBool(values.replacementCost),
      windshieldOnPolicy:  yesNoToBool(values.windshieldOnPolicy),
      causeOfClaim:        nonEmpty(values.causeOfClaim),
      description:         nonEmpty(values.description),
      vehicleYear:         values.vehicleYear ? Number(values.vehicleYear) : undefined,
      vehicleMake:         nonEmpty(values.vehicleMake),
      vehicleModel:        nonEmpty(values.vehicleModel),
      vehicleBodyStyle:    nonEmpty(values.vehicleBodyStyle),
      vehicleVin:          nonEmpty(values.vehicleVin),
      vehicleLicensePlate: nonEmpty(values.vehicleLicensePlate),
      vehicleOdometerKm:   values.vehicleOdometerKm ? Number(values.vehicleOdometerKm) : undefined,
      externalNote:        nonEmpty(values.externalNote),
      internalNotes:       nonEmpty(values.internalNotes),
    };

    return { customerPayload, claimUpdatableFields };
  };

  // One place to record a success, so a later save can never leave a stale
  // refusal on screen next to an "Auto-saved" tick.
  const markSaved = () => {
    setAutoSaveState('saved');
    setAutoSavedAt(new Date());
    setAutoSaveError(null);
    lastToastedSaveError.current = null;
  };

  /**
   * Report a failed save with its REASON, and un-wedge the form if the reason was
   * a frozen field.
   *
   * The wedge, in full: this form auto-saves the entire claim payload. An audited
   * claim refuses a carrier or deductible change with a 409, and the refused value
   * stays sitting in the input — so the NEXT edit to any other field ships it
   * again and is refused for the same reason. The CSR ends up unable to save an
   * internal note because they once opened the carrier dropdown, with a Retry
   * button that can never succeed. On an audited claim those fields cannot
   * legitimately differ from the server, so put them back: the rest of the form
   * saves again immediately and the toast explains what was dropped. The inputs
   * are also disabled now (amountsFrozen) — this is the backstop for the claim
   * audited in another tab, or by someone else, while this form was open.
   */
  const reportSaveFailure = (err: unknown) => {
    // apiClient rejects with the parsed BODY — a plain { statusCode, error,
    // message } object, NOT an Error instance. `err instanceof Error` is false
    // for every API failure here, so it would swallow exactly the messages this
    // exists to surface. Same cast as the rest of the page.
    const apiErr = err as ApiErrorResponse | undefined;
    const message = apiErr?.message ?? 'Couldn’t save changes.';
    setAutoSaveState('error');
    setAutoSaveError(message);
    if (lastToastedSaveError.current !== message) {
      lastToastedSaveError.current = message;
      toast.error(message, { duration: 10_000 });
    }

    const claim = savedClaimRef.current;
    if (claim?.audited) {
      setValue('carrier', claim.carrier ?? '');
      setValue('deductible', claim.deductible == null ? '' : String(claim.deductible));
    }
  };

  // Persist customer + claim. `silent` is the auto-save path (no toast). The
  // claim controlNo is passed as the customer-update audit context so
  // customer-block edits surface in the View Logs timeline.
  const persist = async (values: NewClaimFormValues, silent: boolean) => {
    const { customerPayload, claimUpdatableFields } = buildPayloads(values);
    const current = savedClaimRef.current;
    if (current && current.customer.id) {
      await customersApi.update(current.customer.id, customerPayload, current.controlNo);
      const claim = await claimsApi.update(current.controlNo, claimUpdatableFields);
      savedClaimRef.current = claim; // sync BEFORE the setState commits (replay-safe)
      setSavedClaim(claim);
      // Baseline to what we SENT (not getValues() post-await) so edits typed
      // during the round-trip aren't mistaken for already-saved.
      lastSavedRef.current = JSON.stringify(values);
      markSaved();
      // Changing the carrier re-applies the pricing rule server-side (re-prices
      // the added parts unless the Work Order is already sent). Surface it so the
      // CSR knows the new rule took effect — even on an auto-save, which is
      // otherwise silent — since a carrier switch changes the numbers.
      if (current.carrier !== claim.carrier) {
        const woSent = !!(claim.workOrder?.sentByEmail || claim.workOrder?.sentByFax || claim.workOrder?.sentAt);
        if (woSent) {
          toast.warning(`Carrier changed to ${claim.carrier} — prices weren't auto-updated (Work Order already sent). Review before invoicing.`);
        } else if (current.parts.length > 0) {
          toast.success(`Prices updated to ${claim.carrier}'s pricing rule.`);
        } else {
          toast.info(`${claim.carrier} pricing rule applied.`);
        }
      } else if (!silent) {
        toast.success(`Updated — ${claim.controlNo}`);
      }
      return;
    }
    // First save — create both records.
    const customer = await customersApi.create({ shopId: values.shopId, ...customerPayload });
    const claim = await claimsApi.create({
      shopId:     values.shopId,
      customerId: customer.id,
      source:     values.source,
      // Locator snapshot — only when THIS shopId came from the nearest-first
      // picker with a computed distance (manual/full-list picks send nothing).
      shopDistanceKm:
        assignedShopInfo?.id === values.shopId && assignedShopInfo.distanceKm != null
          ? assignedShopInfo.distanceKm
          : undefined,
      ...claimUpdatableFields,
    });
    // Sync the ref BEFORE the setState commits so the coalescing replay sees the
    // claim and takes the UPDATE branch instead of creating a second one.
    savedClaimRef.current = claim;
    setSavedClaim(claim);
    lastSavedRef.current = JSON.stringify(values);
    markSaved();
    if (!silent) toast.success(`Saved — ${claim.controlNo}`);
  };

  // Manual save (footer button) — the first create, and the error-state retry.
  const onSubmit = async (values: NewClaimFormValues) => {
    if (autoSaveInFlight.current) return; // a save/create is already running
    autoSaveInFlight.current = true;
    try {
      await persist(values, false);
    } catch (err) {
      reportSaveFailure(err);
    } finally {
      autoSaveInFlight.current = false;
      if (autoSavePending.current) {
        autoSavePending.current = false;
        void runAutoSaveRef.current();
      }
    }
  };

  // Latest auto-save routine, held in a ref so the debounced watch callback
  // never runs against a stale closure. Persists only when the claim exists,
  // the form is valid, and something changed since the last save. Coalesces
  // saves that land while one is in flight.
  runAutoSaveRef.current = async () => {
    if (abandonedRef.current) return; // claim was aborted/discarded
    // Read the REF (synchronous), not savedClaim state — the replay below runs
    // before the create's setState commits, so state would still be null here.
    if (savedClaimRef.current) {
      if (!savedClaimRef.current.customer.id) return;
      if (JSON.stringify(getValues()) === lastSavedRef.current) {
        // Reverted back to the saved state — clear any stale "unsaved"/"error" pill.
        // Not markSaved(): nothing was written, so the "Auto-saved HH:MM" stamp
        // must keep pointing at the real last write.
        if (autoSaveState === 'error' || autoSaveState === 'unsaved') {
          setAutoSaveState('saved');
          setAutoSaveError(null);
          lastToastedSaveError.current = null;
        }
        return;
      }
    } else if (!saveChecklist(getValues()).every((f) => f.done)) {
      // Pre-create: only auto-create once every save-required field is present.
      return;
    }
    if (autoSaveInFlight.current) { autoSavePending.current = true; return; }
    // Claim the slot BEFORE the async validation gap so a concurrent run can't
    // slip through and double-create (two customers + two claims).
    autoSaveInFlight.current = true;
    try {
      const valid = await trigger();
      if (!valid) {
        // Don't persist invalid data — but NEVER look silently saved (that
        // would strand valid edits to other fields). Flag the field to fix.
        setAutoSaveState('unsaved');
        return;
      }
      if (savedClaimRef.current && JSON.stringify(getValues()) === lastSavedRef.current) return;
      setAutoSaveState('saving');
      await persist(getValues(), true);
    } catch (err) {
      reportSaveFailure(err);
    } finally {
      autoSaveInFlight.current = false;
      if (autoSavePending.current) {
        autoSavePending.current = false;
        void runAutoSaveRef.current();
      }
    }
  };

  // Debounced auto-save: subscribe once the claim exists; persist 1.2s after
  // the last field change.
  useEffect(() => {
    const sub = watch(() => {
      if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = window.setTimeout(() => {
        void runAutoSaveRef.current();
      }, 1200);
    });
    return () => {
      sub.unsubscribe();
      if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
    };
  }, [watch]);

  return (
    <div className="flex flex-col gap-6 pb-24">
      {/* Back link */}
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

      {/* Header — Control Number only appears once the claim has been saved.
          Pre-save it's an unassigned future value, so we hide it rather than
          show a placeholder that reads like a bug. */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {isSaved ? (
            <>
              <p className="text-sm font-medium text-muted-foreground">Claim</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
                {savedClaim!.controlNo}
              </h1>
            </>
          ) : (
            <h1 className="text-3xl font-bold tracking-tight text-foreground">New Claim</h1>
          )}
        </div>

        {/* Single status control (Akash 2026-06-26): one clickable pill, top-right
            and tab-independent — display + control in one. No inline badge, no
            separate dropdown, no status field in the form body. */}
        {isSaved && savedClaim!.status && (
          <div className="flex flex-col gap-1 sm:items-end">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Status
            </span>
            {canEditStatus ? (
              <StatusPillMenu
                status={savedClaim!.status}
                role={role}
                saving={statusSaving}
                onChange={handleStatusChange}
              />
            ) : (
              <StatusBadge status={savedClaim!.status} />
            )}
          </div>
        )}
      </header>

      {/* Sprint 2 — Audit Control. When the workshop submitted a part
          selection for review, the claim carries pendingCsrAudit=true and
          the CSR approves it from here (the live claim edit surface —
          ClaimDetailsPage is no longer routed). Approval clears the
          workshop portal's amber alert and writes claim.csr_audit_approved
          to the audit timeline. */}
      {isSaved && (
        <PendingCsrAuditBanner
          controlNo={savedClaim!.controlNo}
          pendingCsrAudit={savedClaim!.pendingCsrAudit}
          onApproved={() => {
            void claimsApi.findOne(savedClaim!.controlNo).then(setSavedClaim).catch(() => {
              // Refresh is cosmetic — the PATCH already succeeded. The
              // banner hides on next successful load.
            });
          }}
        />
      )}

      {/* Action bar */}
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setSearchOpen(true)}
          leftIcon={
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          }
        >
          Existing Client Search
        </Button>
        <Button
          variant={isSaved && sendReady ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setSendOpen(true)}
          disabled={!isSaved || !sendReady}
          title={!isSaved ? GATED_TOOLTIP : !sendReady ? 'Complete the "To send the work order" checklist first' : undefined}
          leftIcon={
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          }
        >
          Send Work Order PDF
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setLogsOpen(true)}
          disabled={!isSaved}
          title={!isSaved ? GATED_TOOLTIP : undefined}
          leftIcon={
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          }
        >
          View Logs
        </Button>
        {/*
          The documents, as icons rather than buttons (Akash 2026-08-08: "replace
          large document buttons with small document icons… allow opening
          documents directly in a new tab for viewing, printing, or downloading").

          "Print Claim" used to sit here as a fourth full-width button and was
          never really an action — it opened the work order PDF. It is the work
          order icon now, and the two invoices join it once the audit issues them.
        */}
        <DocumentIcons
          docs={savedClaim?.systemDocuments}
          controlNo={savedClaim?.controlNo ?? null}
          onPrintWorkOrder={() => void handlePrintClaim()}
          printing={printingClaim}
        />
      </div>

      {/* Tabs */}
      <Tabs<TabValue> value={tab} onValueChange={setTab}>
        <TabsList className="print:hidden">
          <TabsTrigger value="info">Claim Info</TabsTrigger>
          <TabsTrigger value="parts">Parts &amp; Invoice</TabsTrigger>
        </TabsList>

        <div className="mt-6">
          <TabsContent value="info">
            <form
              id="new-claim-form"
              onSubmit={handleSubmit(onSubmit)}
              className="flex flex-col gap-6"
              noValidate
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-border bg-background p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">To save this claim</h3>
                      <span className="shrink-0 text-xs font-medium text-muted-foreground">{saveDone} of {saveItems.length} done</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">The minimum to keep the record.</p>
                    <ul className="mt-3 space-y-1.5">
                      {saveItems.map((f) => (
                        <li key={f.label} className="flex items-center gap-2 text-sm">
                          <span className={`flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] leading-none ${f.done ? 'bg-emerald-500 text-white' : 'border border-border'}`}>
                            {f.done ? '✓' : ''}
                          </span>
                          <span className={f.done ? 'text-muted-foreground line-through' : 'text-foreground'}>{f.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {isSaved && (
                  <div className="rounded-lg border border-border bg-background p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">To send the work order</h3>
                      <span className="shrink-0 text-xs font-medium text-muted-foreground">{sendDone} of {sendItems.length}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">Send Work Order stays disabled until these are complete.</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {sendItems.map((f) => (
                        <span key={f.label} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${f.done ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                          {f.label}{f.done ? ' ✓' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                  )}
                </div>
              <ClaimInformationSection
                controlNo={savedClaim?.controlNo}
                register={register}
                trigger={trigger}
                watch={watch}
                errors={errors}
                control={control}
                lockCreationFields={isSaved}
                amountsFrozen={Boolean(savedClaim?.audited)}
                carriers={carriers}
                carrierState={carrierState}
                onReloadCarriers={reloadCarriers}
              />
              <CustomerInformationSection
                register={register}
                errors={errors}
                control={control}
                setValue={setValue}
                customerCountry={watchedCountry as CountryCode | ''}
              />
              {/* Shop AFTER Customer Information — the locator anchors on the
                  customer's location, so location must be captured first. */}
              <WorkshopSection
                register={register}
                errors={errors}
                customerLocation={customerLocation}
                assignedShop={assignedShopInfo}
                searching={pickerSearching}
                locked={isSaved}
                staleDistance={staleDistance}
                onFindShops={() => void runNearbySearch(pickerRadius)}
                onOpenFullList={openFullList}
              />
              <VehicleInformationSection
                register={register}
                errors={errors}
                watch={watch}
                setValue={setValue}
              />
              <WorkOrderNotesSection
                register={register}
                errors={errors}
                externalNoteWords={externalNoteWords}
                internalNotesWords={internalNotesWords}
              />
            </form>
          </TabsContent>

          <TabsContent value="parts">
            <div className="flex flex-col gap-6">
              {/* Top-of-tab completion nudge — surfaces the required shop
                  invoice / calibration report the moment the CSR opens this
                  tab, with a jump to the upload card below. Keeps a mandatory
                  action in view instead of hiding it behind a separate tab. */}
              {(docStatus.needsInvoice || docStatus.needsCalibration) && (
                <div className="flex items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-3">
                  <p className="text-sm text-blue-900">
                    <span className="font-semibold">Before this claim is complete:</span>{' '}
                    {[
                      docStatus.needsInvoice && 'shop invoice not uploaded',
                      docStatus.needsCalibration && 'calibration report required',
                    ].filter(Boolean).join(' · ')}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      document
                        .getElementById('claim-documents')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="shrink-0 rounded-md border border-blue-300 bg-background px-3 py-1.5 text-sm font-medium text-blue-900 hover:bg-blue-100"
                  >
                    Go to upload
                  </button>
                </div>
              )}
              <PartsAndInvoiceTab
                audited={savedClaim?.audited ?? null}
                hasShopInvoiceDoc={docStatus.hasShopInvoiceCopy}
                canUnaudit={role === 'MANAGER' || role === 'ADMIN'}
                onGoToDocuments={() => {
                  document.getElementById('claim-documents')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                claimIdOrRef={savedClaim?.controlNo ?? null}
                isClaimSaved={isSaved}
                carrierValue={savedClaim?.carrier ?? ''}
                workshopValue={savedClaim?.workshopName ?? ''}
                vehicleYear={savedClaim?.vehicle.year ?? null}
                vehicleMake={savedClaim?.vehicle.make ?? ''}
                vehicleModel={savedClaim?.vehicle.model ?? ''}
                vehicleBodyStyle={savedClaim?.vehicle.bodyStyle ?? ''}
                deductible={savedClaim?.deductible ?? null}
                onItemsChanged={async () => {
                  if (savedClaim?.controlNo) {
                    const fresh = await claimsApi.findOne(savedClaim.controlNo);
                    setSavedClaim(fresh);
                  }
                }}
                parts={savedClaim?.parts ?? []}
                labour={savedClaim?.labour ?? []}
              />
              {/* Workshop emails the invoice → CSR uploads + tags it here.
                  Calibration row appears only when the claim has a cal line.
                  Keyed on the claim so a claim switch remounts it (no stale
                  documents from a previously-viewed claim). scroll-mt clears
                  the sticky action bar when the nudge jumps here. */}
              <div id="claim-documents" className="scroll-mt-6">
                <DocumentsSection
                  key={savedClaim?.controlNo ?? 'unsaved'}
                  claimIdOrRef={savedClaim?.controlNo ?? null}
                  isClaimSaved={isSaved}
                  parts={savedClaim?.parts ?? []}
                  onSummaryChange={handleDocSummary}
                />
              </div>
            </div>
          </TabsContent>
        </div>
      </Tabs>

      {/* Sticky footer */}
      <FormFooter
        onCancel={handleCancel}
        onRetry={() => {
          void runAutoSaveRef.current();
        }}
        isSubmitting={isSubmitting}
        isSaved={isSaved}
        autoSaveState={autoSaveState}
        autoSavedAt={autoSavedAt}
        autoSaveError={autoSaveError}
      />

      <ClaimLogsModal
        isOpen={logsOpen}
        onClose={() => setLogsOpen(false)}
        controlNo={savedClaim?.controlNo}
      />

      <ExistingClientSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={(source: ClaimSummary) => {
          setSearchOpen(false);
          copyBlocks.openWith(source);
        }}
      />

      <CopyBlocksModal
        copyBlocks={copyBlocks}
        targetControlNo={savedClaim?.controlNo}
      />

      <AbortClaimModal
        isOpen={abortOpen}
        onClose={() => setAbortOpen(false)}
        onConfirm={handleAbortConfirm}
      />

      {pickerOpen && (
        <ShopPickerModal
          anchorAddress={pickerResult?.anchor ?? customerLocation ?? ''}
          shops={pickerPlainList ? fullListShops : nearbyPickerShops}
          radiusKm={pickerRadius}
          nearestBeyondKm={pickerResult?.nearestBeyondKm ?? null}
          searchError={pickerPlainList ? null : pickerError}
          plainList={pickerPlainList}
          loading={pickerSearching}
          onRadiusChange={pickerPlainList ? undefined : (km) => void runNearbySearch(km)}
          onAssign={handleAssignShop}
          onClose={() => setPickerOpen(false)}
          // "Change" / "Edit address & retry" → back to the form to fix the
          // customer's location (the anchor lives there, not in the modal).
          onChangeAddress={() => setPickerOpen(false)}
          onOpenFullList={openFullList}
          onShowNearestBeyond={() => {
            const beyond = pickerResult?.nearestBeyondKm;
            if (beyond != null) void runNearbySearch(Math.ceil(beyond + 1));
          }}
        />
      )}

      {savedClaim && (
        <SendWorkOrderModal
          isOpen={sendOpen}
          onClose={() => setSendOpen(false)}
          claim={savedClaim}
          // Prefill the WO recipient with the selected shop's email (if on file).
          defaultEmail={shops.find((s) => s.id === savedClaim.shopId)?.email ?? ''}
          onSendComplete={() => {
            /*
             * RE-READ UNTIL THE FLAG LANDS, rather than once immediately.
             *
             * The send no longer waits for the mail server, so the 204 arrives BEFORE the backend
             * has written workOrderSentByEmail — it writes that only once SMTP accepts. A single
             * immediate refetch therefore stored a claim that still said "not sent", and the modal
             * then showed a red "The work order hasn't been sent yet" after a send that had
             * actually succeeded — with nothing stopping the CSR sending a second one.
             *
             * So: poll briefly for the flag, and stop as soon as it appears. Bounded at ~10s and
             * it gives up quietly, because a slow or failed send is not something to spin on
             * forever — the audit log carries that outcome either way.
             */
            let attempts = 0;
            const poll = () => {
              attempts += 1;
              void claimsApi.findOne(savedClaim.controlNo)
                .then((fresh) => {
                  setSavedClaim(fresh);
                  if (fresh.workOrder?.sentByEmail) {
                    /*
                     * CONFIRM it. The modal's toast says "Sending", which is all a 200 can honestly
                     * claim now that the request returns before the mail server answers — but on its
                     * own that left the CSR with no confirmation at all. The old synchronous flow gave
                     * her a definite "sent" or a definite error; making the send async removed that
                     * and this is what puts it back, at the point we actually know.
                     */
                    toast.success(
                      `Work order sent to ${fresh.workOrder.sentToEmail ?? 'the shop'}`,
                      // Same id as the modal's "Sending…" toast, so this REPLACES it rather than
                      // stacking a second notification for one action.
                      { id: workOrderToastId(savedClaim.controlNo) },
                    );
                    return;
                  }
                  if (attempts < 10) { window.setTimeout(poll, 1000); return; }
                  /*
                   * Gave up without ever seeing the flag. Either the send is unusually slow or it
                   * failed — and the failure arrives after the response, so it CANNOT be thrown at
                   * her. Saying nothing here would be the silent failure this whole design is
                   * supposed to avoid, so point her at where the answer actually is.
                   */
                  toast.warning(
                    'Still sending — no confirmation yet. Check View Logs on this claim for the outcome.',
                    { id: workOrderToastId(savedClaim.controlNo) },
                  );
                })
                .catch(() => {
                  // Non-fatal — the modal's toast already covered the request itself.
                });
            };
            poll();
          }}
        />
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// Sections
// ───────────────────────────────────────────────────────────

/** Single status control for the claim header: a clickable status pill that
 *  opens the status menu (display + control in one). Replaces the old inline
 *  badge + separate dropdown + form-body status field. */
function StatusPillMenu({
  status,
  role,
  saving,
  onChange,
}: {
  status:   ClaimDetail['status'];
  role:     string | null;
  saving:   boolean;
  onChange: (next: ClaimDetail['status']) => void;
}) {
  // Offer only LEGAL next moves for this status + role (mirrors the backend
  // guard). No legal move — e.g. Exported is terminal, or a CSR on an Invoiced
  // claim — renders a read-only badge instead of an empty menu.
  const options = allowedNextStatuses(status, role);
  if (options.length === 0) {
    return <StatusBadge status={status} />;
  }
  return (
    <Dropdown
      align="right"
      panelClassName="w-52"
      trigger={({ toggle, isOpen }) => (
        <button
          type="button"
          onClick={toggle}
          disabled={saving}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label="Change claim status"
          className="inline-flex items-center gap-1.5 rounded-full focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60"
        >
          <StatusBadge status={status} />
          <svg className="size-4 text-muted-foreground" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 011.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <>
          {options.map((s) => (
            <DropdownItem key={s} onClick={() => { close(); onChange(s); }}>
              <StatusBadge status={s} />
            </DropdownItem>
          ))}
        </>
      )}
    </Dropdown>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg bg-secondary p-6">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {description && (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      )}
      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
        {children}
      </div>
    </section>
  );
}

/** A labelled sub-group inside a Section's grid — spans the full width and lays
 *  its own fields out in the same 3-column grid, so a section reads as grouped
 *  by meaning (Parties / Policy / Dates / Loss) instead of a flat field wall. */
function FieldGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="md:col-span-3">
      {label && <p className="mb-3 text-sm font-medium text-muted-foreground">{label}</p>}
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
        {children}
      </div>
    </div>
  );
}

interface RegisterProps {
  register: UseFormRegister<NewClaimFormValues>;
  errors: FieldErrors<NewClaimFormValues>;
}

export function ClaimInformationSection({
  controlNo,
  register,
  trigger,
  watch,
  errors,
  control,
  lockCreationFields,
  amountsFrozen = false,
  carriers = [],
  carrierState = 'ready',
  onReloadCarriers = () => {},
}: RegisterProps & {
  trigger:            UseFormTrigger<NewClaimFormValues>;
  watch:              UseFormWatch<NewClaimFormValues>;
  controlNo:          string | undefined;
  /** Form control — needed for the Controller-wrapped DatePicker fields. */
  control:            Control<NewClaimFormValues>;
  /** When true (edit mode) the Source select becomes read-only and Carrier
   *  loses autoFocus — Source is creation-only on the BE (UpdateClaimDto
   *  rejects it) so the UI must prevent edits to keep state honest. (The
   *  Workshop/Shop field, also creation-only, now lives in WorkshopSection.) */
  lockCreationFields: boolean;
  /**
   * The claim has been audited, so the money is frozen server-side: PATCH /claims
   * refuses a change to carrier, deductible or status (audit-freeze.ts,
   * FROZEN_CLAIM_FIELDS). Read-only rather than "let them try", for a reason
   * beyond politeness: this form AUTO-SAVES the whole payload, so one refused
   * carrier change WEDGES it — the rejected value stays in the input, every later
   * edit ships it again, and the CSR loses the ability to save an internal note
   * because they once touched the carrier. Optional so the field-level tests that
   * render this section keep compiling.
   */
  amountsFrozen?: boolean;
  /** Active carriers from the Insurer table. Defaulted so the field-level tests
   *  that render this section keep compiling and simply show an empty list. */
  carriers?: SelectableCarrier[];
  carrierState?: 'loading' | 'ready' | 'error';
  onReloadCarriers?: () => void;
}) {
  // The claim's saved carrier, so a value not in the list is still offered rather
  // than silently blanked (see the option below).
  const carrierValue = watch('carrier');
  const frozenHint =
    'This claim has been audited — this figure is locked. ' +
    'A manager can un-audit the claim if it needs to change.';
  // Soft, non-blocking per-carrier format check (Maheshwar's carrier regexes,
  // 2026-07). Each insurer issues policy numbers in its own shape, so the number
  // is validated against the SELECTED carrier. This must NEVER block save —
  // policyNumber is a send-tier field, so the claim stays saveable while the
  // number is blank or being corrected. A mismatch is surfaced inline so the CSR
  // catches a wrong carrier / mistyped number early (the root cause of wrong
  // rates → credit + rebuild). Unknown carriers are left unchecked.
  const policyStatus = checkPolicyNumber(watch('carrier'), watch('policyNumber'));
  const policyFormatWarning = policyStatus.ok ? null : policyStatus.message;
  // Soft advisory: is the loss date inside the policy's coverage window? Same
  // send-tier rule as the policy-number check — flags a likely wrong period or
  // carrier inline (loss before the effective date / after the expiry date),
  // never blocks save. Blank dates are ignored (still being entered).
  const policyDateStatus = checkPolicyDates(
    watch('effectiveDate'),
    watch('expiryDate'),
    watch('lossDate'),
  );
  const policyDateWarning = policyDateStatus.ok ? null : policyDateStatus.message;
  return (
    <Section
      title="Claim Information"
      description="Insurer, policy, and loss details for this claim."
    >
      {/* Control Number is BE-generated on save — render only when it exists
          so a draft form doesn't show a placeholder that looks like a bug. */}
      {controlNo && <ReadOnlyField label="Control Number" value={controlNo} />}

      {/* Says WHY the two fields below are greyed out. A disabled input with the
          explanation hidden in a hover tooltip reads as a broken form — the same
          reason the shop-invoice gate is a modal and not a dead button. */}
      {amountsFrozen && (
        <p
          data-testid="claim-frozen-notice"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          This claim has been audited — the carrier and deductible are locked. A
          manager can un-audit it from the Parts &amp; Invoice tab if they need to change.
        </p>
      )}

      <FieldGroup>
        <Select
          label="Source"
          required
          disabled={lockCreationFields}
          title={lockCreationFields ? 'Source is set at claim creation and cannot be changed.' : undefined}
          {...register('source')}
        >
          <option value="CSR">CSR</option>
          <option value="CUSTOMER">Customer</option>
          <option value="WORKSHOP">Workshop</option>
          <option value="API">API</option>
        </Select>
        <div className="flex flex-col gap-1">
          <Select
            label="Carrier/Insurance Company"
            required
            autoFocus={!lockCreationFields}
            // Disabled while loading as well as when frozen: an empty list that
            // looks pickable is how a CSR concludes there are no carriers.
            disabled={amountsFrozen || carrierState === 'loading'}
            title={amountsFrozen ? frozenHint : undefined}
            error={errors.carrier?.message}
            {...register('carrier', { required: 'Carrier is required' })}
          >
            <option value="">
              {carrierState === 'loading' ? 'Loading carriers…'
                : carrierState === 'error' ? 'Carriers unavailable'
                : 'Select carrier...'}
            </option>
            {/*
              The claim's SAVED carrier is always offered, even if it is not in the
              list — a carrier since deactivated, or one from before this list was
              table-driven. Without this, opening such a claim would silently blank
              its carrier and the next auto-save would wipe a real value.
            */}
            {carrierValue && !carriers.some((c) => c.name === carrierValue) && (
              <option value={carrierValue}>{carrierValue}</option>
            )}
            {carriers.map((c) => (
              <option key={c.code} value={c.name}>
                {c.name}
              </option>
            ))}
          </Select>
          {carrierState === 'error' && (
            <p className="text-sm text-destructive">
              Could not load the carrier list.{' '}
              <button
                type="button"
                onClick={onReloadCarriers}
                className="font-semibold underline underline-offset-2"
              >
                Retry
              </button>
            </p>
          )}
        </div>
      </FieldGroup>

      <FieldGroup label="Policy & coverage">
        {/* Claim Number is assigned by the insurer after submission — the CSR
            doesn't have it at creation, so the input is hidden here. The field,
            its default, edit-load and payload mapping stay, so a claim number
            added later is preserved. Re-enable if the workflow changes. */}
        {/* <Input
          label="Claim Number"
          placeholder="CLM-2024-12345"
          {...register('claimNumber')}
        /> */}
        <div className="flex flex-col gap-1">
          <Input
            label="Policy Number"
            placeholder="POL-2024-12345"
            {...register('policyNumber')}
          />
          {policyFormatWarning && (
            <p className="text-sm text-amber-600">{policyFormatWarning}</p>
          )}
        </div>
        <Select label="Windshield on Policy?" {...register('windshieldOnPolicy')}>
          <option value="">Select...</option>
          <option value="YES">Yes</option>
          <option value="NO">No</option>
        </Select>
        <Select
          label="Replacement Cost?"
          required
          error={errors.replacementCost?.message}
          {...register('replacementCost', { required: 'Replacement Cost is required' })}
        >
          <option value="">Select...</option>
          <option value="YES">Yes</option>
          <option value="NO">No</option>
        </Select>
        <Input
          label="Deductible"
          type="number"
          placeholder="500"
          leftIcon={<span className="text-muted-foreground">$</span>}
          disabled={amountsFrozen}
          title={amountsFrozen ? frozenHint : undefined}
          error={errors.deductible?.message}
          {...register('deductible', {
            min: { value: 0, message: 'Deductible must be 0 or greater' },
            max: { value: 9999, message: 'Deductible cannot exceed 9,999' },
            // Validate on blur so an out-of-range value errors the moment the CSR
            // leaves the field — even if deductible is filled before the required
            // fields (which otherwise gate validation via the autosave cycle).
            onBlur: () => { void trigger('deductible'); },
          })}
        />
      </FieldGroup>

      <FieldGroup label="Policy & loss dates">
        <Controller
          control={control}
          name="effectiveDate"
          render={({ field, fieldState }) => (
            <DatePicker
              label="Effective Date"
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="expiryDate"
          rules={{
            validate: (value) =>
              !value || value >= getTodayString() || 'Expiry Date must be today or later',
          }}
          render={({ field, fieldState }) => (
            <DatePicker
              label="Expiry Date"
              value={field.value}
              onChange={field.onChange}
              min={getTodayString()}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="lossDate"
          rules={{
            required: 'Loss date is required',
            validate: (value) =>
              !value || value <= getTodayString() || 'Loss Date cannot be in the future',
          }}
          render={({ field, fieldState }) => (
            <DatePicker
              label="Loss Date"
              required
              value={field.value}
              onChange={field.onChange}
              max={getTodayString()}
              error={fieldState.error?.message}
            />
          )}
        />
        {/* Soft coverage-window advisory — spans the row below the date pickers.
            Never blocks; mirrors the policy-number hint. */}
        {policyDateWarning && (
          <p className="text-sm text-amber-600 md:col-span-3">{policyDateWarning}</p>
        )}
      </FieldGroup>

      <FieldGroup label="Loss details">
        <Select label="Cause of Claim" {...register('causeOfClaim')}>
          <option value="">Select cause...</option>
          {CAUSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <div className="md:col-span-3">
          <Textarea
            label="Claim Description"
            placeholder="Describe the damage and incident..."
            rows={4}
            {...register('description')}
          />
        </div>
      </FieldGroup>
    </Section>
  );
}

/** The Shop field — the locator (Sprint 5). Sits BELOW Customer Information:
 *  the nearest-first search anchors on the customer's location, so location is
 *  captured first. "Find nearby shops" is gated on a geocodable location
 *  (postal OR city + province); the always-enabled "pick from the full list"
 *  escape keeps shopId reachable WITHOUT a location, because shopId is a
 *  SAVE-tier requirement while the customer address is SEND-tier — gating the
 *  only shop path on location would silently make location save-required
 *  (the 2026-07-09 finding; TODO(product): Akash/Julie may tighten this).
 *  shopId stays creation-only (UpdateClaimDto rejects it), so edit mode
 *  renders the assignment read-only. */
export function WorkshopSection({
  register,
  errors,
  customerLocation,
  assignedShop,
  searching,
  locked,
  staleDistance,
  onFindShops,
  onOpenFullList,
}: RegisterProps & {
  customerLocation: string | null;
  assignedShop:     AssignedShop | null;
  searching:        boolean;
  /** Edit mode — the shop is creation-only on the BE, render read-only. */
  locked:           boolean;
  /** Customer location changed after the distance was measured. */
  staleDistance:    boolean;
  onFindShops:      () => void;
  onOpenFullList:   () => void;
}) {
  return (
    <Section
      title="Workshop / Shop"
      description={
        locked
          ? 'The shop assigned to this claim (set at creation and not editable).'
          : 'Assigned from the shop network near the customer — uses the customer location entered above.'
      }
    >
      <div className="md:col-span-2">
        <ShopLocatorField
          customerLocation={customerLocation}
          assignedShop={assignedShop}
          searching={searching}
          locked={locked}
          onFindShops={onFindShops}
          onOpenFullList={onOpenFullList}
        />
        {/* shopId lives in the form via this hidden registered input; the
            picker assigns it with setValue({ shouldValidate }) so the required
            rule still gates the save checklist. */}
        <input type="hidden" {...register('shopId', { required: 'Workshop/Shop is required' })} />
        {errors.shopId && (
          <p className="mt-1.5 text-xs font-medium text-destructive">{errors.shopId.message}</p>
        )}
        {staleDistance && !locked && (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
            The customer’s location changed after this shop was assigned — the distance shown was
            measured at assignment. Use “Change shop” to re-check.
          </p>
        )}
      </div>
    </Section>
  );
}

function CustomerInformationSection({
  register,
  errors,
  control,
  setValue,
  customerCountry,
}: RegisterProps & {
  /** Form control — needed for the Controller-wrapped Phone + Address fields. */
  control: Control<NewClaimFormValues>;
  /** Lets the Address autocomplete fill city/province/postal/country on select. */
  setValue: UseFormSetValue<NewClaimFormValues>;
  /** Watched value of customerCountry — drives the dynamic Province/State
   *  option list, the Postal Code label, and the Postal Code regex. */
  customerCountry: CountryCode | '';
}) {
  // Derived per-country lookups. When customerCountry is '' we fall back to
  // a permissive postal regex and a generic label so legacy claims with no
  // country don't trip validation.
  const provinces = customerCountry ? PROVINCES_STATES[customerCountry] : [];
  const postalConfig = customerCountry ? POSTAL_CODE_REGEX[customerCountry] : null;
  const postalLabelText = postalCodeLabel(customerCountry);

  return (
    <Section
      title="Customer Information"
      description="Who the vehicle belongs to. Use Existing Client Search above to autofill a returning customer."
    >
      <Input
        label="First Name"
        required
        error={errors.customerFirstName?.message}
        {...register('customerFirstName', { required: 'First name is required' })}
      />
      <Input
        label="Last Name"
        required
        error={errors.customerLastName?.message}
        {...register('customerLastName', { required: 'Last name is required' })}
      />
      <Controller
        control={control}
        name="customerAddress"
        render={({ field }) => (
          <AddressAutocomplete
            label="Address"
            placeholder="Start typing the street address…"
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={errors.customerAddress?.message}
            onResolved={(a) => {
              field.onChange(a.streetAddress);
              // Only adopt country/city/province/postal for a country we support
              // (autocomplete is already CA/US/AU-restricted server-side; this
              // guards the edge so a foreign pick can't overwrite the rest).
              if (a.country !== 'CA' && a.country !== 'US' && a.country !== 'AU') return;
              setValue('customerCountry', a.country, { shouldDirty: true });
              setValue('customerCity', a.city, { shouldDirty: true });
              setValue('customerPostalCode', a.postalCode, { shouldDirty: true });
              // Normalize the province to a real option code. Google may return
              // the code ('QC') or a localized full name ('Québec', 'Queensland');
              // resolveProvinceStateCode matches either, ignoring case and accents,
              // and returns '' when there's no match so we don't store an
              // unselectable value the clear-effect would wipe.
              setValue(
                'customerProvinceState',
                resolveProvinceStateCode(a.country, a.provinceState),
                { shouldDirty: true },
              );
            }}
          />
        )}
      />
      <Input label="City" placeholder="City" {...register('customerCity')} />

      <Select
        label="Country"
        {...register('customerCountry')}
      >
        <option value="">Select country…</option>
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </Select>
      {/* Controlled (not register) on purpose: the option list is derived from
          customerCountry, so on a cross-country address pick the new country's
          options aren't in the DOM yet when setValue runs. An uncontrolled
          <select> silently drops a value with no matching <option>; a controlled
          one re-applies field.value once the options render, so the province
          selects correctly. */}
      <Controller
        control={control}
        name="customerProvinceState"
        render={({ field }) => (
          <Select
            label="Province/State"
            disabled={!customerCountry}
            title={!customerCountry ? 'Choose a country first.' : undefined}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
          >
            <option value="">
              {customerCountry ? 'Select province/state…' : 'Choose a country first'}
            </option>
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      />
      <Input
        label={postalLabelText}
        placeholder={postalConfig ? postalConfig.example : 'Postal/ZIP code'}
        error={errors.customerPostalCode?.message}
        {...register('customerPostalCode', postalConfig ? {
          pattern: {
            value: postalConfig.pattern,
            message: `Enter a valid ${postalLabelText.toLowerCase()} (e.g. ${postalConfig.example})`,
          },
        } : {})}
      />

      <Input
        label="Email"
        type="email"
        placeholder="email@example.com"
        error={errors.customerEmail?.message}
        {...register('customerEmail', {
          pattern: {
            value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
            message: 'Enter a valid email address',
          },
        })}
      />
      <Controller
        control={control}
        name="customerPhone"
        rules={{
          validate: (value) =>
            isPhoneComplete(value) || 'Enter a 10-digit phone number',
        }}
        render={({ field, fieldState }) => (
          <PhoneInput
            label="Phone"
            value={field.value}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
    </Section>
  );
}

/**
 * Vehicle Information — GB-style searchable comboboxes fed by the NAGS
 * cascade (year → makes → models → body styles), plus a VIN fast-path that
 * decodes via the external Sednove service and fills the whole cascade in
 * one click.
 *
 * Free text remains allowed in every combobox (the claim stores plain
 * strings, and edit-mode claims may carry values that pre-date the
 * dropdowns) — but selecting from the list captures the catalog id, which
 * keys the next cascade level and guarantees the parts lookup later
 * resolves exactly instead of fuzzy-matching.
 */
function VehicleInformationSection({
  register,
  errors,
  watch,
  setValue,
}: RegisterProps & {
  watch:    UseFormWatch<NewClaimFormValues>;
  setValue: UseFormSetValue<NewClaimFormValues>;
}) {
  const yearText  = watch('vehicleYear');
  const makeText  = watch('vehicleMake');
  const modelText = watch('vehicleModel');
  const bodyText  = watch('vehicleBodyStyle');
  const vinText   = watch('vehicleVin');

  const year      = Number(yearText);
  const yearValid =
    Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear() + 1;
  // Cascade gating keys off the prior field's TEXT (not the captured catalog
  // id) so edit-mode claims — which carry make/model strings but no id — and
  // manual free-text entry both keep their downstream fields usable.
  const hasMake  = (makeText  ?? '').trim() !== '';
  const hasModel = (modelText ?? '').trim() !== '';
  const hasBody  = (bodyText  ?? '').trim() !== '';

  // Catalog ids captured on list-selection — they key the next cascade
  // level. Typing free text clears them (we no longer know the id).
  const [makeId,  setMakeId]  = useState<number | null>(null);
  const [modelId, setModelId] = useState<number | null>(null);
  // After a VIN no-match, holds the decoded make name to auto-select once the
  // year's makes finish loading (so the cascade doesn't dead-end on "pick a make").
  const [pendingMakeName, setPendingMakeName] = useState<string | null>(null);

  const [makes,      setMakes]      = useState<VehicleLookupItem[]>([]);
  const [models,     setModels]     = useState<VehicleLookupItem[]>([]);
  const [bodyStyles, setBodyStyles] = useState<VehicleLookupItem[]>([]);
  // Set when a VIN lookup matched make/model but the body style is ambiguous:
  // candidate options are loaded and the CSR must pick one. Drives the Body
  // Style field's attention ring + option-listing placeholder. Reset on every
  // subsequent lookup; auto-suppressed once a body is chosen or options clear.
  const [bodyPickPending, setBodyPickPending] = useState(false);
  const [makesLoading,  setMakesLoading]  = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [stylesLoading, setStylesLoading] = useState(false);
  const [vinLoading,    setVinLoading]    = useState(false);
  // The VIN we've already auto-looked-up, so a complete VIN fires the lookup
  // once — not on every keystroke / re-render.
  const autoVinRef = useRef('');
  // Distinguish a failed lookup (NAGS proxy 5xx / nags-api unreachable) from a
  // genuinely empty catalog result. Without this the combobox shows "No makes
  // for this year" on an outage, which reads as a data problem and hides that
  // the lookup service is simply down.
  const [makesError,  setMakesError]  = useState(false);
  const [modelsError, setModelsError] = useState(false);
  const [stylesError, setStylesError] = useState(false);

  // Makes refresh whenever the year becomes valid / changes.
  useEffect(() => {
    if (!yearValid) {
      setMakes([]);
      setMakesError(false);
      return;
    }
    let aborted = false;
    setMakesLoading(true);
    setMakesError(false);
    vehiclesApi
      .makes(year)
      .then((rows) => { if (!aborted) setMakes(rows); })
      .catch(() => { if (!aborted) { setMakes([]); setMakesError(true); } })
      .finally(() => { if (!aborted) setMakesLoading(false); });
    return () => { aborted = true; };
  }, [year, yearValid]);

  // After a VIN no-match, auto-select the decoded make once the year's makes
  // have loaded — so the model/body cascade is ready without the CSR re-picking
  // the make. Best-effort, one attempt; yields to a manual make selection.
  useEffect(() => {
    if (!pendingMakeName) return;
    if (makeId != null) { setPendingMakeName(null); return; } // CSR picked → don't override
    if (makesLoading || makes.length === 0) return;           // wait for makes to load
    const target = pendingMakeName.trim().toLowerCase();
    const m = makes.find((x) => String(x.label).trim().toLowerCase() === target);
    setPendingMakeName(null); // one attempt, matched or not
    if (m && yearValid) {
      const mid = Number(m.id);
      setMakeId(mid);
      void loadModels(year, mid);
    }
    // loadModels is behaviorally stable; omitted from deps to avoid churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingMakeName, makeId, makes, makesLoading, year, yearValid]);

  async function loadModels(forYear: number, forMakeId: number) {
    setModelsLoading(true);
    setModelsError(false);
    try {
      setModels(await vehiclesApi.models(forYear, forMakeId));
    } catch {
      setModels([]);
      setModelsError(true);
    } finally {
      setModelsLoading(false);
    }
  }

  async function loadBodyStyles(forYear: number, forModelId: number) {
    setStylesLoading(true);
    setStylesError(false);
    try {
      setBodyStyles(await vehiclesApi.bodyStyles(forYear, forModelId));
    } catch {
      setBodyStyles([]);
      setStylesError(true);
    } finally {
      setStylesLoading(false);
    }
  }

  async function handleVinLookup() {
    const vin = (vinText ?? '').trim().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      toast.error('Enter a valid 17-character VIN first');
      return;
    }
    // Mark this VIN handled so the auto-decode effect (and a racing debounce
    // timer) won't fire a second concurrent lookup for it.
    autoVinRef.current = vin;
    setVinLoading(true);
    try {
      const res = await vehiclesApi.vinLookup(vin);
      if (res.matched) {
        const m = res.matched;
        const matchedYear = res.decoded?.year ?? year;
        setValue('vehicleYear',      String(matchedYear), { shouldDirty: true });
        setValue('vehicleMake',      m.makeName,          { shouldDirty: true });
        setValue('vehicleModel',     m.modelName,         { shouldDirty: true });
        setValue('vehicleBodyStyle', m.bodyStyleName,     { shouldDirty: true });
        setMakeId(m.makeId);
        setModelId(m.modelId);
        // Populate the dependent lists so the dropdowns are ready if the
        // CSR wants to tweak the match.
        void loadModels(matchedYear, m.makeId);
        void loadBodyStyles(matchedYear, m.modelId);
        setBodyPickPending(false);
        toast.success(
          `Vehicle auto-filled from VIN: ${matchedYear} ${m.makeName} ${m.modelName}, ${m.bodyStyleName} — no further vehicle details needed.`,
        );
      } else if (res.suggestion) {
        // Partial match — make + model resolved in NAGS, only the body
        // style is ambiguous (trucks: decoded "Pickup" vs NAGS cab-style
        // names). Lock in make/model WITH catalog ids and open the body
        // style choice. One step better than a free-text fallback.
        const s = res.suggestion;
        const matchedYear = res.decoded?.year ?? year;
        setValue('vehicleYear',  String(matchedYear), { shouldDirty: true });
        setValue('vehicleMake',  s.makeName,          { shouldDirty: true });
        setValue('vehicleModel', s.modelName,         { shouldDirty: true });
        setValue('vehicleBodyStyle', '',              { shouldDirty: true });
        setMakeId(s.makeId);
        setModelId(s.modelId);
        setBodyStyles(s.bodyStyles);
        setBodyPickPending(true);
        void loadModels(matchedYear, s.makeId);
        toast.info(
          `Matched ${matchedYear} ${s.makeName} ${s.modelName} from VIN — one step left: choose the Body Style below (${s.bodyStyles.length} options).`,
          { duration: 8000 },
        );
      } else if (res.decoded) {
        // Decoded but no NAGS match — fill what we know as free text and
        // let the CSR finish via the cascade dropdowns.
        setValue('vehicleYear', String(res.decoded.year), { shouldDirty: true });
        setValue('vehicleMake',  res.decoded.make,        { shouldDirty: true });
        setValue('vehicleModel', res.decoded.model,       { shouldDirty: true });
        setMakeId(null);
        setModelId(null);
        // No NAGS match → clear any stale MODEL + body options left from a prior
        // VIN (else the previous make's models linger under the new make — e.g.
        // Ram's models showing under Ford) and drop the suggestion state; the
        // CSR picks fresh from the lists.
        setValue('vehicleBodyStyle', '', { shouldDirty: true });
        setModels([]);
        setBodyStyles([]);
        setBodyPickPending(false);
        // Ask the effect below to auto-select the decoded make once the year's
        // makes load, so the CSR doesn't have to re-pick it to open the cascade.
        setPendingMakeName(res.decoded.make);
        toast.warning(
          'This VIN did not match the catalog — choose Make, Model, and Body Style from the lists below.',
        );
      } else {
        toast.error('VIN decode returned no vehicle');
      }
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'VIN lookup failed. Please try again.');
    } finally {
      setVinLoading(false);
    }
  }

  // Auto-run the VIN lookup once a complete, valid VIN is present (pasted or
  // typed) — no "Look up VIN" click needed. Fires once per VIN, never while a
  // lookup is already in flight.
  useEffect(() => {
    const vin = (vinText ?? '').trim().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return;
    if (vin === autoVinRef.current || vinLoading) return;
    // Don't re-decode a vehicle that's already resolved (Akash: a pre-filled
    // VIN on an edit-mode load / form refresh must NOT re-run the lookup). Only
    // a fresh VIN on an unresolved vehicle auto-decodes; otherwise the manual
    // "Look up VIN" button is still there to force it.
    if ((makeText ?? '').trim() !== '') {
      autoVinRef.current = vin; // treat the loaded VIN as already handled
      return;
    }
    const t = window.setTimeout(() => {
      // Re-check at fire time: a manual "Look up VIN" click during the debounce
      // sets autoVinRef synchronously, so this guard skips the duplicate lookup.
      if (vin === autoVinRef.current) return;
      void handleVinLookup();
    }, 600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vinText, vinLoading, makeText]);

  return (
    <Section
      title="Vehicle Information"
      description="Paste the VIN to auto-fill the car, or enter the details manually."
    >
      <div className="flex flex-col gap-1.5">
        <Input
          label="VIN"
          placeholder="1HGBH41JXMN109186"
          helperText="Fastest way to fill the vehicle — paste it and we'll look it up."
          error={errors.vehicleVin?.message}
          {...register('vehicleVin', {
            // Real VINs are 17 chars and never use I / O / Q (to avoid
            // confusion with 1 / 0). Strict regex catches typos a length-only
            // check would miss.
            pattern: {
              value: /^[A-HJ-NPR-Z0-9]{17}$/i,
              message: 'VIN must be 17 characters, excluding I, O, Q',
            },
          })}
        />
        {/* GB-style VIN fast-path — decodes via the external service and fills
            Year / Make / Model / Body Style in one click. */}
        <Button
          type="button"
          variant="primary"
          size="sm"
          isLoading={vinLoading}
          onClick={() => void handleVinLookup()}
          className="self-start"
        >
          Look up VIN
        </Button>
      </div>
      <Input
        label="Year"
        type="number"
        placeholder="e.g. 2024 — enter first to load makes"
        error={errors.vehicleYear?.message}
        {...register('vehicleYear', {
          min: { value: 1900, message: 'Year must be 1900 or later' },
          // Allow current year + 1 to cover early next-model-year vehicles
          // (e.g. a 2027 model sold in late 2026). Refusing future years
          // entirely would force CSRs to clean it up at year-end.
          max: {
            value: new Date().getFullYear() + 1,
            message: `Year must be ${new Date().getFullYear() + 1} or earlier`,
          },
        })}
      />
      <Combobox
        label="Make"
        placeholder={yearValid ? 'Type to search makes…' : 'Enter a year first'}
        disabled={!yearValid && !hasMake}
        value={makeText}
        options={makes}
        loading={makesLoading}
        emptyHint={
          makesError
            ? 'Vehicle lookup unavailable — type the make manually'
            : yearValid ? 'No makes for this year' : 'Enter a year first'
        }
        onChange={(text) => {
          setValue('vehicleMake', text, { shouldDirty: true });
          // Changing the make invalidates the model + body style below — clear
          // their text too so a gated downstream field never shows a stale
          // value, and reset the captured ids + option lists.
          setValue('vehicleModel', '', { shouldDirty: true });
          setValue('vehicleBodyStyle', '', { shouldDirty: true });
          setMakeId(null);
          setModelId(null);
          setModels([]);
          setBodyStyles([]);
          setBodyPickPending(false); // manual make change → drop any VIN-suggestion emphasis
        }}
        onSelect={(opt) => {
          setMakeId(Number(opt.id));
          setModelId(null);
          setBodyStyles([]);
          setBodyPickPending(false);
          if (yearValid) void loadModels(year, Number(opt.id));
        }}
      />
      <Combobox
        label="Model"
        placeholder={hasMake ? 'Type to search models…' : 'Select a make first'}
        disabled={!hasMake && !hasModel}
        value={modelText}
        options={models}
        loading={modelsLoading}
        emptyHint={
          modelsError
            ? 'Vehicle lookup unavailable — type the model manually'
            : makeId ? 'No models found' : 'Select a make from the list to load models'
        }
        onChange={(text) => {
          setValue('vehicleModel', text, { shouldDirty: true });
          // Changing the model invalidates the body style below.
          setValue('vehicleBodyStyle', '', { shouldDirty: true });
          setModelId(null);
          setBodyStyles([]);
          setBodyPickPending(false); // manual model change → drop any VIN-suggestion emphasis
        }}
        onSelect={(opt) => {
          setModelId(Number(opt.id));
          setBodyPickPending(false);
          if (yearValid) void loadBodyStyles(year, Number(opt.id));
        }}
      />
      <Combobox
        label="Body Style"
        placeholder={
          bodyPickPending && !hasBody && bodyStyles.length > 0
            ? `Pick the body style: ${bodyStyles.map((b) => b.label).join(' · ')}`
            : hasModel ? 'Type to search body styles…' : 'Select a model first'
        }
        emphasis={bodyPickPending && !hasBody && bodyStyles.length > 0}
        disabled={!hasModel && !hasBody}
        value={bodyText}
        options={bodyStyles}
        loading={stylesLoading}
        emptyHint={
          stylesError
            ? 'Vehicle lookup unavailable — type the body style manually'
            : modelId ? 'No body styles found' : 'Select a model from the list to load body styles'
        }
        onChange={(text) => setValue('vehicleBodyStyle', text, { shouldDirty: true })}
      />
      <Input
        label="License Plate Number"
        placeholder="ABC-1234"
        {...register('vehicleLicensePlate')}
      />
      <Input
        label="Odometer Reading"
        type="number"
        placeholder="45000"
        rightIcon={<span className="text-xs text-muted-foreground">km</span>}
        error={errors.vehicleOdometerKm?.message}
        {...register('vehicleOdometerKm', {
          min: { value: 0, message: 'Odometer must be 0 or greater' },
        })}
      />
    </Section>
  );
}

function WorkOrderNotesSection({
  register,
  errors,
  externalNoteWords,
  internalNotesWords,
}: RegisterProps & {
  externalNoteWords: number;
  internalNotesWords: number;
}) {
  return (
    <section className="rounded-lg bg-secondary p-6">
      <h2 className="text-lg font-semibold text-foreground">Work Order Notes</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Notes for the workshop (external) and internal-only notes.
      </p>

      <div className="mt-6 flex flex-col gap-5">
        <Textarea
          label="External Note"
          rows={4}
          placeholder="Enter external notes (visible to customer, max 200 words)..."
          rightLabelSlot={
            <WordCount count={externalNoteWords} limit={NOTE_WORD_LIMIT} />
          }
          error={errors.externalNote?.message}
          {...register('externalNote', {
            validate: (value) =>
              countWords(value) <= NOTE_WORD_LIMIT ||
              `Maximum ${NOTE_WORD_LIMIT} words`,
          })}
        />

        <Textarea
          label="Internal Notes"
          rows={4}
          placeholder="Enter internal notes (internal use only, max 200 words)..."
          rightLabelSlot={
            <WordCount count={internalNotesWords} limit={NOTE_WORD_LIMIT} />
          }
          error={errors.internalNotes?.message}
          {...register('internalNotes', {
            validate: (value) =>
              countWords(value) <= NOTE_WORD_LIMIT ||
              `Maximum ${NOTE_WORD_LIMIT} words`,
          })}
        />
      </div>
    </section>
  );
}

function WordCount({ count, limit }: { count: number; limit: number }) {
  const over = count > limit;
  return (
    <span className={over ? 'text-destructive' : 'text-muted-foreground'}>
      {count} / {limit} words
    </span>
  );
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex h-10 items-center rounded-md border border-border bg-muted px-3 text-sm text-foreground">
        {value}
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// Parts & Invoice tab
// ───────────────────────────────────────────────────────────

const PlusIcon = (
  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

/** "$280.00" / "-$100.00" — credit lines (buy back, rebate) carry negative
 *  prices, and "$-100.00" reads wrong. */
// Delegate to the shared en-US currency formatter for thousands separators
// ($1,205.78) and consistent negatives (-$50.00), matching the rest of the app.
function money(n: number): string {
  return formatCurrency(n);
}

/** Parts-table column header with an info tooltip. The List / Shop / Carrier
 *  price distinction is niche pricing knowledge, so each header explains itself
 *  on hover or keyboard focus (the ⓘ is a real <button> so it's reachable by
 *  Tab, and the hint is its aria-label for screen readers). The bubble is
 *  right-anchored so it never overflows the table's horizontal scroll container
 *  on the right-hand price columns. */
function PriceHeader({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="group relative inline-flex items-center gap-1">
      {label}
      <button
        type="button"
        aria-label={hint}
        className="inline-flex size-4 items-center justify-center rounded-full border border-border text-[10px] font-semibold leading-none text-muted-foreground transition-colors hover:border-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
      >
        i
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-20 mt-1 w-56 rounded-md bg-foreground px-3 py-2 text-xs font-normal normal-case text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {hint}
      </span>
    </span>
  );
}

/**
 * Buttons always present in all countries.
 */
const COMMON_ACTION_BUTTONS: ReadonlyArray<{ label: string; category: LineItemCategory }> = [
  { label: 'Add from NAGS',          category: 'PART' },
  { label: 'Add Custom Part',        category: 'CUSTOM_PART' },
  { label: 'Add Deductible Buy Back', category: 'DEDUCTIBLE_BUY_BACK' },
  { label: 'Add Calibration',        category: 'CALIBRATION' },
];

/**
 * Australia-only extras per Figma. CSRs in Australia have a different
 * line-item palette — labour and rebates surface on the same Parts list.
 */
const AU_EXTRA_BUTTONS: ReadonlyArray<{ label: string; category: LineItemCategory }> = [
  { label: 'Add Labour', category: 'LABOUR' },
  { label: 'Add Rebate', category: 'REBATE' },
];

interface PartsAndInvoiceTabProps {
  claimIdOrRef:     string | null;
  isClaimSaved:    boolean;
  carrierValue:    string;
  workshopValue:   string;
  vehicleYear:     number | null;
  vehicleMake:     string;
  vehicleModel:    string;
  vehicleBodyStyle: string;
  /** Claim's deductible — the buy-back modal soft-warns when exceeded. */
  deductible:      number | null;
  parts:           ReadonlyArray<{
    id:           string;
    partNumber:   string;
    description:  string;
    quantity:     number;
    taxable:      boolean;
    listPrice:    number;
    shopPrice:    number;
    carrierPrice: number;
    nagsPartId:   string | null;
    /** GLASS / REPAIR / MOULDING / … — exempts REPAIR from the "No price" flag. */
    lineType?:    string;
    /** Parent GLASS id for a linked accessory/calibration — drives the
     *  cascade-remove warning when a glass is removed. */
    linkedToPartId?: string | null;
  }>;
  /** The claim's audit state. Non-null => the money is frozen SERVER-SIDE:
   *  every parts/labour write returns 409. The UI must padlock rather than let
   *  the CSR discover it by clicking. */
  audited?:        { at: string; by: string | null } | null;
  /** Does the claim already carry a copy of the shop's invoice? */
  hasShopInvoiceDoc?: boolean;
  /** MANAGER/ADMIN only — supplying it renders the Un-audit button. */
  canUnaudit?:     boolean;
  /** Scrolls to the Documents card (the "A shop invoice is required." route). */
  onGoToDocuments?: () => void;
  /** Priced labour lines (auto from glass labour hours, or manual). Shown as
   *  read-only rows in the parts list for legacy parity (Akash 2026-07-24) —
   *  the same labour already summed in the Totals "Labour" bucket. The
   *  claim-detail wire only carries label + amount (no id/hours/link yet), so
   *  these rows are display-only. */
  labour?:         ReadonlyArray<{ id: string; label: string; amount: number; linkedToPartId?: string | null }>;
  onItemsChanged:  () => Promise<void> | void;
}

export function PartsAndInvoiceTab({
  claimIdOrRef,
  isClaimSaved,
  carrierValue,
  workshopValue,
  vehicleYear,
  vehicleMake,
  vehicleModel,
  vehicleBodyStyle,
  deductible,
  parts,
  labour = [],
  onItemsChanged,
  audited = null,
  hasShopInvoiceDoc = false,
  canUnaudit = false,
  onGoToDocuments,
}: PartsAndInvoiceTabProps) {
  const { code } = useCountry();
  const [nagsOpen,        setNagsOpen]        = useState(false);
  const [calibOpen,       setCalibOpen]       = useState(false);
  const [customOpen,      setCustomOpen]      = useState(false);
  const [chargeKind,      setChargeKind]      = useState<ChargeKind | null>(null);
  const [wizardCtx,       setWizardCtx]       = useState<{
    parentPartId:      string;
    parentPartNumber:  string;
    glassId:           string;
    parentDescription: string | null;
  } | null>(null);
  const [removingId,      setRemovingId]      = useState<string | null>(null);
  const [refreshKey,      setRefreshKey]      = useState(0);

  const refresh = async () => {
    await onItemsChanged();
    setRefreshKey((k) => k + 1);
  };

  // Caches the uploaded proof doc id keyed by the File's identity, so a retry
  // after a partial failure re-uses the existing Blob upload instead of creating
  // a duplicate document. A different claim/pick is a different File object.
  const uploadedProofRef = useRef<{ file: File; id: string } | null>(null);

  /**
   * THE AUDIT — now the single commit action, and the only one.
   *
   * Akash 2026-08-08 removed the manual Generate Invoice button: "invoice
   * generation should occur automatically immediately after audit completion".
   * So this absorbed handleGenerateInvoice. The two were always one decision
   * wearing two buttons — Generate could only be pressed when the totals agreed,
   * which is precisely what the audit attests to — and splitting them produced
   * the state the tester hit on 2026-08-07: an audit button that did not exist
   * until Generate had been pressed, with nothing on screen saying so.
   *
   * ORDER MATTERS, and it is the same order as before minus the middle step:
   *   1. upload the over-tolerance proof, so step 2 can reference it;
   *   2. record the shop's figures — the reconciliation the audit attests TO,
   *      and a hard precondition of step 3;
   *   3. audit, which server-side issues the invoice, freezes the claim and
   *      opens the finance posting entry, all in one transaction.
   *
   * A failure at 1 or 2 leaves a clean retryable state: nothing is frozen and no
   * invoice exists, because only step 3 creates either.
   *
   * Every precondition is re-checked server-side, so this deliberately does NOT
   * pre-validate: a stale tab whose figures have moved must be refused by the
   * backend, not waved through because the browser still believes the totals
   * matched. The panel's gating exists to make the button honest, not to decide
   * the outcome. Rethrows so the panel knows the audit did not happen.
   */
  const handleAudit = async (payload: GenerateInvoicePayload) => {
    if (!claimIdOrRef) return;
    try {
      // 1. Upload the over-tolerance proof first (if any), re-using a prior
      //    upload on retry so we don't duplicate the Blob doc.
      let proofDocumentId: string | undefined;
      if (payload.proof) {
        if (uploadedProofRef.current?.file === payload.proof) {
          proofDocumentId = uploadedProofRef.current.id;
        } else {
          const doc = await claimsApi.uploadDocument(
            claimIdOrRef, payload.proof, 'SHOP_INVOICE_PROOF',
          );
          proofDocumentId = doc.id;
          uploadedProofRef.current = { file: payload.proof, id: doc.id };
        }
      }

      // 2. Record the shop-invoice reconciliation (one record per claim; the BE
      //    upserts). Empty bill number/date are omitted (the BE date validator
      //    rejects ''). The SHOP's bill date deliberately does NOT become the
      //    system invoice date — the BE dates the INV record at issue.
      await claimsApi.recordShopInvoice(claimIdOrRef, {
        shopInvoiceNumber: payload.invoiceNumber.trim() || undefined,
        shopInvoiceDate:   payload.invoiceDate.trim() || undefined,
        shopAmount:        payload.shopAmount,
        taxPcts:           payload.taxPcts,
        adminFee:          payload.adminFee,
        adminFeeTax:       payload.adminFeeTax,
        deductible:        payload.deductible,
        shopTotal:         payload.shopTotal,
        systemTotal:       payload.systemTotal,
        variance:          payload.variance,
        overTolerance:     payload.overTolerance,
        reason:            payload.reason ?? undefined,
        note:              payload.note ?? undefined,
        proofDocumentId,
      });

      // 3. Audit — issues the invoice, freezes the claim, opens the entry.
      const result = await claimsApi.auditInvoice(claimIdOrRef);
      toast.success(
        `Invoice ${result.invoiceNumber ?? ''} audited — the claim is locked and will go to ` +
        'the next finance batch.',
        { duration: 8000 },
      );
      await onItemsChanged();
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      // The BE messages name the missing step ("A shop invoice is required.",
      // "…re-record the shop invoice against the current total"), so surfacing
      // it verbatim is more useful than any generic wording we could substitute.
      toast.error(apiErr?.message ?? 'Could not audit the invoice. Please try again.', { duration: 10000 });
      throw err;
    }
  };

  /** Reverse the audit — manager/admin, and only before a batch takes it. */
  const handleUnaudit = async () => {
    if (!claimIdOrRef) return;
    try {
      await claimsApi.unauditInvoice(claimIdOrRef);
      toast.success('Audit reversed — the claim is editable again.', { duration: 8000 });
      await onItemsChanged();
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'Could not un-audit the claim.', { duration: 10000 });
    }
  };

  // Re-price when the SAVED carrier changes. The BE pricing-preview resolves the
  // effective rule from the claim's carrier/insurer, so switching carriers must
  // re-fetch the totals to re-price the parts under the new rule. carrierValue
  // comes from the saved claim, so it only changes AFTER the carrier is persisted
  // (never a stale pre-save fetch). Skip the first population (empty → carrier):
  // TotalsPanel already fetches when the claim mounts (claimIdOrRef appears).
  const prevCarrierRef = useRef(carrierValue);
  useEffect(() => {
    if (prevCarrierRef.current === carrierValue) return;
    const wasFirstPopulation = prevCarrierRef.current.trim() === '';
    prevCarrierRef.current = carrierValue;
    if (!wasFirstPopulation) setRefreshKey((k) => k + 1);
  }, [carrierValue]);

  // Prerequisites for a NAGS / calibration part add, in CSR-facing terms. The
  // NAGS catalog lookup needs a fully-resolved vehicle; pricing needs carrier +
  // workshop. Customer info is intentionally NOT required (Akash 2026-06-26).
  // Listing exactly what's missing keeps the disabled reason crystal-clear
  // instead of a generic "fill everything" message.
  const partGateMissing: string[] = [];
  if (carrierValue.trim() === '')      partGateMissing.push('carrier');
  if (workshopValue.trim() === '')     partGateMissing.push('workshop');
  if (vehicleYear === null)            partGateMissing.push('vehicle year');
  if (vehicleMake.trim() === '')       partGateMissing.push('vehicle make');
  if (vehicleModel.trim() === '')      partGateMissing.push('vehicle model');
  if (vehicleBodyStyle.trim() === '')  partGateMissing.push('vehicle body style');

  /*
   * An audited claim is FROZEN. Every add/change/remove below returns 409 from
   * the domain layer, so offering the controls would only teach the CSR that the
   * buttons lie. This is the legacy behaviour: the toolbar goes, the pencil
   * becomes a padlock, and the delete disappears.
   */
  const frozen = Boolean(audited);

  const canAddParts =
    isClaimSaved && Boolean(claimIdOrRef) && partGateMissing.length === 0 && !frozen;

  const gateReason = frozen
    ? 'This claim has been audited — its parts and labour are locked'
    : !isClaimSaved
      ? 'Save the claim before adding parts'
      : partGateMissing.length > 0
        ? `Select ${partGateMissing.join(', ')} before adding parts`
        : '';

  const actionButtons = code === 'AU'
    ? [...COMMON_ACTION_BUTTONS, ...AU_EXTRA_BUTTONS]
    : COMMON_ACTION_BUTTONS;

  const handleAdd = (_label: string, category: LineItemCategory) => {
    if (category === 'PART') {
      setNagsOpen(true);
    } else if (category === 'CALIBRATION') {
      setCalibOpen(true);
    } else if (category === 'CUSTOM_PART') {
      setCustomOpen(true);
    } else if (category === 'DEDUCTIBLE_BUY_BACK') {
      setChargeKind('BUY_BACK');
    } else if (category === 'LABOUR') {
      setChargeKind('LABOUR');
    } else {
      setChargeKind('REBATE');
    }
  };

  async function handleRemove(partId: string | undefined) {
    if (!partId || !claimIdOrRef) return;

    // Removing a GLASS line cascades to its linked accessories + labour (BE
    // soft/hard-deletes them by linkedToPartId). Warn the CSR with the exact
    // blast radius before confirming, rather than a vague "will be orphaned".
    const target = parts.find((p) => p.id === partId);
    let confirmMsg = 'Remove this line?';
    if ((target?.lineType ?? '').toUpperCase() === 'GLASS') {
      const linked = parts.filter((p) => p.linkedToPartId === partId);
      const counts = linked.reduce<Record<string, number>>((acc, p) => {
        const k = (p.lineType ?? 'OTHER').toLowerCase();
        acc[k] = (acc[k] ?? 0) + 1;
        return acc;
      }, {});
      const items = Object.entries(counts).map(([k, n]) => `${n} ${k}`);
      items.push('its labour'); // auto-labour always cascades with the glass
      confirmMsg =
        `Removing this glass will also remove: ${items.join(', ')}.\n\n` +
        'A standalone calibration (added on its own, not for this glass) is kept. Continue?';
    }
    if (!window.confirm(confirmMsg)) return;
    setRemovingId(partId);
    try {
      await claimsApi.removePart(claimIdOrRef, partId);
      toast.success('Line removed');
      await refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to remove line';
      toast.error(message);
    } finally {
      setRemovingId(null);
    }
  }

  // Remove a labour line directly — offered only for manual/legacy labour that
  // isn't tied to a live glass (glass-linked auto-labour is removed via its
  // glass and would just be re-created on re-price).
  async function handleRemoveLabour(labourId: string) {
    if (!claimIdOrRef) return;
    if (!window.confirm('Remove this labour line?')) return;
    setRemovingId(labourId);
    try {
      await claimsApi.removeLabour(claimIdOrRef, labourId);
      toast.success('Labour removed');
      await refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to remove labour';
      toast.error(message);
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Country-aware action button bar + an always-visible hint naming what's
          still missing, so the disabled NAGS / calibration buttons aren't a
          mystery (the per-button tooltip only shows on hover). */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
        {actionButtons.map(({ label, category }) => {
          // NAGS + calibration need the vehicle resolved (catalog lookup /
          // rule pricing). Custom parts and charges (buy back / labour /
          // rebate) only need a saved claim to attach the line to — no
          // vehicle gating.
          const needsClaimOnly =
            category === 'CUSTOM_PART' ||
            category === 'DEDUCTIBLE_BUY_BACK' ||
            category === 'LABOUR' ||
            category === 'REBATE';
          /*
           * THE FREEZE GATES EVERY CATEGORY. `needsClaimOnly` exists to skip the
           * VEHICLE requirements for lines that need no catalog lookup — it is not
           * a licence to skip the audit freeze. Folding the freeze into
           * canAddParts alone (which only ever gates PART/CALIBRATION here) left
           * Add Custom Part and Add Deductible Buy Back live on an audited claim,
           * plus AU's labour and rebate: the modal opened, the CSR priced a line,
           * and only the POST came back 409. Caught in manual testing 2026-08-07 —
           * the backend refused it correctly (claims.service addPart/addLabour), so
           * this was a UI that lied, not a hole in the freeze.
           */
          const disabled =
            frozen ||
            (needsClaimOnly ? !claimIdOrRef : !canAddParts);
          const reason =
            !frozen && needsClaimOnly && !claimIdOrRef
              ? 'Save the claim before adding parts'
              : gateReason;
          return (
            <Button
              key={category}
              variant="outline"
              size="sm"
              leftIcon={PlusIcon}
              disabled={disabled || undefined}
              title={disabled ? reason : undefined}
              onClick={() => handleAdd(label, category)}
            >
              {label}
            </Button>
          );
        })}
        </div>
        {gateReason && (
          <p className="text-xs text-muted-foreground">{gateReason}</p>
        )}
      </div>

      {/* Parts List table */}
      <section className="rounded-lg bg-secondary p-6">
        <h2 className="text-lg font-semibold text-foreground">Parts List</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-160 text-sm">
            <thead>
              <tr className="border-b border-border text-left text-foreground">
                <th className="py-3 pr-4 font-semibold">Part Number</th>
                <th className="py-3 pr-4 font-semibold">Description</th>
                <th className="py-3 pr-4 font-semibold">Taxable</th>
                <th className="py-3 pr-4 font-semibold">
                  <PriceHeader
                    label="List Price"
                    hint="Manufacturer / NAGS list price — the published reference price before any discount."
                  />
                </th>
                <th className="py-3 pr-4 font-semibold">
                  <PriceHeader
                    label="Shop Price"
                    hint="What the shop charges — this drives the shop's payout."
                  />
                </th>
                <th className="py-3 pr-4 font-semibold">
                  <PriceHeader
                    label="Carrier Price"
                    hint="What the insurer is billed — the price the carrier pays."
                  />
                </th>
                <th className="py-3 pr-4 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {parts.length === 0 && labour.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                    No parts added yet
                  </td>
                </tr>
              ) : (<>
                {parts.map((item) => {
                  // Flag a line with no price anywhere (List/Shop/Carrier all
                  // 0): ambiguous between "genuinely free" and "price not yet
                  // resolved". Non-blocking — a catch before invoicing, not a
                  // gate (the CSR can still proceed). REPAIR lines are exempt:
                  // their price is always rule-driven (flat-per-job — the 2nd/3rd
                  // chip is $0 by design, never a forgotten price), so a $0 there
                  // is intended, not a miss.
                  const noPrice =
                    (item.lineType ?? '').toUpperCase() !== 'REPAIR' &&
                    item.listPrice === 0 &&
                    item.shopPrice === 0 &&
                    item.carrierPrice === 0;
                  const priceCell = noPrice
                    ? 'py-4 pr-4 text-muted-foreground'
                    : 'py-4 pr-4 text-foreground';
                  return (
                  <tr key={item.id} className="border-b border-border/60 last:border-b-0">
                    <td className="py-4 pr-4 text-foreground">{item.partNumber || '—'}</td>
                    <td className="py-4 pr-4 text-foreground">
                      <span className="block">{item.description}</span>
                      {noPrice && (
                        <span className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-600">
                          <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                            <line x1="12" y1="9" x2="12" y2="13" />
                            <line x1="12" y1="17" x2="12.01" y2="17" />
                          </svg>
                          No price — confirm before invoicing
                        </span>
                      )}
                    </td>
                    <td className="py-4 pr-4 text-foreground">{item.taxable ? 'Yes' : 'No'}</td>
                    <td className={priceCell}>{money(item.listPrice)}</td>
                    <td className={priceCell}>{money(item.shopPrice)}</td>
                    <td className={priceCell}>{money(item.carrierPrice)}</td>
                    <td className="py-4 pr-4">
                      {frozen ? (
                        /* The padlock the legacy system showed in place of the
                           pencil once an invoice was audited. A tooltip, not a
                           disabled button: there is nothing to re-enable. */
                        <span
                          className="inline-flex items-center text-muted-foreground"
                          title="Audited — this line cannot be changed"
                          aria-label="Audited — this line cannot be changed"
                          data-testid="part-locked"
                        >
                          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="text-sm font-medium text-destructive hover:underline disabled:opacity-50"
                          disabled={removingId === item.id}
                          onClick={() => handleRemove(item.id)}
                        >
                          {removingId === item.id ? 'Removing…' : 'Remove'}
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
                {/* Labour rows (Akash 2026-07-24) — legacy parity: labour shows
                    as a line in the parts list, not only in the Totals "Labour"
                    bucket. Read-only: the claim-detail wire carries only
                    label + amount (no id to target a delete, no hours yet), and
                    auto-labour is recreated on re-price. Amount mirrored to Shop
                    + Carrier like the legacy "Glass Labor" line (no list price). */}
                {labour.map((line, i) => (
                  <tr key={line.id ?? `labour-${i}`} className="border-b border-border/60 bg-muted/20 last:border-b-0">
                    <td className="py-4 pr-4">
                      <span className="inline-flex items-center whitespace-nowrap rounded bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        Glass Labour
                      </span>
                    </td>
                    <td className="py-4 pr-4 text-foreground">{line.label}</td>
                    <td className="py-4 pr-4 text-foreground">Yes</td>
                    <td className="py-4 pr-4 text-foreground">{money(0)}</td>
                    <td className="py-4 pr-4 text-foreground">{money(line.amount)}</td>
                    <td className="py-4 pr-4 text-foreground">{money(line.amount)}</td>
                    <td className="py-4 pr-4">
                      {line.linkedToPartId == null ? (
                        // Manual / legacy labour not tied to a live glass — removable
                        // directly (glass-linked auto-labour leaves with its glass).
                        <button
                          type="button"
                          className="text-sm font-medium text-destructive hover:underline disabled:opacity-50"
                          disabled={removingId === line.id}
                          onClick={() => handleRemoveLabour(line.id)}
                        >
                          {removingId === line.id ? 'Removing…' : 'Remove'}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Auto</span>
                      )}
                    </td>
                  </tr>
                ))}
              </>)}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sprint 3 modals */}
      {claimIdOrRef && (
        <>
          <AddNagsModal
            isOpen={nagsOpen}
            onClose={() => setNagsOpen(false)}
            claimIdOrRef={claimIdOrRef}
            vehicleLabel={[vehicleYear, vehicleMake, vehicleModel].filter(Boolean).join(' ') || undefined}
            country={code}
            onRepairAdded={refresh}
            onPartAdded={async (parent) => {
              await refresh();
              // Skip the wizard for rows without a NAGS glass id (rare —
              // typically only when the catalog row was malformed). Tell the
              // CSR why no accessory step appeared so the modal doesn't feel
              // broken; they can still add mouldings/adhesive via Add Custom Part.
              if (parent.nagsGlassId == null) {
                toast.info(
                  'Part added. Accessory options aren’t available for this catalog row — add mouldings/adhesive via Add Custom Part if needed.',
                );
                return;
              }
              setWizardCtx({
                parentPartId:      parent.id,
                parentPartNumber:  parent.partNumber,
                glassId:           parent.nagsGlassId,
                parentDescription: parent.description,
              });
            }}
          />
          <AddCalibrationModal
            isOpen={calibOpen}
            onClose={() => setCalibOpen(false)}
            claimIdOrRef={claimIdOrRef}
            onComplete={refresh}
          />
          <AddCustomPartModal
            isOpen={customOpen}
            onClose={() => setCustomOpen(false)}
            claimIdOrRef={claimIdOrRef}
            onComplete={refresh}
          />
          {chargeKind && (
            <AddChargeModal
              isOpen={true}
              onClose={() => setChargeKind(null)}
              claimIdOrRef={claimIdOrRef}
              kind={chargeKind}
              deductible={deductible}
              onComplete={refresh}
            />
          )}
          {wizardCtx && (
            <AccessoryWizard
              isOpen={true}
              onClose={() => setWizardCtx(null)}
              claimIdOrRef={claimIdOrRef}
              parentPartId={wizardCtx.parentPartId}
              parentPartNumber={wizardCtx.parentPartNumber}
              glassId={wizardCtx.glassId}
              parentDescription={wizardCtx.parentDescription}
              onComplete={refresh}
            />
          )}
        </>
      )}

      {/* Live totals — re-fetches pricing-preview on every mutation. The split
          panel reconciles the shop's invoice against the system total; its
          Generate Invoice CTA is gated on ≥1 line + an invoice #/date, and (when
          the variance is over tolerance) a reason + proof. One invoice per
          claim; the BE recalculates on re-generate. */}
      {/* Keyed on the claim so a claim switch remounts it and clears the
          right-column shop-invoice state (invoice #, amount, reason, proof) —
          the same stale-state guard the sibling DocumentsSection uses. */}
      <ErrorBoundary label="totals">
        <TotalsPanel
          key={claimIdOrRef ?? 'unsaved'}
          claimIdOrRef={claimIdOrRef}
          refreshKey={refreshKey}
          audited={audited}
          hasShopInvoiceDoc={hasShopInvoiceDoc}
          onAudit={handleAudit}
          onUnaudit={canUnaudit ? handleUnaudit : undefined}
          onGoToDocuments={onGoToDocuments}
        />
      </ErrorBoundary>
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// Sticky footer
// ───────────────────────────────────────────────────────────

function FormFooter({
  onCancel,
  onRetry,
  isSubmitting,
  isSaved,
  autoSaveState,
  autoSavedAt,
  autoSaveError,
}: {
  onCancel: () => void;
  onRetry: () => void;
  isSubmitting: boolean;
  isSaved: boolean;
  autoSaveState: 'idle' | 'saving' | 'saved' | 'error' | 'unsaved';
  autoSavedAt: Date | null;
  /** The server's reason for the last failure — shown instead of the generic
   *  "Couldn't save changes" whenever we have one. */
  autoSaveError?: string | null;
}) {
  return (
    <div className="sticky bottom-0 -mx-6 mt-2 flex items-center justify-between gap-3 border-t border-border bg-background px-6 py-4 shadow-[0_-6px_16px_-8px_rgba(15,23,42,0.12)] print:hidden">
      {/* Left: auto-save status (only once the claim exists). */}
      <div className="min-h-[1.25rem] text-sm">
        <AutoSaveStatus
          state={autoSaveState}
          savedAt={autoSavedAt}
          isSaved={isSaved}
          onRetry={onRetry}
          error={autoSaveError}
        />
      </div>
      {/* Right: the first explicit save (pre-create) and discard/cancel. */}
      <div className="flex gap-3">
        {!isSaved && (
          <Button type="submit" form="new-claim-form" isLoading={isSubmitting}>
            Save claim
          </Button>
        )}
        <Button
          variant="outline"
          onClick={onCancel}
          className={
            isSaved
              ? 'text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive focus-visible:ring-destructive'
              : undefined
          }
        >
          {isSaved ? 'Discard claim' : 'Cancel'}
        </Button>
      </div>
    </div>
  );
}

// Auto-save status pill shown in the footer once the claim exists. Replaces the
// old "Save changes" button — edits persist automatically (Akash).
function AutoSaveStatus({
  state,
  savedAt,
  isSaved,
  onRetry,
  error,
}: {
  state: 'idle' | 'saving' | 'saved' | 'error' | 'unsaved';
  savedAt: Date | null;
  isSaved: boolean;
  onRetry: () => void;
  error?: string | null;
}) {
  if (state === 'unsaved') {
    return (
      <span className="flex items-center gap-2 text-[#C77700]">
        <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M10 2a8 8 0 100 16 8 8 0 000-16zM9 6h2v5H9V6zm0 7h2v2H9v-2z" clipRule="evenodd" />
        </svg>
        Not saved — fix the highlighted fields
      </span>
    );
  }
  if (state === 'saving') {
    return (
      <span className="flex items-center gap-2 text-muted-foreground">
        <svg className="size-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
        Saving…
      </span>
    );
  }
  if (state === 'error') {
    return (
      <span className="flex items-center gap-2 text-destructive">
        <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M10 2a8 8 0 100 16 8 8 0 000-16zM9 6h2v5H9V6zm0 7h2v2H9v-2z" clipRule="evenodd" />
        </svg>
        {/* The server's reason, truncated to keep the sticky footer one line
            high — the full text is in the tooltip and in the toast. A refusal
            with no reason is what sent the tester looking for a bug in the
            upload, so the generic wording is the fallback, not the default. */}
        <span className="max-w-[42rem] truncate" title={error ?? undefined}>
          {error ?? 'Couldn’t save changes'}
        </span>
        <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline underline-offset-2">
          Retry
        </button>
      </span>
    );
  }
  if (!isSaved) {
    // Pre-create: the claim auto-creates once the required fields are filled.
    return (
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <svg className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 6v4l2.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Saves automatically once the required fields are complete
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-muted-foreground">
      <svg className="size-4 text-[#0F9D58]" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-7.5 7.5a1 1 0 01-1.42 0l-3.5-3.5a1 1 0 011.42-1.42l2.79 2.8 6.8-6.8a1 1 0 011.41 0z" clipRule="evenodd" />
      </svg>
      {savedAt
        ? `Auto-saved · ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'All changes saved'}
    </span>
  );
}
