import { useEffect, useMemo, useRef, useState } from 'react';
import { claimsApi, type PricingPreview } from '../api/claims.api';
import { formatCurrency } from '../../../utils/format';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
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

/** The claim's audit state, straight off the claim payload. */
export interface AuditState {
  /** ISO timestamp of the sign-off. */
  at: string;
  /** Who signed off, or null for audits predating the column. */
  by: string | null;
}

interface Props {
  claimIdOrRef: string | null;
  /** Caller bumps this number after every parts mutation to trigger a refetch. */
  refreshKey:   number;
  /** ± dollar variance tolerance. Amanda's $20 short-pay threshold by default;
   *  Akash to confirm fixed-vs-per-insurer. */
  tolerance?:   number;
  /** Reason dropdown values — placeholder set until Akash confirms the real list. */
  reasons?:     readonly string[];

  // ── The audit (Sprint 5) ──────────────────────────────────────────────────
  /** Non-null once the claim is audited: the money is frozen server-side. */
  audited?:     AuditState | null;
  /** Does the claim already carry a copy of the shop's invoice (kind
   *  INVOICE_ANNEXURE or SHOP_INVOICE_PROOF)? The BE refuses the audit without
   *  one; knowing here is what lets us say so BEFORE the click instead of
   *  turning a required step into an error message. */
  hasShopInvoiceDoc?: boolean;
  /**
   * Runs the audit — THE single commit action on this panel.
   *
   * It takes the same payload the Generate button used to send, because the audit
   * now does the whole job: upload the over-tolerance proof, record the shop's
   * figures, and (server-side) issue the invoice. Akash 2026-08-08 removed the
   * manual Generate button — "invoice generation should occur automatically
   * immediately after audit completion" — and it was always redundant anyway: it
   * could only be pressed when the totals agreed, which is the condition the audit
   * checks. Two controls, one decision.
   *
   * Omitted = the panel is read-only (insurer/preview views).
   */
  onAudit?:     (payload: GenerateInvoicePayload) => Promise<void>;
  /** Reverses it. Only supplied for MANAGER/ADMIN — the button does not render
   *  for anyone else, and the BE refuses them anyway. */
  onUnaudit?:   () => Promise<void>;
  /** Jump to the Documents card so "upload the shop invoice" is one click, not
   *  a hunt down the page. */
  onGoToDocuments?: () => void;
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
 *           Over tolerance → a reason + proof are required before the audit.
 *
 * The per-category rollup (Glass/Adhesive/…) the old panel showed above
 * "Materials" is removed — the Parts List already carries per-part prices
 * (Akash: the section was too tall).
 */
export function TotalsPanel({
  claimIdOrRef,
  refreshKey,
  tolerance = DEFAULT_VARIANCE_TOLERANCE,
  reasons = DEFAULT_VARIANCE_REASONS,
  audited = null,
  hasShopInvoiceDoc = false,
  onAudit,
  onUnaudit,
  onGoToDocuments,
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
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Audit ─────────────────────────────────────────────────────────────────
  // Two modals, mirroring the legacy flow exactly: pressing "Invoice audited"
  // with no shop invoice on file pops the requirement, and otherwise pops the
  // confirmation with its tick-box. The tick-box is NOT ceremony — the audit is
  // the last moment anyone reads these figures before they become an AP payment
  // to the shop and an AR bill to the carrier, and reversing it afterwards needs
  // a manager (or, once a batch has taken it, finance).
  const [needsDocOpen, setNeedsDocOpen] = useState(false);
  const [confirmOpen,  setConfirmOpen]  = useState(false);
  const [confirmTicked, setConfirmTicked] = useState(false);
  const [auditing, setAuditing] = useState(false);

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

  /*
   * Audited => the right-hand panel is read-only. The backend refuses
   * recordShopInvoice on an audited claim, so leaving these editable would invite
   * the CSR to retype a whole invoice into fields that cannot be saved.
   */
  const frozen = Boolean(audited);

  const invOk    = invNum.trim() !== '' && invDate.trim() !== '';
  const noteOk   = reason !== 'Other' || note.trim() !== '';
  const reasonOk = !variance.over || (reason !== '' && !!proof && noteOk);
  // Parts OR labour — a labour-only claim (total > 0, no parts) is still
  // invoiceable. `!loading` closes the window right after the last part is
  // removed where a stale preview would still report lines.
  const hasLines = (preview?.lines.length ?? 0) > 0 || (preview?.labour.length ?? 0) > 0;
  const ready    = variance.started && invOk && reasonOk && hasLines && !loading && !auditing;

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

  // Names the next missing thing. Reworded off "generate": the audit is the only
  // commit action now, and it is what produces the invoice.
  let hint: string;
  if (!hasLines) hint = 'Add at least one part before auditing.';
  else if (!invOk) hint = 'Add the shop’s invoice number and date to continue.';
  else if (variance.over && !reasonOk) hint = 'Variance is over tolerance — add a reason and proof to continue.';
  else hint = 'Ready to audit.';

  /**
   * "Invoice audited".
   *
   * The shop-invoice check happens HERE rather than by disabling the button,
   * because the legacy flow taught the CSR what was missing by telling her — a
   * greyed-out control with no explanation is the thing she complains about. The
   * backend enforces the same rule regardless; this is the friendly half.
   */
  function handleAuditClick() {
    if (!hasShopInvoiceDoc) {
      setNeedsDocOpen(true);
      return;
    }
    setConfirmTicked(false);
    setConfirmOpen(true);
  }

  /**
   * Everything the commit needs, in one object.
   *
   * Was handleGenerate's local payload; it is the audit's now, unchanged field for
   * field. Keeping the shape identical is deliberate — the backend still records
   * the same reconciliation from it, so a rename here would have been churn with a
   * migration attached.
   */
  function buildPayload(): GenerateInvoicePayload | null {
    if (!sys) return null;
    return {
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
  }

  async function handleConfirmAudit() {
    const payload = buildPayload();
    if (!onAudit || !payload) return;
    setAuditing(true);
    try {
      await onAudit(payload);
      setConfirmOpen(false);
    } catch {
      /*
       * Swallowed HERE rather than left to the caller. onAudit surfaces the backend's
       * message as a toast and re-throws so this knows the audit did not happen; if
       * that rejection escaped it would be an unhandled promise rejection on every
       * refused audit — the same trap handleGenerate's contract already documents.
       * The modal stays open with the tick intact, so the toast lands against the
       * dialog the CSR is looking at instead of a screen that silently reverted.
       */
    } finally {
      setAuditing(false);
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

      {/*
        The audited banner. Sits above both columns rather than beside the button
        because it is a fact about the whole claim, not about the totals block:
        the parts list is padlocked, the carrier and deductible are frozen, and
        the CSR needs to know that before she scrolls anywhere.
      */}
      {audited && (
        <div
          data-testid="audited-banner"
          className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-900"
        >
          <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span className="text-sm font-bold">Invoice audited</span>
          <span className="text-sm">
            {/* "Audited by x@y : 2026-07-15", or just the date when the actor was
                never captured — see the backfill in migration 20260807120000. */}
            {audited.by ? `Audited by ${audited.by} : ` : 'Audited : '}
            {audited.at.slice(0, 10)}
          </span>
          <span className="ml-auto text-xs">
            The amounts are locked. A manager can un-audit while the claim is still
            waiting for a finance batch.
          </span>
        </div>
      )}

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
            <Input label="Invoice #" required disabled={frozen} placeholder="e.g. 10482" value={invNum} onChange={(e) => setInvNum(e.target.value)} />
            <Input label="Date" required disabled={frozen} type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} />
          </div>

          <div className="mt-3">
            <Input
              label="Shop amount (pre-tax)"
              required
              disabled={frozen}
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
                  disabled={frozen}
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
              disabled={frozen}
              type="number"
              step="0.01"
              inputMode="decimal"
              leftIcon={<span className="text-sm">$</span>}
              value={adminFeeStr}
              onChange={(e) => setAdminFeeOv(e.target.value)}
            />
            <Input
              label="Shop admin fee tax"
              disabled={frozen}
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
              disabled={frozen}
              type="number"
              step="0.01"
              inputMode="decimal"
              leftIcon={<span className="text-sm">$</span>}
              value={deductibleStr}
              onChange={(e) => setDeductibleOv(e.target.value)}
            />
          </div>

          {/* Recalc is live; Calculate stays as an explicit trigger (per handoff). */}
          <Button variant="outline" className="mt-4 w-full" disabled={frozen} onClick={() => { /* live — no-op */ }}>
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

              </div>
            )}

            {/*
              THE AUDIT BLOCK — deliberately OUTSIDE the variance.started branch
              above. That branch keys off local state (`shopAmount`), which is
              empty on a freshly-loaded page, so an already-audited claim reopened
              tomorrow would otherwise render "Enter the shop amount to compare it
              against the system total" and hide its own audited state.
            */}
            {/*
              No `hasInvoice` gate any more. It used to hide this whole block until
              Generate had been pressed, which is why the tester on 2026-08-07 could
              not find the audit button and nothing on screen said why. The audit
              issues the invoice now, so an invoice is its OUTPUT, not its entry fee.
            */}
            {onAudit && (
              <div className="mt-4 border-t border-border pt-4">
                {audited ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      data-testid="audited-button"
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white"
                    >
                      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      Invoice audited
                    </span>
                    {/* Manager-only, and only rendered when the caller supplies it —
                        the BE refuses a CSR regardless, but offering a button that
                        always 403s is its own kind of bug. */}
                    {onUnaudit && (
                      <Button variant="outline" onClick={() => void onUnaudit()}>
                        Un-audit
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    {/*
                      The legacy green banner, restored. The old system said exactly
                      this once the two totals agreed, and it is the cue the CSRs were
                      trained on — it tells them the reconciliation is done and the
                      next action is the audit, which is otherwise only inferable from
                      a variance chip several lines up.
                    */}
                    {variance.started && variance.matches && hasShopInvoiceDoc && (
                      <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-center text-sm font-semibold text-emerald-800">
                        Totals are matching. You can now press &ldquo;Invoice audited&rdquo;.
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-3">
                      {/*
                        `hint` moved here from the Generate button, which owned the
                        readiness wording until it was removed. It names the next
                        missing thing — a part, the invoice number and date, a reason
                        and proof over tolerance — so the disabled state below is
                        never a mystery.
                      */}
                      <span className="mr-auto max-w-[58%] text-xs text-muted-foreground">
                        {!ready
                          ? hint
                          : hasShopInvoiceDoc
                            ? 'Check the figures against the shop’s bill, then audit.'
                            : 'A copy of the shop’s invoice is needed before you can audit.'}
                      </span>
                      <Button
                        data-testid="audit-button"
                        onClick={handleAuditClick}
                        disabled={!ready}
                        isLoading={auditing}
                        leftIcon={
                          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        }
                      >
                        Invoice audited
                      </Button>
                    </div>
                    {/*
                      Said plainly, because the consequence is invisible and
                      expensive: opening the posting entry moved from generating the
                      invoice to auditing it, so an invoiced-but-unaudited claim now
                      sits still. Nobody chases what they do not know has stopped.
                    */}
                    <p className="mt-2 text-right text-xs text-amber-700">
                      Not audited yet — this claim will not reach the finance batch until it is.
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── "A shop invoice is required." ── */}
        <Modal
          isOpen={needsDocOpen}
          onClose={() => setNeedsDocOpen(false)}
          title="A shop invoice is required"
          maxWidth="sm"
        >
          <div className="p-5">
            <p className="text-sm text-foreground">
              Upload a copy of the shop&rsquo;s invoice before auditing this claim. It is the
              record of what the shop actually billed, and the audit is a sign-off against it.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <Button variant="outline" onClick={() => setNeedsDocOpen(false)}>Close</Button>
              {onGoToDocuments && (
                <Button onClick={() => { setNeedsDocOpen(false); onGoToDocuments(); }}>
                  Go to documents
                </Button>
              )}
            </div>
          </div>
        </Modal>

        {/* ── Audit Confirmation ── */}
        <Modal
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          title="Audit Confirmation"
          maxWidth="lg"
        >
          <div className="p-5">
            <label className="flex cursor-pointer select-none items-start gap-3">
              <Checkbox
                data-testid="audit-confirm-checkbox"
                checked={confirmTicked}
                onChange={(e) => setConfirmTicked(e.target.checked)}
              />
              <span className="text-sm text-foreground">
                I confirm that I have entered the correct amounts and can proceed to audit
                the invoice.
              </span>
            </label>

            {/* The figures being signed off, restated in the modal. Confirming
                something you have to scroll behind a dialog to re-read is how a
                tick-box becomes a reflex. */}
            {sys && (
              <dl className="mt-4 space-y-1 rounded-md border border-border bg-accent/30 px-3.5 py-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">System total</dt>
                  <dd className="font-semibold tabular-nums">{$(sys.total)}</dd>
                </div>
                {variance.started && (
                  <>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Shop total</dt>
                      <dd className="font-semibold tabular-nums">{$(variance.shopTotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Variance</dt>
                      <dd className={'font-bold tabular-nums ' + (variance.over ? 'text-amber-700' : 'text-emerald-700')}>
                        {signed(variance.variance)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            )}

            <p className="mt-3 text-xs text-muted-foreground">
              After auditing, the parts, labour, carrier and deductible on this claim are
              locked. A manager can reverse it while the claim is still waiting for a finance
              batch; once it has been exported, corrections go through finance as a credit.
            </p>

            <div className="mt-5 flex justify-end gap-3">
              <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={auditing}>
                Cancel
              </Button>
              <Button
                data-testid="audit-confirm-submit"
                onClick={() => void handleConfirmAudit()}
                disabled={!confirmTicked}
                isLoading={auditing}
              >
                Confirm Audit
              </Button>
            </div>
          </div>
        </Modal>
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
