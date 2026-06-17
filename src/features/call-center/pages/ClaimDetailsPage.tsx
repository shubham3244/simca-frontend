import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/Tabs';
import { ClaimInfoTab } from '../components/ClaimInfoTab';
import { PartsAndInvoiceTab } from '../components/PartsAndInvoiceTab';
import { claimsApi } from '../api/claims.api';
import type { ApiErrorResponse } from '../../../types/api.types';
import type { ClaimDetail } from '../types/claim-detail.types';

type TabValue = 'info' | 'parts';

export function ClaimDetailsPage() {
  const navigate = useNavigate();
  const params = useParams<{ controlNo: string }>();
  const [tab, setTab] = useState<TabValue>('info');

  const [claim,     setClaim]     = useState<ClaimDetail | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);
  /** True while a PATCH /claims/:id { pendingCsrAudit: false } request is
   *  in flight. Used to disable the Approve button so a CSR can't
   *  double-click it and emit two audit rows. */
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (!params.controlNo) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    claimsApi
      .findOne(params.controlNo) // BE accepts UUID or controlNo
      .then((c) => { if (!cancelled) setClaim(c); })
      .catch((err: ApiErrorResponse | undefined) => {
        if (cancelled) return;
        if (err?.statusCode === 404) {
          // Bounce to list — claim doesn't exist (or wrong shop).
          navigate('/call-center/claims', { replace: true });
          return;
        }
        setError(err?.message ?? 'Failed to load claim.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [params.controlNo, navigate]);

  /**
   * Sprint 2 completion (2026-06-09): the CSR approves the recommended-parts
   * audit. PATCHes pendingCsrAudit:false so the workshop's amber alert clears
   * and the BE writes a dedicated `claim.csr_audit_approved` audit row.
   * Navigates back to the queue afterward — approval is the end-state of the
   * CSR's review session for this claim.
   *
   * NOTE: this page is currently unrouted (/call-center/claims/:controlNo
   * goes to NewClaimPage edit mode, which hosts PendingCsrAuditBanner for
   * the same action). Kept correct so re-routing it later doesn't revive
   * a stale handler.
   */
  const handleApprove = async () => {
    if (!claim || approving) return;
    setApproving(true);
    try {
      await claimsApi.update(claim.controlNo, { pendingCsrAudit: false });
      toast.success(`Recommended parts approved — ${claim.controlNo}`, { duration: 6000 });
      navigate('/call-center/claims');
    } catch (err) {
      const apiErr = err as ApiErrorResponse | undefined;
      toast.error(apiErr?.message ?? 'Failed to approve recommendations. Please try again.');
      // Leave the user on the page so they can retry — don't navigate away
      // on failure.
    } finally {
      setApproving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl bg-card p-8 text-center text-sm text-muted-foreground">
        Loading claim…
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!claim) return null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          to="/call-center/claims"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <svg
            className="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          Back to Claims
        </Link>
      </div>

      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            Claim Details
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
            {claim.controlNo}
          </h1>
        </div>
        <StatusBadge status={claim.status} className="self-start text-sm sm:self-auto" />
      </header>

      <Tabs<TabValue> value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="info">Claim Info</TabsTrigger>
          <TabsTrigger value="parts">Parts &amp; Invoice</TabsTrigger>
        </TabsList>

        <div className="mt-6">
          <TabsContent value="info">
            <ClaimInfoTab
              claim={claim}
              onApproveRecommendations={handleApprove}
              approving={approving}
            />
          </TabsContent>
          <TabsContent value="parts">
            <PartsAndInvoiceTab claim={claim} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
