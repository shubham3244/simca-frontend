import { useEffect, useState, type ReactNode } from 'react';
import { claimsApi, type PricingPreview } from '../api/claims.api';
import { formatCurrency } from '../../../utils/format';

interface Props {
  claimIdOrRef: string | null;
  /** Caller bumps this number after every parts mutation to trigger a refetch. */
  refreshKey:   number;
  /** Optional CTA rendered inside the card, below the totals (e.g. Generate Invoice). */
  action?:      ReactNode;
}

// Delegate to the shared en-US currency formatter so amounts get thousands
// separators (e.g. $1,205.78) and consistent negative handling (-$1,194.40),
// matching the rest of the app instead of the old comma-less $1205.78.
function $(n: number): string {
  return formatCurrency(n);
}

/**
 * Sprint 3 — live totals for the Parts & Invoice tab. Calls
 * GET /v1/claims/:id/pricing-preview after every parts mutation
 * (driven by `refreshKey`). Renders per-bucket subtotals + the tax
 * components iteration (single HST row for ON, GST + QST for QC, etc.)
 * + total + amount-due.
 *
 * 404 (no pricing rule configured for shop) renders a helpful message
 * rather than crashing.
 */
export function TotalsPanel({ claimIdOrRef, refreshKey, action }: Props) {
  const [preview, setPreview] = useState<PricingPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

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

  if (!preview) return null;

  const { subtotals, preTaxAmount, adminFee, adminFeeKind, adminFeeTax, tax, total, deductible, appliedDeductible, deductibleExceedsCost, totalDue } = preview;

  // Defensive: an older / version-skewed backend may omit appliedDeductible,
  // totalDue, or deductibleExceedsCost (added with the deductible-cap refinement,
  // BE commit 4dc7fde). Derive them on the FE — mirroring the BE math — so the
  // panel never renders "$NaN" against a backend that predates those fields.
  // When the BE does return them, Number.isFinite passes and its values win.
  const cappedDeductible = Number.isFinite(appliedDeductible)
    ? appliedDeductible
    : Math.min(deductible, Math.max(0, total));
  const amountDue = Number.isFinite(totalDue)
    ? totalDue
    : Math.round((total - cappedDeductible) * 100) / 100;
  const exceedsCost = deductibleExceedsCost ?? (total > 0 && deductible > total);

  // Hoist the tax regime into the header so the regime is visible at the
  // top of the panel rather than only inside the per-component dl rows
  // below. Both seeded rules are named 'default' version=1, so without
  // this the footer text is identical between AU GST 10% and CA HST 13%
  // even though the per-row tax lines below already differ. Tax follows
  // the SHOP's location (the rule's taxBreakdown — Julie, 2026-06-10),
  // so this label correctly describes the shop's regime regardless of
  // where the customer lives. tax.components is empty only when the
  // shop's rule carries no components (e.g. a US shop); the BE emits
  // zero-amount components even when preTax=0, so the label is present
  // from first render.
  const taxLabel = tax.components.length > 0
    ? tax.components.map((c) => `${c.name} ${c.rate}%`).join(' + ')
    : null;

  return (
    <section className="rounded-lg bg-secondary p-6">
      {/* flex-wrap + gap so the long QC label ("GST 5% + QST 9.975%")
          doesn't push the "Totals" h2 off-screen on narrow viewports
          (parent is overflow-x-hidden so it would otherwise wrap awkwardly
          rather than scrolling). text-right on the span keeps the
          metadata column-aligned when it does wrap. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-foreground">Totals</h2>
        <span className="text-right text-xs text-muted-foreground">
          Rule v{preview.rule.version} — {preview.rule.name}
          {taxLabel && ` · Tax: ${taxLabel}`}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Glass</dt>
        <dd className="text-right text-foreground">{$(subtotals.glass)}</dd>

        <dt className="text-muted-foreground">Adhesive</dt>
        <dd className="text-right text-foreground">{$(subtotals.adhesive)}</dd>

        <dt className="text-muted-foreground">Moulding</dt>
        <dd className="text-right text-foreground">{$(subtotals.moulding)}</dd>

        <dt className="text-muted-foreground">Hardware</dt>
        <dd className="text-right text-foreground">{$(subtotals.hardware)}</dd>

        <dt className="text-muted-foreground">Labour</dt>
        <dd className="text-right text-foreground">{$(subtotals.labour)}</dd>

        <dt className="text-muted-foreground">Calibration</dt>
        <dd className="text-right text-foreground">{$(subtotals.calibration)}</dd>

        <dt className="text-muted-foreground">Repair</dt>
        <dd className="text-right text-foreground">{$(subtotals.repair)}</dd>

        <dt className="mt-2 col-span-2 border-t border-border" />

        <dt className="font-semibold text-foreground">Materials</dt>
        <dd className="text-right font-semibold text-foreground">{$(subtotals.materials)}</dd>

        <dt className="font-semibold text-foreground">Labour</dt>
        <dd className="text-right font-semibold text-foreground">{$(subtotals.labor)}</dd>

        {subtotals.credit !== 0 && (
          <span className="contents">
            <dt className="font-semibold text-foreground">Adjustments</dt>
            <dd className="text-right font-semibold text-foreground">{$(subtotals.credit)}</dd>
          </span>
        )}

        <dt className="font-semibold text-foreground">Subtotal</dt>
        <dd className="text-right font-semibold text-foreground">{$(preTaxAmount)}</dd>

        {tax.components.map((c) => (
          <span key={`${c.name}-${c.rate}`} className="contents">
            <dt className="text-muted-foreground">{c.name} ({c.rate}%)</dt>
            <dd className="text-right text-foreground">{$(c.amount)}</dd>
          </span>
        ))}

        {/* Work Order / shop-payment view (Akash 2026-07-17): these totals are what
            TAG pays the shop, so the shop admin fee AND its tax are DEDUCTED (TAG's
            cut), shown as negative lines after the province tax. The admin fee tax
            is the region's GST/HST only (exempt PST/QST). The carrier fee (added on
            the insurer invoice) is a separate document, not shown here. */}
        {adminFee > 0 && (
          <span className="contents">
            <dt className="text-muted-foreground">
              Admin fee{adminFeeKind === 'REPAIR' ? ' (repair)' : ''}
            </dt>
            <dd className="text-right text-foreground">{$(-adminFee)}</dd>
          </span>
        )}
        {!!adminFeeTax && adminFeeTax > 0 && (
          <span className="contents">
            <dt className="text-muted-foreground">Admin fee tax</dt>
            <dd className="text-right text-foreground">{$(-adminFeeTax)}</dd>
          </span>
        )}

        <dt className="mt-1 col-span-2 border-t border-border" />

        <dt className="text-base font-semibold text-foreground">Total</dt>
        <dd className="text-right text-base font-semibold text-foreground">{$(total)}</dd>

        {deductible > 0 && (
          <>
            <dt className="text-muted-foreground">
              Less deductible{exceedsCost ? ' (capped at total)' : ''}
            </dt>
            <dd className="text-right text-foreground">{$(-cappedDeductible)}</dd>
            <dt className="text-base font-semibold text-foreground">Amount due</dt>
            <dd className="text-right text-base font-semibold text-foreground">{$(amountDue)}</dd>
          </>
        )}
      </dl>

      {/* Julie (2026-07-10): when the deductible exceeds the repair cost the claim
          does not proceed through insurance — no credit is owed. Flag it so the
          CSR doesn't submit it as an insurance claim. */}
      {exceedsCost && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <svg className="mt-0.5 size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span>
            Deductible on file ({$(deductible)}) exceeds the repair cost — this
            claim does not proceed through insurance. The customer pays out of
            pocket; nothing is owed back.
          </span>
        </div>
      )}

      {action && (
        <div className="mt-5 flex justify-end border-t border-border pt-4">
          {action}
        </div>
      )}
    </section>
  );
}
