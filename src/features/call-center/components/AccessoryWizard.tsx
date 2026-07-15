import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Stepper, type StepDefinition } from '../../../components/ui/Stepper';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import {
  claimsApi,
  type AccessoryKind,
  type NagsAccessoryRow,
} from '../api/claims.api';

interface Props {
  isOpen:           boolean;
  onClose:          () => void;
  claimIdOrRef:     string;
  parentPartId:     string;
  parentPartNumber: string;
  /** NAGS_GLASS_ID (NVarChar(7), e.g. "FW04260") of the parent glass row. */
  glassId:          string;
  /** Parent glass description (e.g. "Green Tint Windshield (Solar, Rain
   *  Sensor, LDWS)"). Used to detect ADAS features so we can render an
   *  inline hint on the Calibration step. Optional — when absent the hint
   *  is suppressed silently. */
  parentDescription?: string | null;
  /** Called after Finish — caller refetches the claim / pricing-preview. */
  onComplete:       () => void;
}

/** Supported adhesive kit sizes — keyed exactly to rule.kitFlatByHours.
 *  These are the buckets the BE recognises; any other value would land in
 *  the "no kit-flat found" branch and price at $0. */
const KIT_SIZE_OPTIONS = ['1', '1.5', '2', '2.5', '3'] as const;

const STEPS: StepDefinition[] = [
  { label: 'Adhesive',    description: 'Urethane / primer kit' },
  { label: 'Moulding',    description: 'Trims & retainers' },
  { label: 'Hardware',    description: 'Clips, brackets, screws' },
  { label: 'Calibration', description: 'ADAS recalibration' },
];

const STEP_TO_KIND: Record<number, AccessoryKind | null> = {
  0: 'ADHESIVE',
  1: 'MOULDING',
  2: 'HARDWARE',
  3: null, // Calibration is a radio choice, not a NAGS accessory list.
};

const CALIBRATION_STEP_IDX = 3;

/** Calibration choice on Step 4. Maps to rule.calibration.{static,dynamic,double}
 *  on the BE. 'none' explicitly skips the line (default) — distinct from
 *  closing the wizard without finishing. 'default' adds a CAL-DEFAULT line
 *  billed at the Dynamic rate — the CSR knows calibration is needed but the
 *  type comes later from the workshop's calibration report. */
type CalibrationChoice = 'none' | 'default' | 'static' | 'dynamic' | 'double';

const CALIBRATION_OPTIONS: Array<{
  value:      CalibrationChoice;
  label:      string;
  partNumber: string | null;
  description: string;
  /** Which rule.calibration rate prices this choice (null = no line). */
  ruleKey:    'static' | 'dynamic' | 'double' | null;
}> = [
  { value: 'none',    label: 'No Calibration',          partNumber: null,          description: '', ruleKey: null },
  { value: 'default', label: 'Default — type confirmed by calibration report', partNumber: 'CAL-DEFAULT', description: 'Calibration (type to be confirmed)', ruleKey: 'dynamic' },
  { value: 'static',  label: 'Static',                  partNumber: 'CAL-STATIC',  description: 'Calibration Static', ruleKey: 'static' },
  { value: 'dynamic', label: 'Dynamic',                 partNumber: 'CAL-DYNAMIC', description: 'Calibration Dynamic', ruleKey: 'dynamic' },
  { value: 'double',  label: 'Dual (Static & Dynamic)', partNumber: 'CAL-DOUBLE',  description: 'Calibration Static & Dynamic (Double)', ruleKey: 'double' },
];

/** ADAS feature tokens that imply calibration is typically required. The
 *  hint matches case-insensitively against the parent glass description
 *  (e.g. "(Solar, Rain Sensor, Acoustic Interlayer, LDWS)"). */
const ADAS_HINT_TOKENS = ['LDWS', 'Lane Departure', 'Rain Sensor', 'HUD', 'Heads Up', 'ADAS'];
function hasAdasFeatures(description: string | null | undefined): boolean {
  if (!description) return false;
  const lower = description.toLowerCase();
  return ADAS_HINT_TOKENS.some((token) => lower.includes(token.toLowerCase()));
}

interface SelectedRow {
  /** Quantity for Job — what NAGS says the CSR needs.
   *  - ADHESIVE: decimal kit-size hours (1 / 1.5 / 2 / 2.5 / 3) — keyed lookup
   *    into rule.kitFlatByHours; defaults to 2 (most-common bucket).
   *  - MOULDING / HARDWARE: integer count; defaults to row.defaultQuantity. */
  qty:    number;
  /** Custom override price. Only meaningful for non-adhesive rows since
   *  ADHESIVE pricing comes from rule.kitFlatByHours at the BE. */
  price:  number;
  row:    NagsAccessoryRow;
  kind:   AccessoryKind;
}

/**
 * Sprint 3.9 — AccessoryWizard. 4-step stepper opened automatically after a
 * NAGS glass row is added:
 *   1. Adhesive  — checkbox list of NAGS adhesive SKUs
 *   2. Moulding  — checkbox list of NAGS moulding SKUs
 *   3. Hardware  — checkbox list of NAGS hardware SKUs
 *   4. Calibration — radio choice (No / Static / Dynamic / Dual)
 *
 * Calibration default is "No Calibration" — the lowest-friction happy
 * path. When the parent glass has ADAS features (LDWS / Rain Sensor / HUD)
 * we surface an inline hint nudging the CSR to consider one of the three
 * calibration types; we deliberately do NOT auto-select because the
 * decision between static/dynamic/dual is not 100% derivable from glass
 * features alone (per product call with Akash, 2026-06-08).
 *
 * Finish (Next on step 3) batch-creates every selected accessory + an
 * optional CALIBRATION line, all with linkedToPartId = parentPartId so the
 * orphan-warn audit can find them on glass removal. Pricing for calibration
 * comes from rule.calibration on the BE (already pre-fetched for adhesive
 * kit-flat display).
 *
 * Close (X / Esc) at any step persists nothing — the glass row stays
 * standalone, no accessories. CSR can re-open the standalone
 * AddCalibrationModal later as a rescue path.
 */
export function AccessoryWizard({
  isOpen,
  onClose,
  claimIdOrRef,
  parentPartId,
  parentPartNumber,
  glassId,
  parentDescription,
  onComplete,
}: Props) {
  const [step, setStep] = useState(0);
  const [accessoriesByStep, setAccessoriesByStep] = useState<Record<number, NagsAccessoryRow[]>>({});
  const [loadingStep,       setLoadingStep]       = useState<number | null>(null);
  const [errorStep,         setErrorStep]         = useState<Record<number, string | null>>({});
  /** Keyed by `${kind}:${nagsHwId}`. */
  const [selected,          setSelected]          = useState<Record<string, SelectedRow>>({});
  const [submitting,        setSubmitting]        = useState(false);
  /** Rule's kit-flat lookup table — loaded once on wizard open. Powers the
   *  live ADHESIVE kit-flat display. */
  const [kitFlatByHours,    setKitFlatByHours]    = useState<Record<string, number> | null>(null);
  /** Rule's calibration flat prices — loaded once on wizard open. Powers the
   *  live price display on the Calibration step. Same fetch as kitFlatByHours
   *  (single /pricing-preview round-trip). */
  const [calibrationRule,   setCalibrationRule]   = useState<{ static: number; dynamic: number; double: number } | null>(null);
  /** CSR's pick on the Calibration step. Defaults to 'none' so the happy
   *  path is one-click Finish through to no calibration. */
  const [calibrationChoice, setCalibrationChoice] = useState<CalibrationChoice>('none');

  // Reset on each fresh open + pre-fetch the rule (for ADHESIVE + CALIBRATION pricing display).
  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setSelected({});
    setAccessoriesByStep({});
    setErrorStep({});
    setKitFlatByHours(null);
    setCalibrationRule(null);
    setCalibrationChoice('none');
    let aborted = false;
    claimsApi.getPricingPreview(claimIdOrRef).then((preview) => {
      if (aborted) return;
      setKitFlatByHours(preview.rule.kitFlatByHours);
      setCalibrationRule({
        static:  preview.rule.calibration.static,
        dynamic: preview.rule.calibration.dynamic,
        double:  preview.rule.calibration.double,
      });
    }).catch(() => {
      // Silent fallback: kit-flat display shows "—"; calibration prices show
      // "—" and CSR can still proceed with "No Calibration". BE still
      // computes the correct price on Add via priceAdhesiveLine /
      // priceCalibrationLine when a non-none choice is sent.
    });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef]);

  // Lazy-fetch accessories per step (cache once fetched). Skip on the
  // Calibration step — it has no NAGS accessory list, just the rule.
  useEffect(() => {
    if (!isOpen) return;
    const kind = STEP_TO_KIND[step];
    if (kind === null) return; // Calibration step — no fetch needed.
    if (accessoriesByStep[step]) return; // already loaded
    let aborted = false;
    setLoadingStep(step);
    setErrorStep((prev) => ({ ...prev, [step]: null }));
    claimsApi
      .getNagsAccessories(claimIdOrRef, glassId, kind)
      .then((rows) => {
        if (aborted) return;
        setAccessoriesByStep((prev) => ({ ...prev, [step]: rows }));
      })
      .catch((err: unknown) => {
        if (aborted) return;
        const message = err instanceof Error ? err.message : 'Failed to load accessories';
        setErrorStep((prev) => ({ ...prev, [step]: message }));
      })
      .finally(() => {
        if (aborted) return;
        setLoadingStep((prev) => (prev === step ? null : prev));
      });
    return () => { aborted = true; };
  }, [isOpen, step, glassId, claimIdOrRef, accessoriesByStep]);

  const kind = STEP_TO_KIND[step];
  const rows = accessoriesByStep[step] ?? [];
  const isCalibrationStep = step === CALIBRATION_STEP_IDX;
  const showAdasHint = isCalibrationStep && hasAdasFeatures(parentDescription);

  function keyOf(row: NagsAccessoryRow): string {
    return `${kind}:${row.nagsHwId ?? row.description ?? Math.random()}`;
  }

  function toggle(row: NagsAccessoryRow) {
    // The Calibration step (kind === null) renders a radio group, not the
    // checkbox table, so toggle() can't fire there — but TypeScript can't
    // see that, and SelectedRow.kind must be a real AccessoryKind for the
    // POST in finish(). Guard explicitly.
    if (kind === null) return;
    const selectedKind = kind;
    const k = keyOf(row);
    setSelected((prev) => {
      if (prev[k]) {
        const next = { ...prev };
        delete next[k];
        return next;
      }
      // ADHESIVE: default qty=2 (kit-flat bucket key matching §10 fixture).
      // Other kinds: default qty=row.defaultQuantity from NAGS catalog
      // (e.g. moulding qty=2, hardware qty=1).
      const defaultQty = selectedKind === 'ADHESIVE'
        ? 2
        : Math.max(1, row.defaultQuantity);
      return {
        ...prev,
        [k]: {
          qty: defaultQty,
          // Pre-fill moulding/hardware with the NAGS list price so the CSR isn't
          // asked to price parts they don't handle (adhesive is rule-priced at
          // the BE → this value is ignored there). Still overridable.
          price: selectedKind === 'ADHESIVE' ? 0 : (row.price ?? 0),
          row,
          kind: selectedKind,
        },
      };
    });
  }

  function updateSelection(row: NagsAccessoryRow, patch: Partial<Pick<SelectedRow, 'qty' | 'price'>>) {
    const k = keyOf(row);
    setSelected((prev) => {
      if (!prev[k]) return prev;
      return { ...prev, [k]: { ...prev[k], ...patch } };
    });
  }

  async function finish() {
    const items = Object.values(selected);
    const wantsCalibration = calibrationChoice !== 'none';
    if (items.length === 0 && !wantsCalibration) {
      onClose();
      onComplete();
      return;
    }
    setSubmitting(true);
    try {
      // Sequential POSTs — keep the audit row order stable. On
      // mid-batch failure, partial state stays persisted and is
      // surfaced via toast.
      //
      // Quantity-for-Job model (Sprint 3.5):
      //   - ADHESIVE: qty IS the kit-flat lookup key (1/1.5/2/2.5/3).
      //     Pass kitSize=qty, quantity=1. BE looks up the rule's flat price.
      //   - MOULDING / HARDWARE: qty is the integer count. Pass quantity=qty,
      //     no kitSize.
      for (const sel of items) {
        // Prefer NAGS_HW_ID (e.g. "HAH000004", "GGG DW2194 BTM") as the
        // partNumber — that's what insurer/supplier recognise. Falls back
        // to callout position, then description, then a synthetic label.
        const partNumber = sel.row.nagsHwId
          || sel.row.callout
          || sel.row.description
          || `${sel.kind}-unknown`;
        await claimsApi.addPart(claimIdOrRef, {
          partNumber,
          description:    sel.row.description ?? undefined,
          quantity:       sel.kind === 'ADHESIVE' ? 1 : Math.max(1, Math.round(sel.qty)),
          lineType:       sel.kind,
          linkedToPartId: parentPartId,
          shopPrice:      sel.price,
          carrierPrice:   sel.price,
          listPrice:      sel.price,
          ...(sel.kind === 'ADHESIVE' ? { kitSize: sel.qty } : {}),
        });
      }
      // Sprint 3.9 — CALIBRATION line POST. Pricing comes from rule.calibration
      // (already pre-fetched into calibrationRule); BE re-applies the same
      // rule in priceCalibrationLine so passing the price is for FE display
      // parity with AddCalibrationModal, not authoritative. linkedToPartId
      // ties the calibration to the parent glass so orphan-audit catches it
      // on glass removal.
      if (wantsCalibration) {
        const opt = CALIBRATION_OPTIONS.find((o) => o.value === calibrationChoice);
        const price = (opt?.ruleKey && calibrationRule?.[opt.ruleKey]) || 0;
        if (opt && opt.partNumber) {
          await claimsApi.addPart(claimIdOrRef, {
            partNumber:     opt.partNumber,
            description:    opt.description,
            lineType:       'CALIBRATION',
            quantity:       1,
            linkedToPartId: parentPartId,
            listPrice:      price,
            shopPrice:      price,
            carrierPrice:   price,
            taxable:        true,
          });
        }
      }
      const calibrationSuffix = wantsCalibration ? ' + calibration' : '';
      if (items.length > 0) {
        toast.success(`Added ${items.length} accessor${items.length === 1 ? 'y' : 'ies'}${calibrationSuffix} to ${parentPartNumber}`);
      } else if (wantsCalibration) {
        toast.success(`Added calibration to ${parentPartNumber}`);
      }
      onClose();
      onComplete();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to add accessories';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    if (step < STEPS.length - 1) setStep(step + 1);
    else finish();
  }
  function back() {
    if (step > 0) setStep(step - 1);
  }
  function skipStep() {
    if (step < STEPS.length - 1) setStep(step + 1);
    else finish();
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Accessories for ${parentPartNumber}`} maxWidth="3xl">
      {/* Same overflow plumbing as AddNagsModal — flex-1 + min-h-0 + scroll
          on the table region so long accessory lists don't push the modal
          past the viewport. */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 p-5">
        <Stepper steps={STEPS} currentStep={step} />

        {isCalibrationStep ? (
          // ── Calibration step (radio choice, not a NAGS table) ─────────────
          // Default is "No Calibration" so the happy path is a single Finish
          // click through. The static/dynamic/dual decision belongs to the
          // WORKSHOP's technician, not the CSR (Akash, 2026-06-10: "CSR
          // cannot approve for calibration since CSR does not have
          // knowledge in technician field") — a CSR only sets a type here
          // when the workshop has communicated it. Auto-deriving the type
          // from glass features was considered and rejected: a real Autel
          // post-scan report showed a lane-camera (LDWS) vehicle getting a
          // STATIC calibration, where a naive "LDWS → dynamic" mapping
          // would have guessed wrong. OEM procedure decides, not glass
          // flags. CSR's actual approval role happens later, after the
          // calibration certificate is uploaded (v2 upload flow).
          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border p-5">
            {showAdasHint && (
              <div
                role="note"
                className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              >
                <span className="font-semibold">ADAS features detected on this glass</span>
                {' — '}calibration is typically required. The workshop&apos;s technician
                determines the type — pick{' '}
                <span className="font-semibold">&quot;Default&quot;</span> and the type is
                confirmed later by the calibration report. Only set a specific type if
                the workshop already confirmed it.
              </div>
            )}
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold text-foreground">Calibration type</legend>
              {CALIBRATION_OPTIONS.map((opt) => {
                const checked = calibrationChoice === opt.value;
                const price   = opt.ruleKey ? calibrationRule?.[opt.ruleKey] : undefined;
                const priceLabel =
                  opt.value === 'none'
                    ? ''
                    : price != null
                      ? `$${price.toFixed(2)}`
                      : '—';
                return (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-center justify-between rounded-md border px-3 py-2.5 text-sm transition ${
                      checked
                        ? 'border-primary bg-primary/5 text-foreground'
                        : 'border-border bg-background text-foreground hover:border-primary/50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="calibration-choice"
                        value={opt.value}
                        checked={checked}
                        onChange={() => setCalibrationChoice(opt.value)}
                        className="h-4 w-4 cursor-pointer accent-primary"
                      />
                      <span className="font-medium">{opt.label}</span>
                      {opt.partNumber && (
                        <span className="font-mono text-xs text-muted-foreground">{opt.partNumber}</span>
                      )}
                    </span>
                    {opt.value !== 'none' && (
                      <span className="font-mono text-sm text-muted-foreground">{priceLabel}</span>
                    )}
                  </label>
                );
              })}
            </fieldset>
            {calibrationChoice !== 'none' && (
              // The CSR just committed the workshop to producing proof —
              // surface that consequence at the moment of choice. Mirrors
              // the amber banner the workshop sees on their work order
              // ("PROOF OF SUCCESSFUL CALIBRATION REQUIRED WITH FINAL
              // INVOICE"). Informational only in v1 — the upload + approve
              // flow is v2.
              <div
                role="note"
                className="mt-3 flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900"
              >
                <svg
                  className="mt-0.5 size-3.5 shrink-0 text-blue-600"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>
                  A calibration report (proof of successful calibration) will be
                  required from the workshop with the final invoice. This
                  requirement will appear on their work order.
                </span>
              </div>
            )}
            {!calibrationRule && (
              <p className="mt-3 text-xs text-muted-foreground">Loading shop pricing rule…</p>
            )}
          </div>
        ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-192 text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/50 text-left text-foreground">
                <th className="px-3 py-2 font-semibold w-10"> </th>
                <th className="px-3 py-2 font-semibold whitespace-nowrap">Part Number</th>
                <th className="px-3 py-2 font-semibold">Description</th>
                <th className="px-3 py-2 font-semibold">Manufacturer</th>
                <th className="px-3 py-2 font-semibold">Callout</th>
                <th className="px-3 py-2 font-semibold text-right">Quantity for Job</th>
                <th className="px-3 py-2 font-semibold text-right">Price $</th>
              </tr>
            </thead>
            <tbody>
              {loadingStep === step && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Loading accessories…</td></tr>
              )}
              {loadingStep !== step && errorStep[step] && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-destructive">{errorStep[step]}</td></tr>
              )}
              {loadingStep !== step && !errorStep[step] && rows.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                  No {STEPS[step].label.toLowerCase()} accessories for this glass.
                </td></tr>
              )}
              {loadingStep !== step && !errorStep[step] && rows.map((row) => {
                const k = keyOf(row);
                const sel = selected[k];
                const checked = Boolean(sel);
                return (
                  <tr
                    key={k}
                    role="checkbox"
                    aria-checked={checked}
                    tabIndex={0}
                    onClick={() => toggle(row)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(row); }
                    }}
                    className={`cursor-pointer border-b border-border/60 outline-none transition last:border-b-0 ${checked ? 'bg-primary/10' : 'hover:bg-secondary/40'}`}
                  >
                    <td className="px-3 py-3">
                      <span
                        aria-hidden="true"
                        className={`flex size-4 items-center justify-center rounded border transition ${checked ? 'border-primary bg-primary text-white' : 'border-muted-foreground/40'}`}
                      >
                        {checked && (
                          <svg className="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">
                      {row.nagsHwId ?? '—'}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <span>{row.description ?? '—'}</span>
                        {row.hasNotes && (
                          <span
                            className="text-xs italic text-muted-foreground"
                            title="This accessory has NAGS notes — viewing in a future update"
                          >
                            (notes)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">{row.manufacturer ?? '—'}</td>
                    <td className="px-3 py-3 text-muted-foreground">{row.callout ?? '—'}</td>
                    <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      {kind === 'ADHESIVE' ? (
                        // Adhesive: Quantity for Job IS the kit-size bucket key
                        // into rule.kitFlatByHours. Select to enforce valid keys.
                        <Select
                          disabled={!checked}
                          value={String(sel?.qty ?? 2)}
                          onChange={(e) => updateSelection(row, { qty: Number(e.target.value) })}
                          className="ml-auto w-24 text-right"
                        >
                          {KIT_SIZE_OPTIONS.map((k) => (
                            <option key={k} value={k}>{k}</option>
                          ))}
                        </Select>
                      ) : (
                        // Moulding/Hardware: integer count from NAGS QTY column.
                        <Input
                          type="number"
                          step="1"
                          min="1"
                          disabled={!checked}
                          value={sel?.qty ?? row.defaultQuantity}
                          onChange={(e) => updateSelection(row, { qty: Number(e.target.value) })}
                          className="ml-auto w-20 text-right"
                        />
                      )}
                    </td>
                    <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      {kind === 'ADHESIVE' ? (
                        // Read-only — BE applies rule.kitFlatByHours[qty] on Add.
                        <span className="font-mono text-sm">
                          {(() => {
                            const flat = kitFlatByHours?.[String(sel?.qty ?? 2)];
                            return flat != null ? `$${flat.toFixed(2)}` : '—';
                          })()}
                        </span>
                      ) : (
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={!checked}
                          // Show the NAGS list price as the default even before the
                          // row is checked, so the CSR sees a real price (not $0) and
                          // never has to key one in for a part they don't handle.
                          value={sel?.price ?? row.price ?? 0}
                          onChange={(e) => updateSelection(row, { price: Number(e.target.value) })}
                          className="ml-auto w-24 text-right"
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}

        <div className="flex items-center justify-between">
          <Button variant="ghost" onClick={skipStep} disabled={submitting}>
            Skip {STEPS[step].label.toLowerCase()}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={back} disabled={step === 0 || submitting}>
              Back
            </Button>
            <Button onClick={next} isLoading={submitting}>
              {step === STEPS.length - 1 ? 'Finish' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
