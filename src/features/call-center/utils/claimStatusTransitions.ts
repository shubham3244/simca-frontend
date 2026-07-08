import type { ClaimStatus } from '../types/claim.types';

/**
 * MIRRORS the backend `claim-status.transitions.ts`. The backend is
 * authoritative (it enforces + returns 400/403); this drives the dropdown so
 * the CSR is only offered LEGAL moves. Keep the two in sync.
 *
 * Forward moves (→ In Process / Invoiced / Exported) are automatic, not manual;
 * Exported is terminal; Credited / Credited-Exported are deferred pending the
 * credit-rebuild walkthrough.
 */
type MinRole = 'CSR' | 'MANAGER';

const MANUAL_TRANSITIONS: Record<string, Partial<Record<ClaimStatus, MinRole>>> = {
  OPEN:              { CANCELLED: 'CSR' },
  IN_PROCESS:        { CANCELLED: 'CSR', OPEN: 'MANAGER' },
  INVOICED:          { IN_PROCESS: 'MANAGER' },
  EXPORTED:          {},
  CANCELLED:         {},
  CREDITED:          {},
  CREDITED_EXPORTED: {},
};

const isElevated = (role: string | null | undefined): boolean =>
  role === 'MANAGER' || role === 'ADMIN';

/** Target statuses `role` may MANUALLY move a claim to from `from` (empty = none). */
export function allowedNextStatuses(
  from: ClaimStatus,
  role: string | null | undefined,
): ClaimStatus[] {
  const targets = MANUAL_TRANSITIONS[from] ?? {};
  return (Object.entries(targets) as Array<[ClaimStatus, MinRole]>)
    .filter(([, min]) => min === 'CSR' || isElevated(role))
    .map(([to]) => to);
}
