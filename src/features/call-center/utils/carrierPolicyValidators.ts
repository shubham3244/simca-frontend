/**
 * Per-carrier policy-number format validation.
 *
 * Source of truth: Maheshwar's "Policy Numbers - Carriers - Regex Format"
 * workbook (2026-07). Each insurer issues policy numbers in its own shape, so a
 * policy number is only meaningful when checked against the SELECTED carrier's
 * pattern — e.g. a Peel number (`A` + 10 digits) is invalid for BCAA (`CAR` + 7
 * digits). All six patterns are verified against every sample row in that
 * workbook (78/78 match).
 *
 * This is consumed as a SOFT, advisory check on the New Claim form. It must
 * NEVER block save: `policyNumber` is a send-tier field, so a claim has to stay
 * saveable while the number is blank or being corrected. It flags a mismatch
 * inline so the CSR can catch a wrong carrier / mistyped number early — the root
 * cause of wrong rates (→ credit + rebuild). Carriers we have no rule for are
 * left unchecked (never flagged).
 */

export interface CarrierPolicyRule {
  /** Short human label for messages, e.g. "BCAA". */
  label: string;
  /** Anchored format regex. No `g`/`y` flag — safe to reuse with `.test()`. */
  pattern: RegExp;
  /** A valid example to show the CSR. */
  example: string;
  /** Plain-language shape, e.g. "CAR followed by 7 digits". */
  describe: string;
}

/**
 * Normalize a carrier label to a lookup key: trim, upper-case, unify unicode
 * dashes to a hyphen, and collapse internal whitespace. This mirrors the BE
 * `normalizeCarrier` (trim + upper) with extra dash/space tolerance so minor
 * display-name variations still resolve to the same rule.
 */
export function normalizeCarrierKey(carrier: string | null | undefined): string {
  return (carrier ?? '')
    .trim()
    .toUpperCase()
    .replace(/[‐-―]/g, '-') // en/em/figure dashes → hyphen
    .replace(/\s+/g, ' ');
}

/** Canonical (already-normalized) carrier key → format rule. */
export const CARRIER_POLICY_RULES: Record<string, CarrierPolicyRule> = {
  'BCAA INSURANCE': {
    label: 'BCAA',
    pattern: /^CAR\d{7}$/i,
    example: 'CAR1234567',
    describe: 'CAR followed by 7 digits',
  },
  'CAA - SK & MB': {
    label: 'CAA – SK & MB',
    pattern: /^A\d{9}$/,
    example: 'A001165344',
    describe: 'A followed by 9 digits',
  },
  'HD MUTUAL INSURANCE': {
    label: 'HD Mutual',
    pattern: /^\d{5}[Aa]\d{2}$/,
    example: '36021A01',
    describe: '5 digits, then A, then 2 digits',
  },
  'HEARTLAND INSURANCE': {
    label: 'Heartland',
    pattern: /^\d{5}(?:\d{2})?(?:NS)?[Aa]\d{2}$/,
    example: '94402A01',
    describe: '5 or 7 digits, optional NS, then A and 2 digits',
  },
  'PEEL MUTUAL INSURANCE': {
    label: 'Peel Mutual',
    pattern: /^A\d{10}$/,
    example: 'A1000026691',
    describe: 'A followed by 10 digits',
  },
  STRATFORD: {
    label: 'Stratford',
    pattern: /^[A-Z]{3}(?:\d{4}|\d{6})-\d{2}$/i,
    example: 'CAP0001-04',
    describe: '3 letters, 4 or 6 digits, a hyphen, then 2 digits',
  },
};

/** Tolerant aliases (normalized) → canonical key, for common label variants. */
const CARRIER_ALIASES: Record<string, string> = {
  BCAA: 'BCAA INSURANCE',
  CAA: 'CAA - SK & MB',
  'CAA SK & MB': 'CAA - SK & MB',
  'CAA - SK&MB': 'CAA - SK & MB',
  'HD MUTUAL': 'HD MUTUAL INSURANCE',
  HEARTLAND: 'HEARTLAND INSURANCE',
  'PEEL MUTUAL': 'PEEL MUTUAL INSURANCE',
  PEEL: 'PEEL MUTUAL INSURANCE',
  'STRATFORD INSURANCE': 'STRATFORD',
};

/**
 * Resolve the format rule for a carrier label, or null when we have no rule for
 * it (unknown carrier → not format-checked).
 */
export function getCarrierPolicyRule(
  carrier: string | null | undefined,
): CarrierPolicyRule | null {
  const key = normalizeCarrierKey(carrier);
  if (!key) return null;
  if (CARRIER_POLICY_RULES[key]) return CARRIER_POLICY_RULES[key];
  const alias = CARRIER_ALIASES[key];
  return alias ? (CARRIER_POLICY_RULES[alias] ?? null) : null;
}

export type PolicyNumberStatus =
  /** Passes, or blank, or the carrier has no rule (`known` says which). */
  | { ok: true; known: boolean }
  /** Non-blank value that fails a KNOWN carrier's format. */
  | { ok: false; known: true; message: string };

/**
 * Check a policy number against the SELECTED carrier's format.
 *
 * - Unknown carrier (no rule)  → `{ ok: true, known: false }` (don't validate).
 * - Blank value                → `{ ok: true, known: … }` (blank is a send-tier
 *   "required" concern handled elsewhere — never flag an empty field here).
 * - Otherwise                  → `ok` reflects the regex; on a mismatch a
 *   helpful, carrier-specific `message` is returned.
 */
export function checkPolicyNumber(
  carrier: string | null | undefined,
  value: string | null | undefined,
): PolicyNumberStatus {
  const rule = getCarrierPolicyRule(carrier);
  if (!rule) return { ok: true, known: false };

  const v = (value ?? '').trim();
  if (v === '') return { ok: true, known: true };

  if (rule.pattern.test(v)) return { ok: true, known: true };
  return {
    ok: false,
    known: true,
    message: `${rule.label} policy numbers look like ${rule.example} (${rule.describe}). Double-check the carrier selection or the policy number.`,
  };
}
