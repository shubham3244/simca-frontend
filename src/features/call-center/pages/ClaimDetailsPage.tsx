import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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

  const [claim,   setClaim]   = useState<ClaimDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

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

  const handleApprove = () => {
    // TODO: wire to PATCH /claims/:id { pendingCsrAudit: false } in a follow-up step.
    navigate('/call-center/claims');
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
