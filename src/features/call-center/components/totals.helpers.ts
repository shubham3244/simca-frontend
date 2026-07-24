import type { ComputedTaxComponent, PricingPreview } from '../api/claims.api';

/** Minimal shape the tax-rate helpers need — just a named component + rate. */
export type ComputedTaxComponentLike = Pick<ComputedTaxComponent, 'name' | 'rate'>;

/**
 * The redesigned Totals section (Akash 2026-07-23) splits into a LEFT
 * "System total" (read-only, from the engine) and a RIGHT "Shop invoice"
 * (CSR keys the shop's actual bill) with a ±tolerance variance gate.
 *
 * These helpers keep the arithmetic out of the component so it can be
 * unit-tested in isolation and so the LEFT column mirrors the BE
 * `calculateInvoiceTotals` output exactly — including the engine's SIGNS:
 * the engine emits admin fee / admin-fee-tax as POSITIVE magnitudes and the
 * panel DISPLAYS them negated (they are TAG's cut, deducted from the
 * shop-payment view — Akash 2026-07-17), and the deductible is a deduction.
 */

/** Left-column shape — every value is the FINAL figure the panel renders. */
export interface SystemTotals {
  materials: number;
  labour: number;
  /** Net BUY_BACK/REBATE adjustment (already signed, usually negative). The
   *  engine folds it INTO preTaxAmount but NOT into materials/labour, so it must
   *  be shown as its own line or materials + labour won't reconcile to Subtotal. */
  credit: number;
  subtotal: number;
  /** Province-correct tax rows straight from the engine: [GST 5, PST 7] for
   *  BC, [HST 13] for ON, [GST 5, QST 9.975] for QC. Never hardcode HST. */
  taxComponents: ComputedTaxComponent[];
  /** Positive magnitude from the engine; the panel shows it negated. */
  adminFee: number;
  /** Positive magnitude (GST/HST only on the fee); shown negated. */
  adminFeeTax: number;
  /** Deductible actually applied, capped at the pre-deductible total. Shown negated. */
  deductible: number;
  /** The on-file deductible before capping — for the "exceeds cost" warning copy. */
  rawDeductible: number;
  /** True when the deductible exceeds the repair cost (claim doesn't go through
   *  insurance — Julie 2026-07-10). */
  exceedsCost: boolean;
  /** FINAL net: subtotal + tax − adminFee − adminFeeTax − deductible.
   *  This is the number the shop invoice is reconciled against. */
  total: number;
}

/**
 * Map an engine pricing-preview onto the left-column figures. Defensive about
 * a version-skewed backend (derives appliedDeductible / totalDue /
 * deductibleExceedsCost when absent), mirroring the math the old TotalsPanel
 * did inline so the panel never renders "$NaN".
 */
export function mapSystemTotals(p: PricingPreview): SystemTotals {
  const cappedDeductible = Number.isFinite(p.appliedDeductible)
    ? p.appliedDeductible
    : Math.min(p.deductible, Math.max(0, p.total));
  const amountDue = Number.isFinite(p.totalDue)
    ? p.totalDue
    : Math.round((p.total - cappedDeductible) * 100) / 100;
  // Align the fallback with the cap boundary (Math.max(0, total)): exceedsCost is
  // true exactly when the cap on line above actually clamps the deductible —
  // including the total===0 case (deductible on file, nothing owed).
  const exceedsCost = p.deductibleExceedsCost ?? (p.deductible > Math.max(0, p.total));

  return {
    materials: p.subtotals.materials,
    labour: p.subtotals.labor,
    credit: p.subtotals.credit,
    subtotal: p.preTaxAmount,
    taxComponents: p.tax.components,
    adminFee: p.adminFee ?? 0,
    adminFeeTax: p.adminFeeTax ?? 0,
    deductible: cappedDeductible,
    rawDeductible: p.deductible,
    exceedsCost,
    total: amountDue,
  };
}

/** A province-agnostic tax label, e.g. "GST 5% + PST 7%" / "HST 13%". */
export function taxLabelOf(components: ComputedTaxComponent[]): string | null {
  return components.length > 0
    ? components.map((c) => `${c.name} ${c.rate}%`).join(' + ')
    : null;
}

/** RIGHT-column raw string inputs (kept as strings so blank ≠ 0). */
export interface ShopInvoiceInput {
  shopAmount: string;
  adminFee: string;
  adminFeeTax: string;
  deductible: string;
}

export interface VarianceResult {
  /** The shop amount has been entered (> 0) — drives the empty state. */
  started: boolean;
  shopTotal: number;
  /** shopTotal − systemTotal. Positive = shop billed MORE. */
  variance: number;
  /** |variance| strictly over tolerance → reason + proof required. */
  over: boolean;
  /** Reconciles to the penny. */
  matches: boolean;
}

const num = (s: string): number => parseFloat(s) || 0;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Resolved shop-side tax component: percentage + how it cascades. */
export interface VarianceTaxRate {
  rate: number;
  base: ComputedTaxComponent['base'];
}

/**
 * shopTotal = shopAmount + tax + adminFee + adminFeeTax + deductible, where the
 * fee/deductible inputs carry their own sign (negative = deduction).
 *
 * Tax must mirror the engine's TWO-PASS cascade (pricing-rule.service.ts
 * computeTaxBreakdown), not a flat sum: PRE_TAX components are charged on the
 * shop amount; PRE_TAX_PLUS_GST components (e.g. Quebec QST) are charged on
 * (shopAmount + Σ PRE_TAX tax). Each component is rounded to the cent like the
 * engine, so an identical shop invoice reconciles to exactly $0 (no phantom
 * QC variance / sub-cent mismatch).
 */
export function computeVariance(
  shop: ShopInvoiceInput,
  taxRates: VarianceTaxRate[],
  systemTotal: number,
  tolerance: number,
): VarianceResult {
  const amt = num(shop.shopAmount);
  const started = shop.shopAmount.trim() !== '' && amt > 0;

  const gstSum = round2(
    taxRates
      .filter((t) => t.base !== 'PRE_TAX_PLUS_GST')
      .reduce((sum, t) => sum + round2((amt * t.rate) / 100), 0),
  );
  const cascadeBase = round2(amt + gstSum);
  const compoundSum = round2(
    taxRates
      .filter((t) => t.base === 'PRE_TAX_PLUS_GST')
      .reduce((sum, t) => sum + round2((cascadeBase * t.rate) / 100), 0),
  );
  const taxSum = round2(gstSum + compoundSum);

  const shopTotal = round2(
    amt + taxSum + num(shop.adminFee) + num(shop.adminFeeTax) + num(shop.deductible),
  );
  const variance = round2(shopTotal - systemTotal);
  return {
    started,
    shopTotal,
    variance,
    over: Math.abs(variance) > tolerance,
    matches: Math.abs(variance) < 0.005,
  };
}

/** Starter reason list — placeholder until Akash confirms the real set. */
export const DEFAULT_VARIANCE_REASONS = [
  'Additional part not in original estimate',
  'Different glass used (OEM vs aftermarket)',
  'Extra labour / calibration required',
  'Price-rule / NAGS mismatch',
  'Tax or fee discrepancy',
  'Other',
] as const;

/** Default variance tolerance — Amanda's $20 short-pay threshold. */
export const DEFAULT_VARIANCE_TOLERANCE = 20;
