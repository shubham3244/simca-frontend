import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Checkbox } from '../../../components/ui/Checkbox';
import { claimsApi, type AddPartInput } from '../api/claims.api';
import type { ApiErrorResponse } from '../../../types/api.types';

interface AddCustomPartModalProps {
  isOpen:       boolean;
  onClose:      () => void;
  claimIdOrRef: string;
  /** Called after a successful add — host refreshes parts + totals. */
  onComplete:   () => void;
}

// Line types a CSR can attach to a manual (non-NAGS) part. The NAGS accessory
// wizard — which normally tags a line MOULDING/HARDWARE/ADHESIVE and lets the
// backend rule-price it — is gated on a resolved vehicle/body-style, so when it's
// off the app steers CSRs here (NewClaimPage: "add mouldings via Add Custom Part").
// Carrying the real line type means a custom moulding/adhesive still lands with
// the right type and picks up the carrier rule's flat rate (backend auto-prices it
// when the shop price is left at $0) instead of a silent $0 'OTHER' sundry. OTHER
// stays the generic, never-rule-priced fallback.
type CustomLineType = Extract<
  NonNullable<AddPartInput['lineType']>,
  'OTHER' | 'MOULDING' | 'HARDWARE' | 'ADHESIVE' | 'RAIN_SENSOR' | 'GEL_PAD' | 'RAIN_PAD' | 'CLIP'
>;
const CUSTOM_LINE_TYPES: ReadonlyArray<{ value: CustomLineType; label: string }> = [
  { value: 'OTHER',       label: 'Other / sundry' },
  { value: 'ADHESIVE',    label: 'Adhesive (urethane kit)' },
  { value: 'MOULDING',    label: 'Moulding' },
  { value: 'HARDWARE',    label: 'Hardware' },
  { value: 'CLIP',        label: 'Clip / clip kit' },
  { value: 'RAIN_SENSOR', label: 'Rain sensor' },
  { value: 'GEL_PAD',     label: 'Gel pad' },
  { value: 'RAIN_PAD',    label: 'Rain pad' },
];

// Accessory types the backend rule-prices from their own MoneySpec when the CSR
// leaves Shop Price at $0 (mirrors accessorySpecFor on the server).
const RULE_PRICED_ACCESSORIES: ReadonlyArray<CustomLineType> = [
  'MOULDING', 'HARDWARE', 'RAIN_SENSOR', 'GEL_PAD', 'RAIN_PAD', 'CLIP',
];

// The backend rule-prices adhesive from kitFlatByHours[kitSize]; our seed uses a
// flat kit (every size = the same rate), so a default size of 1 resolves to the
// carrier's adhesive rate. A CSR who types an explicit price still overrides it.
const DEFAULT_ADHESIVE_KIT_SIZE = 1;

/**
 * Sprint 3 — Add Custom Part. For lines that aren't in the NAGS catalog:
 * sundries, shop supplies, OEM-direct parts, one-off charges, and — when the
 * NAGS accessory wizard is unavailable — mouldings / adhesive / hardware. The
 * line-type selector routes those to the right bucket so the backend can rule-price
 * a $0 moulding/adhesive instead of leaving it at $0 (adhesive also carries a
 * default kit size so kitFlatByHours resolves). Audits by the chosen type.
 *
 * Pricing: carrierPrice mirrors shopPrice automatically — per Julie
 * (2026-06-10) the insurer currently receives the shop price; the spread
 * model where they diverge is future work. The CSR therefore only enters
 * List + Shop.
 */
export function AddCustomPartModal({
  isOpen,
  onClose,
  claimIdOrRef,
  onComplete,
}: AddCustomPartModalProps) {
  const [partNumber,  setPartNumber]  = useState('');
  const [description, setDescription] = useState('');
  const [lineType,    setLineType]    = useState<CustomLineType>('OTHER');
  const [quantity,    setQuantity]    = useState('1');
  const [taxable,     setTaxable]     = useState(true);
  const [listPrice,   setListPrice]   = useState('0');
  const [shopPrice,   setShopPrice]   = useState('0');
  const [submitting,  setSubmitting]  = useState(false);
  // Mirror listPrice → shopPrice until the CSR edits shopPrice directly.
  // Most custom lines are sold at list, so this saves a duplicate entry;
  // the moment shopPrice is touched the mirroring stops.
  const shopPriceTouched = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setPartNumber('');
    setDescription('');
    setLineType('OTHER');
    setQuantity('1');
    setTaxable(true);
    setListPrice('0');
    setShopPrice('0');
    shopPriceTouched.current = false;
  }, [isOpen]);

  function handleListPriceChange(v: string) {
    setListPrice(v);
    if (!shopPriceTouched.current) setShopPrice(v);
  }

  function handleShopPriceChange(v: string) {
    shopPriceTouched.current = true;
    setShopPrice(v);
  }

  async function handleAdd() {
    const trimmedPartNumber = partNumber.trim();
    if (!trimmedPartNumber) {
      toast.error('Part number is required');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      toast.error('Quantity must be a whole number of at least 1');
      return;
    }
    const list = Number(listPrice);
    const shop = Number(shopPrice);
    if (!Number.isFinite(list) || list < 0 || !Number.isFinite(shop) || shop < 0) {
      toast.error('Prices must be non-negative numbers');
      return;
    }

    setSubmitting(true);
    try {
      await claimsApi.addPart(claimIdOrRef, {
        partNumber:   trimmedPartNumber,
        description:  description.trim() || undefined,
        quantity:     qty,
        taxable,
        lineType,
        listPrice:    list,
        shopPrice:    shop,
        carrierPrice: shop, // carrier = shop today (Julie, 2026-06-10)
        // Adhesive is rule-priced from kitFlatByHours[kitSize]; send a default
        // size so a $0 adhesive resolves to the carrier's rate (backend only
        // auto-prices when shopPrice is left at 0). Omitted for other types.
        ...(lineType === 'ADHESIVE' ? { kitSize: DEFAULT_ADHESIVE_KIT_SIZE } : {}),
      });
      toast.success(`${trimmedPartNumber} added`);
      onClose();
      onComplete();
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'Failed to add custom part. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Custom Part" maxWidth="md">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-5">
        <p className="text-sm text-muted-foreground">
          For parts and charges not in the NAGS catalog — OEM-direct glass,
          shop supplies, one-off items.
        </p>

        <Input
          data-autofocus
          label="Part Number"
          placeholder="e.g. OEM-73111-TBA or SUPPLIES-001"
          value={partNumber}
          onChange={(e) => setPartNumber(e.target.value)}
        />

        <Input
          label="Description"
          placeholder="What is this line for?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <Select
          label="Line type"
          value={lineType}
          onChange={(e) => setLineType(e.target.value as CustomLineType)}
          helperText={
            lineType === 'ADHESIVE'
              ? 'Leave Shop Price at $0 to auto-apply the carrier rule’s adhesive kit rate.'
              : RULE_PRICED_ACCESSORIES.includes(lineType)
                ? 'Leave Shop Price at $0 to auto-apply the carrier rule’s rate for this item (if configured); otherwise enter it manually.'
                : 'Generic line — priced from the values you enter below.'
          }
        >
          {CUSTOM_LINE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </Select>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Quantity"
            type="number"
            step="1"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
          <div className="flex items-end pb-2">
            <Checkbox
              label="Taxable"
              checked={taxable}
              onChange={(e) => setTaxable(e.target.checked)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="List Price"
            type="number"
            step="0.01"
            min="0"
            value={listPrice}
            onChange={(e) => handleListPriceChange(e.target.value)}
          />
          <Input
            label="Shop Price"
            type="number"
            step="0.01"
            min="0"
            value={shopPrice}
            onChange={(e) => handleShopPriceChange(e.target.value)}
          />
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          Shop price mirrors list price until you edit it. The insurer is
          billed the shop price.
        </p>

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleAdd} isLoading={submitting}>
            Add Part
          </Button>
        </div>
      </div>
    </Modal>
  );
}
