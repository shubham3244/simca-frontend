import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import {
  claimsApi,
  type GenerateInvoiceInput,
  type GeneratedInvoice,
} from '../api/claims.api';
import type { ApiErrorResponse } from '../../../types/api.types';

interface GenerateInvoiceModalProps {
  isOpen:       boolean;
  onClose:      () => void;
  claimIdOrRef: string;
  /** Called after a successful generate so the host refreshes claim +
   *  totals (status flips to INVOICED server-side). */
  onGenerated:  (invoice: GeneratedInvoice) => void;
}

/**
 * Sprint 3 — Generate Invoice. POSTs /claims/:idOrRef/invoice, which
 * computes totals from the claim's parts + labour. One invoice per claim;
 * re-generating recalculates while keeping the invoice number.
 *
 * Every field is optional by design — the empty-form happy path produces a
 * correct invoice:
 *   - tax auto-resolves from the SHOP's region (per Julie 2026-06-10: tax
 *     follows the shop's location, not the customer's — same source as
 *     TotalsPanel)
 *   - deductible falls back to the claim's stored value
 *   - date defaults to today
 *
 * The invoice NUMBER is always system-assigned (INV-YYYY-XXXX) — no input
 * for it here. A CSR at generation time never knows a carrier reference
 * (those attach at batch/export time, per Julie's described flow), and a
 * free-text field just invited junk/duplicate numbers. If a carrier ref
 * ever needs attaching, that belongs on the batch/export flow via
 * PATCH /invoices/:id, which the BE already supports.
 */
export function GenerateInvoiceModal({
  isOpen,
  onClose,
  claimIdOrRef,
  onGenerated,
}: GenerateInvoiceModalProps) {
  const [invoiceDate,   setInvoiceDate]   = useState('');
  const [shopAdminFee,  setShopAdminFee]  = useState('0');
  const [deductible,    setDeductible]    = useState('');
  const [taxOverride,   setTaxOverride]   = useState('');
  const [submitting,    setSubmitting]    = useState(false);
  /** "HST 13%" / "GST 5% + QST 9.975%" — fetched from pricing-preview so
   *  the CSR sees the auto-resolved tax before generating. */
  const [autoTaxLabel,  setAutoTaxLabel]  = useState<string | null>(null);
  /** Rule-resolved admin fee from pricing-preview, shown read-only so the CSR
   *  knows what the empty-form default (leaving the field at 0) will apply. */
  const [autoAdminFee,     setAutoAdminFee]     = useState<number | null>(null);
  const [autoAdminFeeKind, setAutoAdminFeeKind] = useState<'REPLACE' | 'REPAIR' | 'NONE'>('NONE');

  useEffect(() => {
    if (!isOpen) return;
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setShopAdminFee('0');
    setDeductible('');
    setTaxOverride('');
    setAutoTaxLabel(null);
    setAutoAdminFee(null);
    setAutoAdminFeeKind('NONE');
    let aborted = false;
    claimsApi.getPricingPreview(claimIdOrRef).then((preview) => {
      if (aborted) return;
      const label = preview.tax.components
        .map((c) => `${c.name} ${c.rate}%`)
        .join(' + ');
      setAutoTaxLabel(label || null);
      setAutoAdminFee(preview.adminFee ?? 0);
      setAutoAdminFeeKind(preview.adminFeeKind ?? 'NONE');
    }).catch(() => {
      // Preview unavailable — the BE still auto-resolves on generate; the
      // modal just can't display the rate up front.
    });
    return () => { aborted = true; };
  }, [isOpen, claimIdOrRef]);

  async function handleGenerate() {
    const body: GenerateInvoiceInput = {};
    if (invoiceDate) body.invoiceDate = invoiceDate;
    const fee = Number(shopAdminFee);
    if (Number.isFinite(fee) && fee > 0) body.shopAdminFee = fee;
    if (deductible.trim() !== '') {
      const d = Number(deductible);
      if (!Number.isFinite(d) || d < 0) {
        toast.error('Deductible must be a non-negative number');
        return;
      }
      body.deductible = d;
    }
    if (taxOverride.trim() !== '') {
      const t = Number(taxOverride);
      if (!Number.isFinite(t) || t < 0 || t > 100) {
        toast.error('Tax % override must be between 0 and 100');
        return;
      }
      body.taxPercent = t;
    }

    setSubmitting(true);
    try {
      const invoice = await claimsApi.generateInvoice(claimIdOrRef, body);
      toast.success(
        `Invoice ${invoice.invoiceNumber} — total $${invoice.totalSum.toFixed(2)}`,
        { duration: 8000 },
      );
      onGenerated(invoice);
      onClose();
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'Failed to generate invoice. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Generate Invoice" maxWidth="md">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-5">
        <p className="text-sm text-muted-foreground">
          Totals are calculated from the claim&apos;s current parts and labour.
          The invoice number is assigned automatically. Re-generating
          recalculates the totals and keeps the same number.
        </p>

        <Input
          label="Invoice Date"
          type="date"
          value={invoiceDate}
          onChange={(e) => setInvoiceDate(e.target.value)}
        />

        <div>
          <Input
            label="Shop Admin Fee"
            type="number"
            step="0.01"
            min="0"
            placeholder={autoAdminFee && autoAdminFee > 0 ? `Auto: $${autoAdminFee.toFixed(2)}` : undefined}
            value={shopAdminFee}
            onChange={(e) => setShopAdminFee(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {Number(shopAdminFee) > 0
              ? "Manual override — replaces the rule's admin fee."
              : autoAdminFee && autoAdminFee > 0
                ? `The rule applies a $${autoAdminFee.toFixed(2)} admin fee${autoAdminFeeKind === 'REPAIR' ? ' (repair)' : ''} automatically. Enter a value only to override it.`
                : 'No admin fee from the rule. Enter one to add it.'}
          </p>
        </div>

        <Input
          label="Deductible Override"
          type="number"
          step="0.01"
          min="0"
          placeholder="Uses the claim's deductible if left blank"
          value={deductible}
          onChange={(e) => setDeductible(e.target.value)}
        />

        <div>
          <Input
            label="Tax % Override"
            type="number"
            step="0.001"
            min="0"
            max="100"
            placeholder={autoTaxLabel ? `Auto: ${autoTaxLabel}` : "Auto from the shop's region"}
            value={taxOverride}
            onChange={(e) => setTaxOverride(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {taxOverride.trim() !== ''
              ? 'Manual override — replaces the automatic regional tax.'
              : autoTaxLabel
                ? `Tax will be applied automatically: ${autoTaxLabel} (from the shop's region).`
                : "Tax resolves automatically from the shop's region."}
          </p>
        </div>

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleGenerate} isLoading={submitting}>
            Generate
          </Button>
        </div>
      </div>
    </Modal>
  );
}
