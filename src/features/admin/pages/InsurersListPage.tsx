import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { insurersApi, type InsurerSummary } from '../api/pricingRules.api';
import { PencilIcon } from '../components/icons';
import type { ApiErrorResponse } from '../../../types/api.types';

/** "BC, CA" / "CA" / "—" — compact region cell like GB's Country + Province. */
function region(i: InsurerSummary): string {
  const parts = [i.province, i.country].filter(Boolean);
  return parts.length ? parts.join(', ') : '—';
}

export function InsurersListPage() {
  const navigate = useNavigate();
  const [insurers, setInsurers] = useState<InsurerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    insurersApi
      .list()
      .then((i) => !cancelled && setInsurers(i))
      .catch((err: ApiErrorResponse | undefined) => !cancelled && setError(err?.message ?? 'Failed to load insurers.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-xl font-semibold text-foreground">Insurers</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The carriers claims are billed to. Each insurer's <em>default rule</em> is its carrier-wide
            base price rule — so we always know which price rule is for which insurance company.
          </p>
        </div>
        <Button onClick={() => navigate('/call-center/admin/insurers/new')}>New insurer</Button>
      </header>

      {loading && <p className="text-sm text-muted-foreground">Loading insurers…</p>}
      {error && !loading && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      )}

      {!loading && !error && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Insurer</th>
                <th className="px-4 py-3 font-medium">Carrier #</th>
                <th className="px-4 py-3 font-medium">Region</th>
                <th className="px-4 py-3 font-medium" title="The carrier-wide base rule claims price with">
                  Default price rule
                </th>
                <th className="px-4 py-3 font-medium" title="Pricing rules keyed to this carrier (base + group/shop exceptions)">
                  Rules
                </th>
                <th className="px-4 py-3 font-medium" title="Claims billed to this carrier">
                  Claims
                </th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {insurers.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    No insurers yet.
                  </td>
                </tr>
              )}
              {insurers.map((i) => (
                <tr
                  key={i.id}
                  onClick={() => navigate(`/call-center/admin/insurers/${i.id}`)}
                  className="cursor-pointer transition-colors hover:bg-accent"
                >
                  <td className="px-4 py-3 font-medium text-foreground">
                    {i.name}
                    <span className="ml-2 text-xs text-muted-foreground">{i.code}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{i.carrierNumber ?? '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground">{region(i)}</td>
                  <td className="px-4 py-3">
                    {i.defaultRule ? (
                      <span className="text-foreground">
                        {i.defaultRule.name}
                        <span className="ml-1 text-xs text-muted-foreground">v{i.defaultRule.version}</span>
                        {!i.defaultRule.complete && (
                          <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                            Incomplete
                          </span>
                        )}
                      </span>
                    ) : (
                      <span
                        className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700"
                        title="Open the insurer to assign one"
                      >
                        None — claims can't price
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{i.ruleCount}</td>
                  <td className="px-4 py-3 text-muted-foreground">{i.claimCount}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        i.active
                          ? 'text-xs font-medium text-emerald-600'
                          : 'text-xs font-medium text-muted-foreground'
                      }
                    >
                      {i.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<PencilIcon />}
                      onClick={() => navigate(`/call-center/admin/insurers/${i.id}`)}
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
