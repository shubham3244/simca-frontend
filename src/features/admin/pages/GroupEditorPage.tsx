import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Checkbox } from '../../../components/ui/Checkbox';
import { COUNTRIES } from '../../../lib/locations';
import {
  pricingRulesApi,
  type CreateGroupInput,
  type GroupKind,
  type ShopRef,
} from '../api/pricingRules.api';
import type { ApiErrorResponse } from '../../../types/api.types';

const KINDS: GroupKind[] = ['BELRON', 'NOVUS', 'ISP', 'OTHER'];
const KIND_LABEL: Record<GroupKind, string> = {
  BELRON: 'BELRON',
  NOVUS: 'NOVUS',
  ISP: 'ISP (independent)',
  OTHER: 'Other (custom set)',
};

/** Suggest a code from the name: UPPER, non-alphanumerics → dashes, trimmed. */
function deriveCode(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/**
 * Create / edit a shop-group and its membership. A shop belongs to at most one
 * group; the checkboxes flag shops already in another group so the CSR doesn't
 * silently move them.
 */
export function GroupEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('ISP');
  const [country, setCountry] = useState('');
  const [active, setActive] = useState(true);
  const [allShops, setAllShops] = useState<ShopRef[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [shopFilter, setShopFilter] = useState('');
  const [groupNameById, setGroupNameById] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const load = async () => {
      const [shops, groupList] = await Promise.all([
        pricingRulesApi.listAllShops(),
        pricingRulesApi.listGroups(),
      ]);
      if (cancelled) return;
      setAllShops(shops);
      setGroupNameById(Object.fromEntries(groupList.map((g) => [g.id, g.name])));

      if (isEdit && id) {
        const g = await pricingRulesApi.getGroup(id);
        if (cancelled) return;
        setCode(g.code);
        setName(g.name);
        setKind(g.kind);
        setCountry(g.country ?? '');
        setActive(g.active);
        setSelected(new Set(g.shops.map((s) => s.id)));
      }
    };

    load()
      .catch((err: ApiErrorResponse | undefined) => setError(err?.message ?? 'Failed to load.'))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  const memberCount = selected.size;
  const sortedShops = useMemo(() => {
    const sorted = [...allShops].sort((a, b) => a.name.localeCompare(b.name));
    const t = shopFilter.trim().toLowerCase();
    return t
      ? sorted.filter((s) => s.name.toLowerCase().includes(t) || s.code.toLowerCase().includes(t))
      : sorted;
  }, [allShops, shopFilter]);

  function toggle(shopId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(shopId)) next.delete(shopId);
      else next.add(shopId);
      return next;
    });
  }

  async function onSave() {
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Code and name are required.');
      return;
    }
    setSaving(true);
    try {
      const body: CreateGroupInput = {
        code: code.trim(),
        name: name.trim(),
        kind,
        country: country.trim() || undefined,
      };
      const groupId = isEdit && id
        ? // '' → null clears the country on update ('' would be dropped as undefined)
          (await pricingRulesApi.updateGroup(id, { ...body, active, country: country.trim() || null })).id
        : (await pricingRulesApi.createGroup(body)).id;
      await pricingRulesApi.setGroupShops(groupId, [...selected]);
      navigate('/call-center/admin/groups');
    } catch (err) {
      setError((err as ApiErrorResponse)?.message ?? 'Save failed.');
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      await pricingRulesApi.deleteGroup(id);
      navigate('/call-center/admin/groups');
    } catch (err) {
      setError((err as ApiErrorResponse)?.message ?? 'Delete failed.');
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <button
          onClick={() => navigate('/call-center/admin/groups')}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to groups
        </button>
        <h1 className="mt-2 text-xl font-semibold text-foreground">
          {isEdit ? 'Edit shop group' : 'New shop group'}
        </h1>
      </header>

      {error && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      )}

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Name"
            value={name}
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
              // auto-fill the code from the name until the admin edits it themselves
              if (!isEdit && !codeTouched) setCode(deriveCode(v));
            }}
            placeholder="e.g. Novus British Columbia"
          />
          <Input
            label="Code"
            value={code}
            onChange={(e) => { setCode(e.target.value); setCodeTouched(true); }}
            placeholder="e.g. NOVUS-BC"
            helperText={isEdit ? undefined : 'Auto-filled from the name — a short unique key. Edit if you want.'}
          />
          <Select
            label="Kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as GroupKind)}
            helperText="Brand category (Belron / Novus / ISP = independent). A label only — pricing follows the shops in the group, not the kind."
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </Select>
          <Select label="Country (optional)" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">—</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </Select>
        </div>
        {isEdit && <Checkbox label="Active" checked={active} onChange={(e) => setActive(e.target.checked)} />}
      </section>

      <section className="space-y-3 rounded-lg border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Member shops
          </h2>
          <span className="text-xs text-muted-foreground">{memberCount} selected</span>
        </div>
        <Input
          value={shopFilter}
          onChange={(e) => setShopFilter(e.target.value)}
          placeholder="Search shops by name or code…"
        />
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {sortedShops.length === 0 && (
            <p className="px-2 py-3 text-sm text-muted-foreground">No shops match “{shopFilter}”.</p>
          )}
          {sortedShops.map((s) => {
            const inOtherGroup = s.groupId != null && s.groupId !== id && !selected.has(s.id);
            const otherGroupName = inOtherGroup ? (s.groupId ? groupNameById[s.groupId] : undefined) : undefined;
            return (
              <label
                key={s.id}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent"
              >
                <Checkbox checked={selected.has(s.id)} onChange={() => toggle(s.id)} />
                <span className="flex-1 text-sm text-foreground">
                  {s.name} <span className="text-xs text-muted-foreground">{s.code}</span>
                </span>
                {inOtherGroup && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                    in {otherGroupName ?? 'another group'}
                  </span>
                )}
              </label>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Checking a shop already in another group moves it here — a shop belongs to one group.
        </p>
      </section>

      <div className="flex items-center justify-between">
        <div>
          {isEdit &&
            (confirmingDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Delete this group?</span>
                <Button variant="destructive" size="sm" onClick={onDelete} isLoading={saving}>
                  Confirm delete
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmingDelete(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmingDelete(true)}>
                Delete
              </Button>
            ))}
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={() => navigate('/call-center/admin/groups')}>
            Cancel
          </Button>
          <Button onClick={onSave} isLoading={saving}>
            {isEdit ? 'Save changes' : 'Create group'}
          </Button>
        </div>
      </div>
    </div>
  );
}
