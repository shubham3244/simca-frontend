import { useEffect, useState, type ReactNode } from 'react';
import { useForm, type UseFormRegister, type FieldErrors } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { useConfirm } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/Tabs';
import { Textarea } from '../../../components/ui/Textarea';
import { useCountry } from '../../../store/country.slice';
import {
  COUNTRIES,
  POSTAL_CODE_REGEX,
  PROVINCES_STATES,
  postalCodeLabel,
  type CountryCode,
} from '../../../lib/locations';
import { claimsApi } from '../api/claims.api';
import { customersApi } from '../api/customers.api';
import { shopsApi, type ShopSummary } from '../api/shops.api';
import { AbortClaimModal } from '../components/AbortClaimModal';
import { ClaimLogsModal } from '../components/ClaimLogsModal';
import { CopyBlocksModal } from '../components/CopyBlocksModal';
import { ExistingClientSearchModal } from '../components/ExistingClientSearchModal';
import { SendWorkOrderModal } from '../components/SendWorkOrderModal';
import { AddNagsModal } from '../components/AddNagsModal';
import { AccessoryWizard } from '../components/AccessoryWizard';
import { AddCalibrationModal } from '../components/AddCalibrationModal';
import { TotalsPanel } from '../components/TotalsPanel';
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

interface PartsLineItem {
  id:            string;
  category:      LineItemCategory;
  partNumber:    string;
  description:   string;
  taxable:       boolean;
  listPrice:     number;
  shopPrice:     number;
  carrierPrice:  number;
}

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

const CARRIERS = ['State Farm', 'Geico', 'Allstate', 'Progressive', 'Liberty Mutual'];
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

function defaultValues(): NewClaimFormValues {
  // Mock auto-generated control number — real backend would assign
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
  // Populated by onSubmit after both POSTs succeed. While null, the page is in
  // "unsaved draft" state and the action-row buttons that require a real claim
  // (Send WO, View Logs, Print Claim) are disabled.
  const [savedClaim, setSavedClaim] = useState<ClaimDetail | null>(null);
  const [logsOpen, setLogsOpen]     = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [abortOpen, setAbortOpen]   = useState(false);
  const [sendOpen, setSendOpen]     = useState(false);
  const [shops, setShops]           = useState<ShopSummary[]>([]);
  const [shopsLoading, setShopsLoading] = useState(true);
  const isSaved = savedClaim !== null;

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
      })
      .finally(() => {
        if (cancelled) return;
        setShopsLoading(false);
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
  } = useForm<NewClaimFormValues>({
    defaultValues: initialFormValues,
  });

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

  const handleAbortConfirm = async (note: string) => {
    if (!savedClaim) return;
    try {
      await claimsApi.abort(savedClaim.controlNo, { note });
      setAbortOpen(false);
      toast.success(`Claim ${savedClaim.controlNo} aborted`);
      navigate('/call-center/claims');
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to abort claim';
      toast.error(message);
      throw err; // re-throw so the modal can reset its submitting state
    }
  };

  const onSubmit = async (values: NewClaimFormValues) => {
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

    try {
      if (savedClaim && savedClaim.customer.id) {
        // Edit mode — PATCH both. Pass savedClaim.controlNo as the claim
        // context so the BE writes a 'customer.updated' audit row linked to
        // this claim; that's what makes customer-block edits surface in the
        // View Logs timeline.
        await customersApi.update(
          savedClaim.customer.id,
          customerPayload,
          savedClaim.controlNo,
        );
        const claim = await claimsApi.update(savedClaim.controlNo, claimUpdatableFields);
        setSavedClaim(claim);
        toast.success(`Updated — ${claim.controlNo}`);
      } else {
        // First save — create both records.
        const customer = await customersApi.create({
          shopId: values.shopId,
          ...customerPayload,
        });
        const claim = await claimsApi.create({
          shopId:     values.shopId,
          customerId: customer.id,
          source:     values.source,
          ...claimUpdatableFields,
        });
        setSavedClaim(claim);
        toast.success(`Saved — ${claim.controlNo}`);
      }
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to save claim';
      toast.error(message);
    }
  };

  const placeholderAction = (label: string) => () => {
    window.alert(`${label} — coming soon (needs backend integration).`);
  };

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
      </header>

      {/* Action bar */}
      <div className="flex flex-wrap gap-2">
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
          variant="outline"
          size="sm"
          onClick={() => setSendOpen(true)}
          disabled={!isSaved}
          title={!isSaved ? GATED_TOOLTIP : undefined}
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
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.print()}
          disabled={!isSaved}
          title={!isSaved ? GATED_TOOLTIP : undefined}
          leftIcon={
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
          }
        >
          Print Claim
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={handleCancel}
          className="ml-auto"
          leftIcon={
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          }
        >
          {isSaved ? 'Abort claim' : 'Cancel'}
        </Button>
      </div>

      {/* Tabs */}
      <Tabs<TabValue> value={tab} onValueChange={setTab}>
        <TabsList>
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
              <ClaimInformationSection
                controlNo={savedClaim?.controlNo}
                register={register}
                errors={errors}
                shops={shops}
                shopsLoading={shopsLoading}
                lockCreationFields={isSaved}
              />
              <CustomerInformationSection
                register={register}
                errors={errors}
                customerCountry={watchedCountry as CountryCode | ''}
              />
              <VehicleInformationSection register={register} errors={errors} />
              <WorkOrderNotesSection
                register={register}
                errors={errors}
                externalNoteWords={externalNoteWords}
                internalNotesWords={internalNotesWords}
              />
            </form>
          </TabsContent>

          <TabsContent value="parts">
            <PartsAndInvoiceTab
              claimIdOrRef={savedClaim?.controlNo ?? null}
              isClaimSaved={isSaved}
              carrierValue={savedClaim?.carrier ?? ''}
              workshopValue={savedClaim?.workshopName ?? ''}
              vehicleYear={savedClaim?.vehicle.year ?? null}
              vehicleMake={savedClaim?.vehicle.make ?? ''}
              vehicleModel={savedClaim?.vehicle.model ?? ''}
              vehicleBodyStyle={savedClaim?.vehicle.bodyStyle ?? ''}
              onItemsChanged={async () => {
                if (savedClaim?.controlNo) {
                  const fresh = await claimsApi.findOne(savedClaim.controlNo);
                  setSavedClaim(fresh);
                }
              }}
              parts={savedClaim?.parts ?? []}
            />
          </TabsContent>
        </div>
      </Tabs>

      {/* Sticky footer */}
      <FormFooter
        onCancel={handleCancel}
        isSubmitting={isSubmitting}
        isSaved={isSaved}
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

      {savedClaim && (
        <SendWorkOrderModal
          isOpen={sendOpen}
          onClose={() => setSendOpen(false)}
          claim={savedClaim}
          onSendComplete={() => {
            // Refresh savedClaim so the status panel + audit log reflect
            // the new state next time the modal opens or View Logs is opened.
            void claimsApi.findOne(savedClaim.controlNo).then(setSavedClaim).catch(() => {
              // Non-fatal — toast on the modal already covered the success path.
            });
          }}
        />
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// Sections
// ───────────────────────────────────────────────────────────

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg bg-secondary p-6">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
        {children}
      </div>
    </section>
  );
}

interface RegisterProps {
  register: UseFormRegister<NewClaimFormValues>;
  errors: FieldErrors<NewClaimFormValues>;
}

function ClaimInformationSection({
  controlNo,
  register,
  errors,
  shops,
  shopsLoading,
  lockCreationFields,
}: RegisterProps & {
  controlNo:          string | undefined;
  shops:              ShopSummary[];
  shopsLoading:       boolean;
  /** When true (edit mode) Source + Workshop/Shop become read-only — these
   *  fields are creation-only on the BE (UpdateClaimDto rejects them) so
   *  the UI must prevent edits to keep state honest. */
  lockCreationFields: boolean;
}) {
  return (
    <Section title="Claim Information">
      {/* Control Number is BE-generated on save — render only when it exists
          so a draft form doesn't show a placeholder that looks like a bug. */}
      {controlNo && <ReadOnlyField label="Control Number" value={controlNo} />}
      <ReadOnlyField label="Status" value="Open" />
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

      <Select
        label="Carrier/Insurance Company"
        required
        error={errors.carrier?.message}
        {...register('carrier', { required: 'Carrier is required' })}
      >
        <option value="">Select carrier...</option>
        {CARRIERS.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>
      <Select
        label="Workshop/Shop"
        required
        disabled={shopsLoading || lockCreationFields}
        title={lockCreationFields ? 'Shop is set at claim creation and cannot be changed.' : undefined}
        error={errors.shopId?.message}
        {...register('shopId', { required: 'Workshop/Shop is required' })}
      >
        <option value="">
          {shopsLoading ? 'Loading shops…' : shops.length === 0 ? 'No shops available' : 'Select shop…'}
        </option>
        {shops.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <Input
        label="Claim Number"
        placeholder="CLM-2024-12345"
        {...register('claimNumber')}
      />

      <Input
        label="Policy Number"
        placeholder="POL-2024-12345"
        {...register('policyNumber')}
      />
      <Input
        label="Effective Date"
        type="date"
        {...register('effectiveDate')}
      />
      <Input label="Expiry Date" type="date" {...register('expiryDate')} />

      <Input
        label="Loss Date"
        type="date"
        required
        error={errors.lossDate?.message}
        {...register('lossDate', { required: 'Loss date is required' })}
      />
      <Input
        label="Deductible"
        type="number"
        placeholder="500"
        leftIcon={<span className="text-muted-foreground">$</span>}
        {...register('deductible')}
      />
      <Select label="Replacement Cost?" {...register('replacementCost')}>
        <option value="">Select...</option>
        <option value="YES">Yes</option>
        <option value="NO">No</option>
      </Select>

      <Select label="Windshield on Policy?" {...register('windshieldOnPolicy')}>
        <option value="">Select...</option>
        <option value="YES">Yes</option>
        <option value="NO">No</option>
      </Select>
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
    </Section>
  );
}

function CustomerInformationSection({
  register,
  errors,
  customerCountry,
}: RegisterProps & {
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
    <Section title="Customer Information">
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
      <Input
        label="Address"
        placeholder="Street address"
        {...register('customerAddress')}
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
      <Select
        label="Province/State"
        disabled={!customerCountry}
        title={!customerCountry ? 'Choose a country first.' : undefined}
        {...register('customerProvinceState')}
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
      <Input
        label="Phone"
        type="tel"
        placeholder="(555) 123-4567"
        error={errors.customerPhone?.message}
        {...register('customerPhone', {
          pattern: {
            value: /^[\d\s()+\-]{7,20}$/,
            message: 'Enter a valid phone number',
          },
        })}
      />
    </Section>
  );
}

function VehicleInformationSection({ register, errors }: RegisterProps) {
  return (
    <Section title="Vehicle Information">
      <Input
        label="Year"
        type="number"
        placeholder="2024"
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
      <Input label="Make" placeholder="Toyota" {...register('vehicleMake')} />
      <Input label="Model" placeholder="Camry" {...register('vehicleModel')} />
      <Input
        label="Body Style"
        placeholder="Sedan"
        {...register('vehicleBodyStyle')}
      />
      <Input
        label="VIN"
        placeholder="1HGBH41JXMN109186"
        error={errors.vehicleVin?.message}
        {...register('vehicleVin', {
          // Real VINs are 17 chars and never use I / O / Q (to avoid
          // confusion with 1 / 0). Strict regex catches typos that a
          // length-only check would miss.
          pattern: {
            value: /^[A-HJ-NPR-Z0-9]{17}$/i,
            message: 'VIN must be 17 characters, excluding I, O, Q',
          },
        })}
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
        {...register('vehicleOdometerKm')}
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
  }>;
  onItemsChanged:  () => Promise<void> | void;
}

function PartsAndInvoiceTab({
  claimIdOrRef,
  isClaimSaved,
  carrierValue,
  workshopValue,
  vehicleYear,
  vehicleMake,
  vehicleModel,
  vehicleBodyStyle,
  parts,
  onItemsChanged,
}: PartsAndInvoiceTabProps) {
  const { code } = useCountry();
  const [nagsOpen,        setNagsOpen]        = useState(false);
  const [calibOpen,       setCalibOpen]       = useState(false);
  const [wizardCtx,       setWizardCtx]       = useState<{ parentPartId: string; parentPartNumber: string; glassId: string } | null>(null);
  const [removingId,      setRemovingId]      = useState<string | null>(null);
  const [refreshKey,      setRefreshKey]      = useState(0);

  const refresh = async () => {
    await onItemsChanged();
    setRefreshKey((k) => k + 1);
  };

  const canAddParts = isClaimSaved
    && claimIdOrRef
    && carrierValue.trim() !== ''
    && workshopValue.trim() !== ''
    && vehicleYear !== null
    && vehicleMake.trim() !== ''
    && vehicleModel.trim() !== ''
    && vehicleBodyStyle.trim() !== '';

  const gateReason = !isClaimSaved
    ? 'Save the claim before adding parts'
    : !canAddParts
      ? 'Select carrier, workshop, and vehicle (year / make / model / body style) before adding parts'
      : '';

  const actionButtons = code === 'AU'
    ? [...COMMON_ACTION_BUTTONS, ...AU_EXTRA_BUTTONS]
    : COMMON_ACTION_BUTTONS;

  const handleAdd = (label: string, category: LineItemCategory) => {
    if (category === 'PART') {
      setNagsOpen(true);
    } else if (category === 'CALIBRATION') {
      setCalibOpen(true);
    } else {
      // CUSTOM_PART / DEDUCTIBLE_BUY_BACK / LABOUR / REBATE — Sprint 4.
      window.alert(`"${label}" — coming in Sprint 4.`);
    }
  };

  async function handleRemove(partId: string | undefined) {
    if (!partId || !claimIdOrRef) return;
    if (!window.confirm('Remove this line? Linked accessories on a glass row will become orphaned.')) return;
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

  return (
    <div className="flex flex-col gap-6">
      {/* Country-aware action button bar */}
      <div className="flex flex-wrap gap-2">
        {actionButtons.map(({ label, category }) => {
          const disabled = !canAddParts && (category === 'PART' || category === 'CALIBRATION');
          return (
            <Button
              key={category}
              variant="outline"
              size="sm"
              leftIcon={PlusIcon}
              disabled={disabled || undefined}
              title={disabled ? gateReason : undefined}
              onClick={() => handleAdd(label, category)}
            >
              {label}
            </Button>
          );
        })}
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
                <th className="py-3 pr-4 font-semibold">List Price</th>
                <th className="py-3 pr-4 font-semibold">Shop Price</th>
                <th className="py-3 pr-4 font-semibold">Carrier Price</th>
                <th className="py-3 pr-4 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {parts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                    No parts added yet
                  </td>
                </tr>
              ) : (
                parts.map((item) => (
                  <tr key={item.id} className="border-b border-border/60 last:border-b-0">
                    <td className="py-4 pr-4 text-foreground">{item.partNumber || '—'}</td>
                    <td className="py-4 pr-4 text-foreground">{item.description}</td>
                    <td className="py-4 pr-4 text-foreground">{item.taxable ? 'Yes' : 'No'}</td>
                    <td className="py-4 pr-4 text-foreground">${item.listPrice.toFixed(2)}</td>
                    <td className="py-4 pr-4 text-foreground">${item.shopPrice.toFixed(2)}</td>
                    <td className="py-4 pr-4 text-foreground">${item.carrierPrice.toFixed(2)}</td>
                    <td className="py-4 pr-4">
                      <button
                        type="button"
                        className="text-sm font-medium text-destructive hover:underline disabled:opacity-50"
                        disabled={removingId === item.id}
                        onClick={() => handleRemove(item.id)}
                      >
                        {removingId === item.id ? 'Removing…' : 'Remove'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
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
            onPartAdded={async (parent) => {
              await refresh();
              // Skip the wizard for rows without a NAGS glass id (rare —
              // typically only when the catalog row was malformed). The
              // CSR can still add accessories via Add Custom Part later.
              if (parent.nagsGlassId == null) return;
              setWizardCtx({
                parentPartId:     parent.id,
                parentPartNumber: parent.partNumber,
                glassId:          parent.nagsGlassId,
              });
            }}
          />
          <AddCalibrationModal
            isOpen={calibOpen}
            onClose={() => setCalibOpen(false)}
            claimIdOrRef={claimIdOrRef}
            onComplete={refresh}
          />
          {wizardCtx && (
            <AccessoryWizard
              isOpen={true}
              onClose={() => setWizardCtx(null)}
              claimIdOrRef={claimIdOrRef}
              parentPartId={wizardCtx.parentPartId}
              parentPartNumber={wizardCtx.parentPartNumber}
              glassId={wizardCtx.glassId}
              onComplete={refresh}
            />
          )}
        </>
      )}

      {/* Live totals — re-fetches pricing-preview on every mutation. */}
      <TotalsPanel claimIdOrRef={claimIdOrRef} refreshKey={refreshKey} />
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// Sticky footer
// ───────────────────────────────────────────────────────────

function FormFooter({
  onCancel,
  isSubmitting,
  isSaved,
}: {
  onCancel: () => void;
  isSubmitting: boolean;
  isSaved: boolean;
}) {
  return (
    <div className="sticky bottom-0 -mx-6 mt-2 flex justify-end gap-3 border-t border-border bg-background px-6 py-4">
      <Button
        type="submit"
        form="new-claim-form"
        isLoading={isSubmitting}
      >
        {isSaved ? 'Save changes' : 'Save & Continue'}
      </Button>
      <Button
        variant={isSaved ? 'destructive' : 'outline'}
        onClick={onCancel}
      >
        {isSaved ? 'Abort claim' : 'Cancel'}
      </Button>
    </div>
  );
}
