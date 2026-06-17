import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { claimsApi } from '../api/claims.api';
import type { ApiErrorResponse } from '../../../types/api.types';

interface PendingCsrAuditBannerProps {
  controlNo: string;
  /** Render nothing when the claim doesn't need approval. Keeping the
   *  gate inside the component lets callers mount it unconditionally. */
  pendingCsrAudit: boolean;
  /** Called after a successful approval so the host page can refresh its
   *  claim state (the flag is now false server-side). */
  onApproved?: () => void;
}

/**
 * Sprint 2 — Audit Control. Amber banner shown on the claim edit page when
 * the workshop's part selection is awaiting CSR sign-off
 * (claim.pendingCsrAudit === true). Approving PATCHes the flag to false,
 * which clears the workshop portal's "CSR audit required" alert and writes
 * a dedicated `claim.csr_audit_approved` row to the audit timeline.
 *
 * Self-contained: owns its in-flight state and API call so host pages
 * (NewClaimPage edit mode today; anywhere else later) just mount it with
 * the claim's controlNo + flag.
 */
export function PendingCsrAuditBanner({
  controlNo,
  pendingCsrAudit,
  onApproved,
}: PendingCsrAuditBannerProps) {
  const [approving, setApproving] = useState(false);
  // Synchronous re-entry guard — `approving` state lags a tick behind the
  // click under React 18 batching; the ref closes that window.
  const inFlight = useRef(false);

  if (!pendingCsrAudit) return null;

  async function handleApprove() {
    if (inFlight.current) return;
    inFlight.current = true;
    setApproving(true);
    try {
      await claimsApi.update(controlNo, { pendingCsrAudit: false });
      toast.success(`Recommended parts approved — ${controlNo}`, { duration: 6000 });
      onApproved?.();
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'Failed to approve recommendations. Please try again.');
    } finally {
      inFlight.current = false;
      setApproving(false);
    }
  }

  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <svg
          className="mt-0.5 size-4 shrink-0 text-amber-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>
          {approving
            ? 'Submitting approval…'
            : 'The workshop’s part selection is awaiting your audit approval.'}
        </span>
      </div>
      <Button
        size="sm"
        onClick={handleApprove}
        isLoading={approving}
        disabled={approving}
        className="shrink-0 self-start bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600 sm:self-auto"
      >
        Approve Recommendations
      </Button>
    </div>
  );
}
