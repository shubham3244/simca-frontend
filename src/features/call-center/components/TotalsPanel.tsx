import { useEffect, useMemo, useRef, useState } from 'react';
import { claimsApi, type PricingPreview } from '../api/claims.api';
import { formatCurrency } from '../../../utils/format';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import {
  computeVariance,
  DEFAULT_VARIANCE_REASONS,
  DEFAULT_VARIANCE_TOLERANCE,
  mapSystemTotals,
  taxLabelOf,
  type ComputedTaxComponentLike,
} from './totals.helpers';

/** The payload the panel emits once the CSR generates with the gate satisfied.
 *  Phase 2 (BE) persists this as the shop-invoice reconciliation record and
 *  uploads `proof` to Azure Blob. */
export interface GenerateInvoicePayload {
  /** The shop's own invoice number (their reference — not the system INV-…). */
  invoiceNumber: string;
  invoiceDate:   string;
  shopAmount:    number;
  /** Resolved tax %s the shop billed, one per system tax component. */
  taxPcts:       number[];
  adminFee:      number;
  adminFeeTax:   number;
  deductible:    number;
  shopTotal:     number;
  systemTotal:   number;
  variance:      number;
  overTolerance: boolean;
  reason:        string | null;
  note:          string | null;
  proof:         File | null;
}

interface Props {
  claimIdOrRef: string | null;
  /** Caller bumps this number after every parts mutation to trigger a refetch. */
  refreshKey:   number;
  /** Fired when the CSR generates the invoice with the variance gate satisfied.
   *  When omitted the Generate button is hidden (read-only preview). */
  onGenerate?:  (payload: GenerateInvoicePayload) => Promise<void> | void;
  /** ± dollar variance tolerance. Amanda's $20 short-pay threshold by default;
   *  Akash to confirm fixed-vs-per-insurer. */
  tolerance?:   number;
  /** Reason dropdown values — placeholder set until Akash confirms the real list. */
  reasons?:     readonly string[];
}

function $(n: number): string {
  return formatCurrency(n);
}

/** "+$50.40" / "−$12.00" — always signed, for the variance figure. A sub-cent
 *  residual (FP tax rounding vs the engine) formats as a clean "$0.00" so it
 *  never contradicts the "Matches system total" label (same 0.005 threshold as
 *  VarianceResult.matches). */
function signed(n: number): string {
  if (Math.abs(n) < 0.005) return $(0);
  return (n >= 0 ? '+' : '') + formatCurrency(n);
}

/** Format a positive magnitude as a negative display line, guarding −$0.00. */
function asDeduction(magnitude: number): string {
  return magnitude === 0 ? $(0) : $(-magnitude);
}

/**
 * Sprint-4 Totals redesign (Akash 2026-07-23). One card, split:
 *   LEFT  — "System total": what SIMCA calculates (read-only, from the pricing
 *           engine via GET /claims/:id/pricing-preview). Mirrors the engine's
 *           signs — admin fee / admin-fee-tax / deductible are shown as
 *           deductions; the grand line is the final amount due.
 *   RIGHT — "Shop invoice": the CSR keys the shop's actual bill; the panel
 *           reconciles it against the system total with a ±tolerance gate.
 *           Over tolerance → a reason + proof are required before Generate.
 *
 * The per-category rollup (Glass/Adhesive/…) the old panel showed above
 * "Materials" is removed — the Parts List already carries per-part prices
 * (Akash: the section was too tall).
 */
export function TotalsPanel({
  claimIdOrRef,
  refreshKey,
  onGenerate,
  tolerance = DEFAULT_VARIANCE_TOLERANCE,
  reasons = DEFAULT_VARIANCE_REASONS,
}: Props) {
  const [preview, setPreview] = useState<PricingPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  // ── Right-panel (shop invoice) state ──────────────────────────────────────
  // Fee/tax/deductible use an override model (null = show the system default)
  // so a preview refetch never clobbers what the CSR typed, and no reseeding
  // effect is needed. Shop amount / invoice # / reason / proof are pure input.
  const [invNum,    setInvNum]    = useState('');
  // LOCAL calendar date, not UTC — new Date().toISOString() is UTC and pre-fills
  // tomorrow for an evening CSR in any UTC-negative timezone (all of CA/US).
  const [invDate,   setInvDate]   = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [shopAmount, setShopAmount] = useState('');
  const [taxOverride, setTaxOverride] = useState<Record<string, string>>({});
  const [adminFeeOv,    setAdminFeeOv]    = useState<string | null>(null);
  const [adminFeeTaxOv, setAdminFeeTaxOv] = useState<string | null>(null);
  const [deductibleOv,  setDeductibleOv]  = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [note,   setNote]   = useState('');
  const [proof,  setProof]  = useState<File | null>(null);
  const [generating, setGenerating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!claimIdOrRef) {
      setPreview(null);
      return;
    }
    let aborted = false;
    setLoading(true);
    setError(null);
    claimsApi
      .getPricingPreview(claimIdOrRef)
      .then((p) => { if (!aborted) setPreview(p); })
      .catch((err: unknown) => {
        if (aborted) return;
        const message = err instanceof Error ? err.message : 'Failed to load totals';
        setError(message);
      })
      .finally(() => { if (!aborted) setLoading(false); });
    return () => { aborted = true; };
  }, [claimIdOrRef, refreshKey]);

  const sys = useMemo(() => (preview ? mapSystemTotals(preview) : null), [preview]);

  // Resolve the shop-side editable values: the CSR's override if present, else
  // the system default (tax = the province rate; fee/deductible = the system
  // magnitude shown as a deduction, so an unedited shop invoice reconciles).
  const rateStr = (c: ComputedTaxComponentLike): string =>
    c.name in taxOverride ? taxOverride[c.name] : String(c.rate);
  const rateNum = (c: ComputedTaxComponentLike): number => {
    const n = parseFloat(rateStr(c));
    return Number.isFinite(n) ? n : 0;
  };
  const adminFeeStr    = adminFeeOv    ?? (sys && sys.adminFee > 0    ? (-sys.adminFee).toFixed(2)    : '');
  const adminFeeTaxStr = adminFeeTaxOv ?? (sys && sys.adminFeeTax > 0 ? (-sys.adminFeeTax).toFixed(2) : '');
  const deductibleStr  = deductibleOv  ?? (sys && sys.deductible > 0  ? (-sys.deductible).toFixed(2)  : '');

  const variance = computeVariance(
    { shopAmount, adminFee: adminFeeStr, adminFeeTax: adminFeeTaxStr, deductible: deductibleStr },
    // Carry each component's base so QST (PRE_TAX_PLUS_GST) cascades like the engine.
    sys ? sys.taxComponents.map((c) => ({ rate: rateNum(c), base: c.base })) : [],
    sys?.total ?? 0,
    tolerance,
  );

  const invOk    = invNum.trim() !== '' && invDate.trim() !== '';
  const noteOk   = reason !== 'Other' || note.trim() !== '';
  const reasonOk = !variance.over || (reason !== '' && !!proof && noteOk);
  // Parts OR labour — a labour-only claim (total > 0, no parts) is still
  // invoiceable. `!loading` closes the window right after the last part is
  // removed where a stale preview would still report lines.
  const hasLines = (preview?.lines.length ?? 0) > 0 || (preview?.labour.length ?? 0) > 0;
  const ready    = variance.started && invOk && reasonOk && hasLines && !loading && !generating;

  // ── Early states (unchanged behaviour) ────────────────────────────────────
  if (!claimIdOrRef) {
    return (
      <section className="rounded-lg bg-secondary p-6">
        <h2 className="text-lg font-semibold text-foreground">Totals</h2>
        <p className="mt-2 text-sm text-muted-foreground">Save the claim to see live totals.</p>
      </section>
    );
  }
  if (loading && !preview) {
    return (
      <section className="rounded-lg bg-secondary p-6">
        <h2 className="text-lg font-semibold text-foreground">Totals</h2>
        <p className="mt-2 text-sm text-muted-foreground">Calculating…</p>
      </section>
    );
  }
  if (error) {
    return (
      <section className="rounded-lg bg-secondary p-6">
        <h2 className="text-lg font-semibold text-foreground">Totals</h2>
        <p className="mt-2 text-sm text-destructive">{error}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          If this shop has no pricing rule, ask an admin to seed one.
        </p>
      </section>
    );
  }
  if (!preview || !sys) return null;

  const taxLabel = taxLabelOf(sys.taxComponents);

  const varianceWords = variance.matches
    ? 'The shop invoice matches the system total.'
    : `Shop billed ${$(Math.abs(variance.variance)).replace('-', '')} ${variance.variance > 0 ? 'more than' : 'less than'} the system total.`;

  let hint: string;
  if (!hasLines) hint = 'Add at least one part before generating an invoice.';
  else if (!invOk) hint = 'Add the invoice number and date to continue.';
  else if (variance.over && !reasonOk) hint = 'Variance is over tolerance — add a reason and proof to continue.';
  else hint = variance.matches ? 'Invoice matches — ready to generate.' : 'Ready to generate.';

  async function handleGenerate() {
    if (!onGenerate || !sys) return;
    const payload: GenerateInvoicePayload = {
      invoiceNumber: invNum.trim(),
      invoiceDate:   invDate,
      shopAmount:    parseFloat(shopAmount) || 0,
      taxPcts:       sys.taxComponents.map(rateNum),
      adminFee:      parseFloat(adminFeeStr) || 0,
      adminFeeTax:   parseFloat(adminFeeTaxStr) || 0,
      deductible:    parseFloat(deductibleStr) || 0,
      shopTotal:     variance.shopTotal,
      systemTotal:   sys.total,
      variance:      variance.variance,
      overTolerance: variance.over,
      reason:        variance.over ? reason : null,
      note:          variance.over && reason === 'Other' ? note.trim() : null,
      proof:         variance.over ? proof : null,
    };
    setGenerating(true);
    try {
      await onGenerate(payload);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section className="rounded-lg bg-secondary p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-foreground">Totals</h2>
        <span className="text-right text-xs text-muted-foreground">
          Rule v{preview.rule.version} — {preview.rule.name}
          {taxLabel && <> · Tax: <b className="font-semibold text-foreground/80">{taxLabel}</b></>}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-0">
        {/* ── LEFT: system total (read-only, from the engine) ── */}
        <div className="md:pr-6" data-testid="system-total-col">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            System total · what SIMCA calculates
          </p>
          <Row label="Materials" value={$(sys.materials)} />
          <Row label="Labour" value={$(sys.labour)} />
          {/* BUY_BACK/REBATE credit — already signed by the engine; shown so
              Materials + Labour + Adjustments reconciles to Subtotal. */}
          {sys.credit !== 0 && <Row label="Adjustments" value={$(sys.credit)} />}
          <div className="my-2 border-t border-border" />
          <Row label="Subtotal" value={$(sys.subtotal)} strong />
          {sys.taxComponents.map((c) => (
            <Row key={`${c.name}-${c.rate}`} label={`${c.name} (${c.rate}%)`} value={$(c.amount)} />
          ))}
          {sys.adminFee > 0 && <Row label="Shop admin fee" value={asDeduction(sys.adminFee)} />}
          {sys.adminFeeTax > 0 && <Row label="Shop admin fee tax" value={asDeduction(sys.adminFeeTax)} />}
          {sys.rawDeductible > 0 && (
            <Row
              label={`Deductible${sys.exceedsCost ? ' (capped at total)' : ''}`}
              value={asDeduction(sys.deductible)}
            />
          )}
          <div className="mt-3 flex items-baseline justify-between rounded-lg border border-border bg-accent/40 px-3.5 py-3">
            <span className="text-sm font-bold text-foreground">System total</span>
            <span data-testid="system-total-amount" className="text-lg font-extrabold tabular-nums text-foreground">{$(sys.total)}</span>
          </div>

          {sys.exceedsCost && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <svg className="mt-0.5 size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>
                Deductible on file ({$(sys.rawDeductible)}) exceeds the repair cost — this claim does
                not proceed through insurance. The customer pays out of pocket; nothing is owed back.
              </span>
            </div>
          )}
        </div>

        {/* ── RIGHT: shop invoice (editable) ── */}
        <div className="md:border-l md:border-border md:pl-6" data-testid="shop-invoice-col">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Shop invoice · what the shop billed
          </p>

          <div className="grid grid-cols-2 gap-3">
            <Input label="Invoice #" required placeholder="e.g. 10482" value={invNum} onChange={(e) => setInvNum(e.target.value)} />
            <Input label="Date" required type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} />
          </div>

          <div className="mt-3">
            <Input
              label="Shop amount (pre-tax)"
              required
              type="number"
              step="0.01"
              inputMode="decimal"
              leftIcon={<span className="text-sm">$</span>}
              helperText="Pre-tax total from the shop's invoice."
              value={shopAmount}
              onChange={(e) => setShopAmount(e.target.value)}
            />
          </div>

          {sys.taxComponents.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {sys.taxComponents.map((c) => (
                <Input
                  key={`in-${c.name}`}
                  label={`${c.name} %`}
                  type="number"
                  step="0.001"
                  inputMode="decimal"
                  rightIcon={<span className="text-sm">%</span>}
                  value={rateStr(c)}
                  onChange={(e) => setTaxOverride((p) => ({ ...p, [c.name]: e.target.value }))}
                />
              ))}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-3">
            <Input
              label="Shop admin fee"
              type="number"
              step="0.01"
              inputMode="decimal"
              leftIcon={<span className="text-sm">$</span>}
              value={adminFeeStr}
              onChange={(e) => setAdminFeeOv(e.target.value)}
            />
            <Input
              label="Shop admin fee tax"
              type="number"
              step="0.01"
              inputMode="decimal"
              leftIcon={<span className="text-sm">$</span>}
              value={adminFeeTaxStr}
              onChange={(e) => setAdminFeeTaxOv(e.target.value)}
            />
          </div>

          <div className="mt-3">
            <Input
              label="Deductible"
              type="number"
              step="0.01"
              inputMode="decimal"
              leftIcon={<span className="text-sm">$</span>}
              value={deductibleStr}
              onChange={(e) => setDeductibleOv(e.target.value)}
            />
          </div>

          {/* Recalc is live; Calculate stays as an explicit trigger (per handoff). */}
          <Button variant="outline" className="mt-4 w-full" onClick={() => { /* live — no-op */ }}>
            Calculate
          </Button>

          <div className="mt-4 border-t border-dashed border-border pt-4">
            {!variance.started ? (
              <div className="flex items-center gap-2 rounded-md border border-dashed border-border bg-background/50 p-3.5 text-sm text-muted-foreground">
                <svg className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" />
                </svg>
                Enter the shop amount to compare it against the system total.
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between py-1 text-sm text-muted-foreground">
                  <span>System total</span>
                  <span className="tabular-nums text-foreground">{$(sys.total)}</span>
                </div>
                <div className="flex items-center justify-between py-1 text-sm font-semibold text-foreground">
                  <span>Shop total</span>
                  <span className="tabular-nums">{$(variance.shopTotal)}</span>
                </div>

                <div
                  className={
                    'mt-2 flex items-center justify-between rounded-lg border px-3.5 py-2.5 ' +
                    (variance.over
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700')
                  }
                >
                  <span className="flex items-center gap-2 text-sm font-bold">
                    {variance.over ? (
                      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4M12 17h.01" /></svg>
                    ) : (
                      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                    )}
                    {variance.over
                      ? `Over tolerance (±$${tolerance})`
                      : variance.matches
                        ? 'Matches system total'
                        : `Within tolerance (±$${tolerance})`}
                  </span>
                  <span className="text-base font-extrabold tabular-nums">{signed(variance.variance)}</span>
                </div>
                <p className="mt-1.5 pl-0.5 text-xs text-muted-foreground">{varianceWords}</p>

                {variance.over && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3.5">
                    <p className="mb-3 flex items-center gap-2 text-xs font-bold text-amber-800">
                      <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
                      A reason and proof are required before this invoice can be generated.
                    </p>
                    <Select label="Reason for variance" required value={reason} onChange={(e) => setReason(e.target.value)}>
                      <option value="">Select a reason…</option>
                      {reasons.map((r) => (
                        <option key={r} value={r}>{r === 'Other' ? 'Other (add a note)' : r}</option>
                      ))}
                    </Select>
                    {reason === 'Other' && (
                      <div className="mt-3">
                        <Input label="Note" required placeholder="Briefly explain the variance" value={note} onChange={(e) => setNote(e.target.value)} />
                      </div>
                    )}
                    <div className="mt-3 flex items-center gap-2 rounded-md border border-dashed border-amber-300 bg-background px-3 py-2 text-sm">
                      {/* Button + ref.click() on a plain hidden input — the same
                          proven pattern as DocumentsSection (avoids the label/
                          htmlFor + sr-only picker that blanked the page). */}
                      <button
                        type="button"
                        className="shrink-0 whitespace-nowrap rounded-md border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => fileRef.current?.click()}
                      >
                        Choose file
                      </button>
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        tabIndex={-1}
                        aria-label="Upload proof of the shop invoice"
                        onChange={(e) => setProof(e.target.files?.[0] ?? null)}
                      />
                      <span className={'min-w-0 flex-1 truncate ' + (proof ? 'font-semibold text-foreground' : 'italic text-muted-foreground')}>
                        {proof ? proof.name : 'No proof — image or PDF of the shop invoice'}
                      </span>
                      {proof && (
                        <button
                          type="button"
                          className="shrink-0 rounded px-1.5 text-destructive hover:bg-destructive/10"
                          aria-label="Remove file"
                          onClick={() => { if (fileRef.current) fileRef.current.value = ''; setProof(null); }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {onGenerate && (
                  <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
                    <span className="mr-auto max-w-[58%] text-xs text-muted-foreground">{hint}</span>
                    <Button
                      onClick={handleGenerate}
                      disabled={!ready}
                      isLoading={generating}
                      leftIcon={
                        <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
                        </svg>
                      }
                    >
                      Generate Invoice
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={'flex items-baseline justify-between py-1 text-sm ' + (strong ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
      <span>{label}</span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  );
}
