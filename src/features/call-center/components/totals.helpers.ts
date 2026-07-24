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
  const exceedsCost = p.deductibleExceedsCost ?? (p.total > 0 && p.deductible > p.total);

  return {
    materials: p.subtotals.materials,
    labour: p.subtotals.labor,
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

/**
 * shopTotal = shopAmount + Σ(shopAmount × taxRate%) + adminFee + adminFeeTax + deductible.
 * `taxRates` are the already-resolved percentages (one per tax component). The
 * fee / deductible inputs carry their own sign (negative = deduction), so they're
 * summed as-is — matching the legacy GlassBooking "Shop Invoice" panel.
 */
export function computeVariance(
  shop: ShopInvoiceInput,
  taxRates: number[],
  systemTotal: number,
  tolerance: number,
): VarianceResult {
  const amt = num(shop.shopAmount);
  const started = shop.shopAmount.trim() !== '' && amt > 0;
  const taxSum = taxRates.reduce((sum, rate) => sum + (amt * rate) / 100, 0);
  const shopTotal =
    amt + taxSum + num(shop.adminFee) + num(shop.adminFeeTax) + num(shop.deductible);
  const variance = shopTotal - systemTotal;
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
