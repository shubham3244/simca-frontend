import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { Checkbox } from '../../../components/ui/Checkbox';
import { claimsApi } from '../api/claims.api';

interface Props {
  isOpen:       boolean;
  onClose:      () => void;
  claimIdOrRef: string;
  onComplete:   () => void;
}

/** kind drives the modal behaviour: 'default' is the CSR's normal pick
 *  (type confirmed later by the workshop's calibration report), 'specific'
 *  shows the report-required hint, 'none' records an explicit opt-out
 *  (CAL-NONE line at $0 — the BE banner/PDF logic treats it as "CSR said
 *  no calibration", distinct from "CSR never addressed it"). */
const CALIBRATION_TYPES = [
  { value: 'CAL-DEFAULT', label: 'Default — type confirmed by calibration report', ruleKey: 'dynamic' as const, kind: 'default'  as const },
  { value: 'CAL-STATIC',  label: 'Static',                                         ruleKey: 'static'  as const, kind: 'specific' as const },
  { value: 'CAL-DYNAMIC', label: 'Dynamic',                                        ruleKey: 'dynamic' as const, kind: 'specific' as const },
  { value: 'CAL-DOUBLE',  label: 'Static & Dynamic (Double)',                      ruleKey: 'double'  as const, kind: 'specific' as const },
  { value: 'CAL-NONE',    label: 'No Calibration',                                 ruleKey: null,               kind: 'none'     as const },
];

type CalibrationRule = { static: number; dynamic: number; double: number };

/**
 * Sprint 3 — Add a Calibration line. Price auto-fills from the shop's
 * pricing rule (fetched live via /pricing-preview), so a shop whose
 * calibration flats diverge from the §10 fixture (e.g. Static $200,
 * Double $450) bills correctly. Once the CSR edits the price field,
 * subsequent type changes stop overriding (`priceTouched` ref).
 *
 * Default is "No Calibration" (CAL-NONE): opening this modal doesn't
 * presume a calibration is needed — the CSR actively picks a type only
 * when one applies. CAL-DEFAULT is still selectable: the CSR can't pick
 * static/dynamic/double (that comes from the workshop's calibration
 * report), so "Default" bills the Dynamic rate until the report confirms
 * the type; specific types show a report-required hint.
 *
 * Calibration lands in the Labor bucket on the invoice (confirmed by the
 * §10 fixture's $500 → Labor 714.50 jump).
 */
export function AddCalibrationModal({ isOpen, onClose, claimIdOrRef, onComplete }: Props) {
  const [type,             setType]             = useState<typeof CALIBRATION_TYPES[number]>(CALIBRATION_TYPES[4]); // CAL-NONE
  const [price,            setPrice]            = useState<number>(0);
  const [taxableShop,      setTaxableShop]      = useState(true);
  const [taxableCarrier,   setTaxableCarrier]   = useState(true);
  const [submitting,       setSubmitting]       = useState(false);
  const [ruleCalibration,  setRuleCalibration]  = useState<CalibrationRule | null>(null);
  const [ruleError,        setRuleError]        = useState<string | null>(null);
  const priceTouched = useRef(false);

  // Reset every open + fetch the LIVE rule.calibration from pricing-preview.
  useEffect(() => {
    if (!isOpen) return;
    setType(CALIBRATION_TYPES[4]); // CAL-NONE — don't presume a calibration is needed
    setPrice(0);
    setTaxableShop(true);
    setTaxableCarrier(true);
    setRuleCalibration(null);
    setRuleError(null);
    priceTouched.current = false;

    let aborted = false;
    claimsApi
      .getPricingPreview(claimIdOrRef)
      .then((preview) => {
        if (aborted) return;
        setRuleCalibration(preview.rule.calibration);
      })
      .catch((err: unknown) => {
        if (aborted) return;
        const message = err instanceof Error ? err.message : 'Failed to load pricing rule';
        setRuleError(message);
        // Do NOT silently fall back to fixture values — that's how shops
        // get mis-billed. Surface the error and require manual entry.
      });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef]);

  // Sync price to rule when type changes UNLESS the user has manually edited.
  // CAL-NONE always forces $0 (it's an explicit opt-out, not a billed line).
  useEffect(() => {
    if (type.ruleKey === null) {
      setPrice(0);
      return;
    }
    if (!ruleCalibration) return;
    if (priceTouched.current) return;
    setPrice(ruleCalibration[type.ruleKey]);
  }, [type, ruleCalibration]);

  function handlePriceChange(v: number) {
    priceTouched.current = true;
    setPrice(v);
  }

  async function handleAdd() {
    const isNone = type.kind === 'none';
    if (!isNone && (!Number.isFinite(price) || price < 0)) {
      toast.error('Price must be a non-negative number');
      return;
    }
    const finalPrice = isNone ? 0 : price;
    const description =
      type.kind === 'none'    ? 'No calibration required — confirmed by CSR' :
      type.kind === 'default' ? 'Calibration (type to be confirmed)' :
      `Calibration ${type.label}`;

    setSubmitting(true);
    try {
      await claimsApi.addPart(claimIdOrRef, {
        partNumber:    type.value,
        description,
        lineType:      'CALIBRATION',
        quantity:      1,
        listPrice:     finalPrice,
        shopPrice:     finalPrice,
        carrierPrice:  finalPrice,
        taxable:       isNone ? false : (taxableShop || taxableCarrier),
      });
      toast.success(isNone ? 'No Calibration recorded' : `${type.value} added`);
      onClose();
      onComplete();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to add calibration';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Calibration" maxWidth="md">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-5">
        <Select
          data-autofocus
          label="Calibration type"
          value={type.value}
          onChange={(e) => {
            const next = CALIBRATION_TYPES.find((c) => c.value === e.target.value);
            if (next) setType(next);
          }}
        >
          {CALIBRATION_TYPES.map((c) => (
            <option key={c.value} value={c.value}>{c.label} ({c.value})</option>
          ))}
        </Select>

        {type.kind === 'specific' && (
          <p className="-mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            A specific type should be backed by the workshop&apos;s calibration
            report. If the report isn&apos;t on file yet, use{' '}
            <span className="font-semibold">Default</span> — the type is
            confirmed later.
          </p>
        )}

        {type.kind === 'none' ? (
          <p className="text-sm text-muted-foreground">
            Records that no calibration is required on this claim ($0 line).
            The workshop won&apos;t see the calibration-required banner.
          </p>
        ) : (
          <>
            <Input
              label="Price"
              type="number"
              step="0.01"
              min="0"
              value={price}
              onChange={(e) => handlePriceChange(Number(e.target.value))}
            />
            {ruleError ? (
              <p className="-mt-2 text-xs text-destructive">
                Couldn't load shop pricing rule ({ruleError}). Enter the calibration price manually.
              </p>
            ) : ruleCalibration ? (
              <p className="-mt-2 text-xs text-muted-foreground">
                {type.kind === 'default'
                  ? "Auto-filled with this shop's Dynamic rate — adjusted when the report confirms the type. Edit to override."
                  : "Auto-filled from this shop's pricing rule. Edit to override."}
              </p>
            ) : (
              <p className="-mt-2 text-xs text-muted-foreground">Loading rule defaults…</p>
            )}

            <div className="flex flex-col gap-2">
              <Checkbox
                label="Taxable — Primary Tax (Federal)"
                checked={taxableShop}
                onChange={(e) => setTaxableShop(e.target.checked)}
              />
              <Checkbox
                label="Taxable — Secondary Tax"
                checked={taxableCarrier}
                onChange={(e) => setTaxableCarrier(e.target.checked)}
              />
            </div>
          </>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button
            onClick={handleAdd}
            isLoading={submitting}
            disabled={type.kind !== 'none' && !ruleCalibration && !priceTouched.current}
          >
            Add
          </Button>
        </div>
      </div>
    </Modal>
  );
}
