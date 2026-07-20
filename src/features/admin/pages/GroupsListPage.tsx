import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { pricingRulesApi, type GroupSummary } from '../api/pricingRules.api';
import { PencilIcon } from '../components/icons';
import type { ApiErrorResponse } from '../../../types/api.types';

export function GroupsListPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    pricingRulesApi
      .listGroups()
      .then((g) => !cancelled && setGroups(g))
      .catch((err: ApiErrorResponse | undefined) => !cancelled && setError(err?.message ?? 'Failed to load groups.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Shop Groups</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            A group is a collection of shops (Belron, Novus, or any set). Shop-group price rules
            apply to every shop in their group.
          </p>
        </div>
        <Button onClick={() => navigate('/call-center/admin/groups/new')}>New group</Button>
      </header>

      {loading && <p className="text-sm text-muted-foreground">Loading groups…</p>}
      {error && !loading && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      )}

      {!loading && !error && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Group</th>
                <th className="px-4 py-3 font-medium">Kind</th>
                <th className="px-4 py-3 font-medium">Shops</th>
                <th className="px-4 py-3 font-medium">Rules</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groups.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No groups yet.
                  </td>
                </tr>
              )}
              {groups.map((g) => (
                <tr
                  key={g.id}
                  onClick={() => navigate(`/call-center/admin/groups/${g.id}`)}
                  className="cursor-pointer transition-colors hover:bg-accent"
                >
                  <td className="px-4 py-3 font-medium text-foreground">
                    {g.name}
                    <span className="ml-2 text-xs text-muted-foreground">{g.code}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{g.kind}</td>
                  <td className="px-4 py-3 text-muted-foreground">{g.shopCount}</td>
                  <td className="px-4 py-3 text-muted-foreground">{g.ruleCount}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        g.active
                          ? 'text-xs font-medium text-emerald-600'
                          : 'text-xs font-medium text-muted-foreground'
                      }
                    >
                      {g.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<PencilIcon />}
                      onClick={() => navigate(`/call-center/admin/groups/${g.id}`)}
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
