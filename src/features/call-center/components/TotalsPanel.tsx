import { useEffect, useState } from 'react';
import { claimsApi, type PricingPreview } from '../api/claims.api';

interface Props {
  claimIdOrRef: string | null;
  /** Caller bumps this number after every parts mutation to trigger a refetch. */
  refreshKey:   number;
}

function $(n: number): string {
  return `$${n.toFixed(2)}`;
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
export function TotalsPanel({ claimIdOrRef, refreshKey }: Props) {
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

  const { subtotals, preTaxAmount, tax, total, deductible, totalDue } = preview;

  return (
    <section className="rounded-lg bg-secondary p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Totals</h2>
        <span className="text-xs text-muted-foreground">
          Rule v{preview.rule.version} — {preview.rule.name}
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

        <dt className="mt-2 col-span-2 border-t border-border" />

        <dt className="font-semibold text-foreground">Materials</dt>
        <dd className="text-right font-semibold text-foreground">{$(subtotals.materials)}</dd>

        <dt className="font-semibold text-foreground">Labor</dt>
        <dd className="text-right font-semibold text-foreground">{$(subtotals.labor)}</dd>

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
    </section>
  );
}
