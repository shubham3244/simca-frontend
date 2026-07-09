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

  const { subtotals, preTaxAmount, adminFee, adminFeeKind, tax, total, deductible, totalDue } = preview;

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

        {adminFee > 0 && (
          <span className="contents">
            <dt className="font-semibold text-foreground">
              Admin fee{adminFeeKind === 'REPAIR' ? ' (repair)' : ''}
            </dt>
            <dd className="text-right font-semibold text-foreground">{$(adminFee)}</dd>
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

        <dt className="mt-1 col-span-2 border-t border-border" />

        <dt className="text-base font-semibold text-foreground">Total</dt>
        <dd className="text-right text-base font-semibold text-foreground">{$(total)}</dd>

        {deductible > 0 && (
          <>
            <dt className="text-muted-foreground">Less deductible</dt>
            <dd className="text-right text-foreground">{$(-deductible)}</dd>
            <dt className="text-base font-semibold text-foreground">Amount due</dt>
            <dd className="text-right text-base font-semibold text-foreground">{$(totalDue)}</dd>
          </>
        )}
      </dl>

      {action && (
        <div className="mt-5 flex justify-end border-t border-border pt-4">
          {action}
        </div>
      )}
    </section>
  );
}
