/**
 * Value formatting for the batch-posting surfaces.
 *
 * Split out of `components/BatchPostingShared.tsx` because a module that exports React
 * components may not also export plain functions without breaking Fast Refresh — and
 * these have no JSX in them, so they belong outside the component file regardless.
 */

/**
 * `−$1,234.56`, with a real U+2212 MINUS rather than a hyphen.
 *
 * Deliberately not `formatCurrency` (en-US **USD**, `$1,234.56`) or `formatCad`
 * (`CA$1,234`, no decimals when whole): these are journal amounts that must reconcile
 * line-by-line to a document total, so decimals are always shown and the sign is
 * typographic. Accepts a string because the API sends Decimals as text.
 */
export function money(n: number | string): string {
  const v = typeof n === 'string' ? parseAmount(n) : n;
  return (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Parse an amount the API sent as a string.
 *
 * Exists because every amount in a posting row is text. `Math.abs(s)` happens to coerce
 * and `s < 0` happens to work, so it is easy to believe no parsing is needed — but
 * `rows.reduce((t, r) => t + r.amount, 0)` CONCATENATES, and the expanded G/L panel is
 * required to sum to the document total. Non-numeric text yields 0 rather than NaN so a
 * single bad row cannot blank a whole total.
 */
export function parseAmount(s: string | number | null | undefined): number {
  if (typeof s === 'number') return Number.isFinite(s) ? s : 0;
  const v = Number.parseFloat(String(s ?? '').replace(/[,\s]/g, ''));
  return Number.isFinite(v) ? v : 0;
}

/** Sum a column of API-supplied string amounts. Never `+` them directly. */
export function sumAmounts(rows: ReadonlyArray<{ amount: string }>): number {
  return rows.reduce((total, r) => total + parseAmount(r.amount), 0);
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
