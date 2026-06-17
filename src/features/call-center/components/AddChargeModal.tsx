import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { claimsApi } from '../api/claims.api';
import type { ApiErrorResponse } from '../../../types/api.types';

/** The three "charges row" buttons share this modal — what differs is copy
 *  and which endpoint the amount posts to. */
export type ChargeKind = 'BUY_BACK' | 'LABOUR' | 'REBATE';

interface AddChargeModalProps {
  isOpen:       boolean;
  onClose:      () => void;
  claimIdOrRef: string;
  kind:         ChargeKind;
  /** Claim's deductible — buy back soft-warns (doesn't block) when the
   *  amount exceeds it, since buying back more than the deductible is
   *  almost always a typo. */
  deductible:   number | null;
  /** Called after a successful add — host refreshes parts + totals. */
  onComplete:   () => void;
}

const COPY: Record<ChargeKind, {
  title:        string;
  defaultLabel: string;
  blurb:        string;
  submitLabel:  string;
}> = {
  BUY_BACK: {
    title:        'Add Deductible Buy Back',
    defaultLabel: 'Deductible Buy Back',
    blurb:
      'The shop covers part of the customer’s deductible. Saved as a ' +
      'negative line on the parts list — it reduces the invoice total.',
    submitLabel:  'Add Buy Back',
  },
  LABOUR: {
    title:        'Add Labour',
    defaultLabel: 'Labour',
    blurb:
      'Adds a labour charge to the claim. It rolls into the Labour ' +
      'subtotal in the pricing breakdown below.',
    submitLabel:  'Add Labour',
  },
  REBATE: {
    title:        'Add Rebate',
    defaultLabel: 'Rebate',
    blurb:
      'Discount applied to the claim. Saved as a negative line on the ' +
      'parts list — it reduces the invoice total.',
    submitLabel:  'Add Rebate',
  },
};

/**
 * Sprint 3 charges row. The CSR always types a POSITIVE dollar amount —
 * for the credit kinds (BUY_BACK / REBATE) this modal negates it before
 * posting, so the parts grid and invoice math see a negative line. LABOUR
 * posts to the labour endpoint instead (it's a charge, stays positive).
 */
export function AddChargeModal({
  isOpen,
  onClose,
  claimIdOrRef,
  kind,
  deductible,
  onComplete,
}: AddChargeModalProps) {
  const copy = COPY[kind];
  const [description, setDescription] = useState(copy.defaultLabel);
  const [amount,      setAmount]      = useState('');
  const [submitting,  setSubmitting]  = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDescription(COPY[kind].defaultLabel);
    setAmount('');
  }, [isOpen, kind]);

  const parsedAmount = Number(amount);
  const amountValid  = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const exceedsDeductible =
    kind === 'BUY_BACK' &&
    amountValid &&
    deductible !== null &&
    deductible > 0 &&
    parsedAmount > deductible;

  async function handleAdd() {
    const label = description.trim() || copy.defaultLabel;
    if (!amountValid) {
      toast.error('Enter an amount greater than zero');
      return;
    }
    const amt = Math.round(parsedAmount * 100) / 100;

    setSubmitting(true);
    try {
      if (kind === 'LABOUR') {
        await claimsApi.addLabour(claimIdOrRef, { label, amount: amt });
      } else {
        await claimsApi.addPart(claimIdOrRef, {
          partNumber:   kind === 'BUY_BACK' ? 'BUYBACK' : 'REBATE',
          description:  label,
          quantity:     1,
          taxable:      false,
          lineType:     kind,
          listPrice:    -amt,
          shopPrice:    -amt,
          carrierPrice: -amt,
        });
      }
      toast.success(`${label} added`);
      onClose();
      onComplete();
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'Failed to add the charge. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={copy.title} maxWidth="md">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-5">
        <p className="text-sm text-muted-foreground">{copy.blurb}</p>

        <Input
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <Input
          data-autofocus
          label="Amount"
          type="number"
          step="0.01"
          min="0.01"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />

        {kind === 'BUY_BACK' && deductible !== null && deductible > 0 && (
          <p className="-mt-2 text-xs text-muted-foreground">
            Deductible on this claim: ${deductible.toFixed(2)}
          </p>
        )}
        {exceedsDeductible && (
          <p className="-mt-2 text-xs font-medium text-amber-600">
            Heads up — this is more than the claim’s deductible
            (${deductible!.toFixed(2)}). Double-check before adding.
          </p>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleAdd} isLoading={submitting}>
            {copy.submitLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
