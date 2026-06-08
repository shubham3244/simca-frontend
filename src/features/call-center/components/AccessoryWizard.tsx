import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Stepper, type StepDefinition } from '../../../components/ui/Stepper';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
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
  /** Called after Finish — caller refetches the claim / pricing-preview. */
  onComplete:       () => void;
}

/** Supported adhesive kit sizes — keyed exactly to rule.kitFlatByHours. */
const KIT_SIZE_OPTIONS = ['1', '1.5', '2', '2.5', '3'] as const;
type KitSizeKey = (typeof KIT_SIZE_OPTIONS)[number];

const STEPS: StepDefinition[] = [
  { label: 'Adhesive',  description: 'Urethane / primer kit' },
  { label: 'Moulding',  description: 'Trims & retainers' },
  { label: 'Hardware',  description: 'Clips, brackets, screws' },
];

const STEP_TO_KIND: Record<number, AccessoryKind> = {
  0: 'ADHESIVE',
  1: 'MOULDING',
  2: 'HARDWARE',
};

interface SelectedRow {
  qty:      number;
  /** ADHESIVE-only — keyed lookup into rule.kitFlatByHours.
   *  '2' = $64 in the §10 fixture. Defaults to '2' (most-common bucket). */
  kitSize?: KitSizeKey;
  price:    number;
  row:      NagsAccessoryRow;
  kind:     AccessoryKind;
}

/**
 * Sprint 3 — AccessoryWizard. 3-step stepper opened automatically after a
 * NAGS glass row is added. Each step lists the relevant accessory kind for
 * the chosen glass; CSR checks rows + sets quantity + Custom Price (NAGS
 * exposes no hardware pricing). Selections survive Skip and Back/Next.
 *
 * Finish (Next on step 2) batch-creates every selected accessory with
 * linkedToPartId = parentPartId so the orphan-warn audit can find them on
 * glass removal.
 *
 * Close (X / Esc) at any step persists nothing — the glass row stays
 * standalone, no accessories. CSR can re-open later via the parts table.
 */
export function AccessoryWizard({
  isOpen,
  onClose,
  claimIdOrRef,
  parentPartId,
  parentPartNumber,
  glassId,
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

  // Reset on each fresh open + pre-fetch the rule (for ADHESIVE pricing display).
  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setSelected({});
    setAccessoriesByStep({});
    setErrorStep({});
    setKitFlatByHours(null);
    let aborted = false;
    claimsApi.getPricingPreview(claimIdOrRef).then((preview) => {
      if (!aborted) setKitFlatByHours(preview.rule.kitFlatByHours);
    }).catch(() => {
      // Silent fallback: kit-flat display shows "—"; BE still computes the
      // correct price on Add via priceAdhesiveLine.
    });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef]);

  // Lazy-fetch accessories per step (cache once fetched).
  useEffect(() => {
    if (!isOpen) return;
    if (accessoriesByStep[step]) return; // already loaded
    const kind = STEP_TO_KIND[step];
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

  function keyOf(row: NagsAccessoryRow): string {
    return `${kind}:${row.nagsHwId ?? row.description ?? Math.random()}`;
  }

  function toggle(row: NagsAccessoryRow) {
    const k = keyOf(row);
    setSelected((prev) => {
      if (prev[k]) {
        const next = { ...prev };
        delete next[k];
        return next;
      }
      // ADHESIVE rows default to kitSize='2' (the most common urethane kit
      // size; matches the §10 fixture HAH000004). Non-adhesive rows have
      // no kitSize — the rule's kit-flat lookup doesn't apply.
      return {
        ...prev,
        [k]: {
          qty:     row.defaultQuantity,
          price:   0,
          row,
          kind,
          ...(kind === 'ADHESIVE' ? { kitSize: '2' as KitSizeKey } : {}),
        },
      };
    });
  }

  function updateSelection(row: NagsAccessoryRow, patch: Partial<Pick<SelectedRow, 'qty' | 'price' | 'kitSize'>>) {
    const k = keyOf(row);
    setSelected((prev) => {
      if (!prev[k]) return prev;
      return { ...prev, [k]: { ...prev[k], ...patch } };
    });
  }

  async function finish() {
    const items = Object.values(selected);
    if (items.length === 0) {
      onClose();
      onComplete();
      return;
    }
    setSubmitting(true);
    try {
      // Sequential POSTs — keep the audit row order stable. On
      // mid-batch failure, partial state stays persisted and is
      // surfaced via toast; FE follow-up: track succeeded/failed per
      // iteration and let CSR retry just the failures.
      for (const sel of items) {
        await claimsApi.addPart(claimIdOrRef, {
          partNumber:     sel.row.callout || sel.row.description || `${sel.kind}-${sel.row.nagsHwId ?? 'unknown'}`,
          description:    sel.row.description ?? undefined,
          quantity:       Math.max(1, Math.round(sel.qty)),
          lineType:       sel.kind,
          linkedToPartId: parentPartId,
          shopPrice:      sel.price,
          carrierPrice:   sel.price,
          listPrice:      sel.price,
          // ADHESIVE — kitSize is the bucket key into rule.kitFlatByHours
          // (1 / 1.5 / 2 / 2.5 / 3). The user picks it via a dedicated
          // Select; NOT derived from qty (qty=2 doesn't mean kitSize=2).
          ...(sel.kind === 'ADHESIVE' && sel.kitSize ? { kitSize: Number(sel.kitSize) } : {}),
        });
      }
      toast.success(`Added ${items.length} accessor${items.length === 1 ? 'y' : 'ies'} to ${parentPartNumber}`);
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

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-160 text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/50 text-left text-foreground">
                <th className="px-3 py-2 font-semibold w-10"> </th>
                <th className="px-3 py-2 font-semibold">Description</th>
                <th className="px-3 py-2 font-semibold">Callout</th>
                <th className="px-3 py-2 font-semibold text-right">Qty</th>
                {kind === 'ADHESIVE' && (
                  <th className="px-3 py-2 font-semibold text-right">Kit Size (hrs)</th>
                )}
                <th className="px-3 py-2 font-semibold text-right">Price $</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const cols = kind === 'ADHESIVE' ? 6 : 5;
                return (
                  <>
                    {loadingStep === step && (
                      <tr><td colSpan={cols} className="px-3 py-8 text-center text-muted-foreground">Loading accessories…</td></tr>
                    )}
                    {loadingStep !== step && errorStep[step] && (
                      <tr><td colSpan={cols} className="px-3 py-8 text-center text-destructive">{errorStep[step]}</td></tr>
                    )}
                    {loadingStep !== step && !errorStep[step] && rows.length === 0 && (
                      <tr><td colSpan={cols} className="px-3 py-8 text-center text-muted-foreground">
                        No {STEPS[step].label.toLowerCase()} accessories for this glass.
                      </td></tr>
                    )}
                  </>
                );
              })()}
              {loadingStep !== step && !errorStep[step] && rows.map((row) => {
                const k = keyOf(row);
                const sel = selected[k];
                const checked = Boolean(sel);
                return (
                  <tr key={k} className="border-b border-border/60 last:border-b-0">
                    <td className="px-3 py-3">
                      <Checkbox checked={checked} onChange={() => toggle(row)} />
                    </td>
                    <td className="px-3 py-3">{row.description ?? '—'}</td>
                    <td className="px-3 py-3 text-muted-foreground">{row.callout ?? '—'}</td>
                    <td className="px-3 py-3 text-right">
                      <Input
                        type="number"
                        step="1"
                        min="1"
                        disabled={!checked}
                        value={sel?.qty ?? row.defaultQuantity}
                        onChange={(e) => updateSelection(row, { qty: Number(e.target.value) })}
                        className="ml-auto w-20 text-right"
                      />
                    </td>
                    {kind === 'ADHESIVE' && (
                      <td className="px-3 py-3 text-right">
                        <Select
                          disabled={!checked}
                          value={sel?.kitSize ?? '2'}
                          onChange={(e) => updateSelection(row, { kitSize: e.target.value as KitSizeKey })}
                          className="ml-auto w-24 text-right"
                        >
                          {KIT_SIZE_OPTIONS.map((k) => (
                            <option key={k} value={k}>{k}</option>
                          ))}
                        </Select>
                      </td>
                    )}
                    <td className="px-3 py-3 text-right">
                      {kind === 'ADHESIVE' ? (
                        // Read-only computed price for ADHESIVE — BE looks up
                        // kitFlatByHours[kitSize] on Add (single source of truth).
                        <span className="font-mono text-sm">
                          {(() => {
                            const k = sel?.kitSize ?? '2';
                            const flat = kitFlatByHours?.[k];
                            return flat != null ? `$${flat.toFixed(2)}` : '—';
                          })()}
                        </span>
                      ) : (
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={!checked}
                          value={sel?.price ?? 0}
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
