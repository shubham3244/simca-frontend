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

const CALIBRATION_TYPES = [
  { value: 'CAL-STATIC',  label: 'Static',  key: 'static'  as const },
  { value: 'CAL-DYNAMIC', label: 'Dynamic', key: 'dynamic' as const },
  { value: 'CAL-DOUBLE',  label: 'Static & Dynamic (Double)', key: 'double' as const },
];

type CalibrationRule = { static: number; dynamic: number; double: number };

/**
 * Sprint 3 — Add a Calibration line. Price auto-fills from the shop's
 * pricing rule (fetched live via /pricing-preview), so a shop whose
 * calibration flats diverge from the §10 fixture (e.g. Static $200,
 * Double $450) bills correctly. Once the CSR edits the price field,
 * subsequent type changes stop overriding (`priceTouched` ref).
 *
 * Calibration lands in the Labor bucket on the invoice (confirmed by the
 * §10 fixture's $500 → Labor 714.50 jump).
 */
export function AddCalibrationModal({ isOpen, onClose, claimIdOrRef, onComplete }: Props) {
  const [type,             setType]             = useState<typeof CALIBRATION_TYPES[number]>(CALIBRATION_TYPES[2]);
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
    setType(CALIBRATION_TYPES[2]);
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
  useEffect(() => {
    if (!ruleCalibration) return;
    if (priceTouched.current) return;
    setPrice(ruleCalibration[type.key]);
  }, [type, ruleCalibration]);

  function handlePriceChange(v: number) {
    priceTouched.current = true;
    setPrice(v);
  }

  async function handleAdd() {
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Price must be a non-negative number');
      return;
    }
    setSubmitting(true);
    try {
      await claimsApi.addPart(claimIdOrRef, {
        partNumber:    type.value,
        description:   `Calibration ${type.label}`,
        lineType:      'CALIBRATION',
        quantity:      1,
        listPrice:     price,
        shopPrice:     price,
        carrierPrice:  price,
        taxable:       taxableShop || taxableCarrier,
      });
      toast.success(`${type.value} added`);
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
            Auto-filled from this shop's pricing rule. Edit to override.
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

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button onClick={handleAdd} isLoading={submitting} disabled={!ruleCalibration && !priceTouched.current}>
            Add
          </Button>
        </div>
      </div>
    </Modal>
  );
}
