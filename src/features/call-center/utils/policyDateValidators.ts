/**
 * Policy coverage-window advisory for the New Claim form.
 *
 * A claim whose LOSS date falls outside the policy's coverage window — before the
 * effective date, or after the expiry date — may not be covered. That usually
 * means a wrong policy period or the wrong carrier was selected, and (like a
 * mistyped policy number) it's a common root cause of wrong rates → credit +
 * rebuild. This surfaces it inline so the CSR catches it early.
 *
 * Like the per-carrier policy-number check ([[carrierPolicyValidators]]) this is
 * a SOFT, advisory-only signal: it must NEVER block save. All three dates are
 * still being entered/corrected during a draft, so any blank date short-circuits
 * to "ok" (nothing to compare yet).
 *
 * The new-claim DatePickers constrain expiry ≥ today and loss ≤ today, so a
 * fresh claim can't normally be built with loss-after-expiry — but an
 * EDIT-loaded claim on an already-expired policy can, which is precisely the
 * case worth flagging.
 *
 * Dates are yyyy-mm-dd strings (the form/DatePicker format), so plain
 * lexicographic comparison is chronological — matching the form's existing
 * date-bound checks (e.g. `value <= getTodayString()`).
 */

export type PolicyDateStatus =
  /** Loss date is within the window, or a date is blank (nothing to compare). */
  | { ok: true }
  /** Loss date is outside the coverage window; `message` says how. */
  | { ok: false; message: string };

export function checkPolicyDates(
  effectiveDate: string | null | undefined,
  expiryDate: string | null | undefined,
  lossDate: string | null | undefined,
): PolicyDateStatus {
  const loss = (lossDate ?? '').trim();
  if (!loss) return { ok: true };

  const effective = (effectiveDate ?? '').trim();
  if (effective && loss < effective) {
    return {
      ok: false,
      message:
        "The loss date is before the policy's effective date — the policy may not have been in effect yet. Double-check the dates or the carrier.",
    };
  }

  const expiry = (expiryDate ?? '').trim();
  if (expiry && loss > expiry) {
    return {
      ok: false,
      message:
        "The loss date is after the policy's expiry date — coverage may have lapsed. Double-check the dates or the carrier.",
    };
  }

  return { ok: true };
}
