import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/Select';
import {
  pricingRulesApi,
  type GroupSummary,
  type PricingRuleSummary,
  type RuleScope,
} from '../api/pricingRules.api';
import { PencilIcon } from '../components/icons';
import { PricingPreviewPanel } from '../components/PricingPreviewPanel';
import type { ApiErrorResponse } from '../../../types/api.types';

type ScopeFilter = 'ALL' | RuleScope;

const SCOPE_LABEL: Record<RuleScope, string> = {
  DEFAULT: 'Default',
  INSURER: 'Insurer',
  SHOP_GROUP: 'Shop group',
  SHOP_LOCATION: 'Shop location',
};

/** What a rule is keyed to, in plain words — insurer / group / shop codes. */
function appliesTo(r: PricingRuleSummary): string {
  const parts: string[] = [];
  if (r.insurer) parts.push(r.insurer.code);
  if (r.group) parts.push(`group:${r.group.code}`);
  if (r.shop) parts.push(`shop:${r.shop.code}`);
  return parts.length ? parts.join(' · ') : 'All (baseline)';
}

export function PricingRulesListPage() {
  const navigate = useNavigate();
  const [rules, setRules] = useState<PricingRuleSummary[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([pricingRulesApi.listRules(), pricingRulesApi.listGroups()])
      .then(([r, g]) => {
        if (cancelled) return;
        setRules(r);
        setGroups(g);
      })
      .catch((err: ApiErrorResponse | undefined) => {
        if (!cancelled) setError(err?.message ?? 'Failed to load pricing rules.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () => (scope === 'ALL' ? rules : rules.filter((r) => r.scope === scope)),
    [rules, scope],
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Price Rules</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The pricing hierarchy — a baseline plus insurer, shop-group and shop-location
            overrides. The most specific rule wins when a claim is priced.
          </p>
        </div>
        <Button onClick={() => navigate('/call-center/admin/pricing-rules/new')}>
          New rule
        </Button>
      </header>

      {/* Shop-group summary strip */}
      {groups.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {groups.map((g) => (
            <div
              key={g.id}
              className="rounded-lg border border-border bg-card px-4 py-2.5 text-sm"
            >
              <span className="font-medium text-foreground">{g.name}</span>
              <span className="ml-2 text-muted-foreground">
                {g.shopCount} shop{g.shopCount === 1 ? '' : 's'} · {g.ruleCount} rule
                {g.ruleCount === 1 ? '' : 's'}
              </span>
            </div>
          ))}
        </div>
      )}

      <PricingPreviewPanel />

      <div className="w-56">
        <Select
          label="Filter by scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as ScopeFilter)}
        >
          <option value="ALL">All scopes</option>
          <option value="DEFAULT">Default (baseline)</option>
          <option value="INSURER">Insurer</option>
          <option value="SHOP_GROUP">Shop group</option>
          <option value="SHOP_LOCATION">Shop location</option>
        </Select>
      </div>

      {loading && <p className="text-sm text-muted-foreground">Loading pricing rules…</p>}
      {error && !loading && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      )}

      {!loading && !error && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Scope</th>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Applies to</th>
                <th className="px-4 py-3 font-medium">Ver</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Updated</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    No pricing rules{scope !== 'ALL' ? ' for this scope' : ''}.
                  </td>
                </tr>
              )}
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => navigate(`/call-center/admin/pricing-rules/${r.id}`)}
                  className="cursor-pointer transition-colors hover:bg-accent"
                >
                  <td className="px-4 py-3">
                    <span className="rounded bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                      {SCOPE_LABEL[r.scope]}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground">{r.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{appliesTo(r)}</td>
                  <td className="px-4 py-3 text-muted-foreground">v{r.version}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        r.active
                          ? 'text-xs font-medium text-emerald-600'
                          : 'text-xs font-medium text-muted-foreground'
                      }
                    >
                      {r.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {new Date(r.updatedAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<PencilIcon />}
                      onClick={() => navigate(`/call-center/admin/pricing-rules/${r.id}`)}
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
