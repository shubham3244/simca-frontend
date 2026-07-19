import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Checkbox } from '../../../components/ui/Checkbox';
import {
  pricingRulesApi,
  type CreatePricingRuleInput,
  type RuleMeta,
  type RuleScope,
  type UpdatePricingRuleInput,
} from '../api/pricingRules.api';
import type { ApiErrorResponse } from '../../../types/api.types';

const SCOPES: Array<{ value: RuleScope; label: string; hint: string }> = [
  { value: 'DEFAULT', label: 'Default (baseline)', hint: 'The floor — a complete config every claim inherits.' },
  { value: 'INSURER', label: 'Insurer', hint: 'Overrides for one carrier, on top of the baseline.' },
  { value: 'SHOP_GROUP', label: 'Shop group', hint: 'Overrides for a Belron/Novus group (optionally per carrier).' },
  { value: 'SHOP_LOCATION', label: 'Shop location', hint: 'Overrides for one shop (optionally per carrier).' },
];

const CREATE_TEMPLATE = `{
  "glassDiscountPct": { "foreignWindshield": 0 }
}`;

/**
 * Create / edit a pricing rule. Identity (scope + insurer/group/shop keys) is
 * fixed once created — changing what a rule applies to means a new rule. For now
 * the config body is edited as JSON; a field-by-field form matching the
 * GlassBooking price-rule editor replaces this block next (pending the field
 * screenshots). Save/validation/wiring here are final.
 */
export function PricingRuleEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [meta, setMeta] = useState<RuleMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // form state
  const [scope, setScope] = useState<RuleScope>('INSURER');
  const [insurerId, setInsurerId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [shopId, setShopId] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [active, setActive] = useState(true);
  const [configText, setConfigText] = useState(CREATE_TEMPLATE);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const load = async () => {
      const m = await pricingRulesApi.meta();
      if (cancelled) return;
      setMeta(m);

      if (isEdit && id) {
        const rule = await pricingRulesApi.getRule(id);
        if (cancelled) return;
        setScope(rule.scope);
        setInsurerId(rule.insurer?.id ?? '');
        setGroupId(rule.group?.id ?? '');
        setShopId(rule.shop?.id ?? '');
        setName(rule.name);
        setCountry(rule.country ?? '');
        setActive(rule.active);
        setConfigText(JSON.stringify(rule.config, null, 2));
      }
    };

    load()
      .catch((err: ApiErrorResponse | undefined) =>
        setError(err?.message ?? 'Failed to load the editor.'),
      )
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  const showInsurer = scope === 'INSURER' || scope === 'SHOP_GROUP' || scope === 'SHOP_LOCATION';
  const showGroup = scope === 'SHOP_GROUP';
  const showShop = scope === 'SHOP_LOCATION';
  const insurerRequired = scope === 'INSURER';

  const scopeHint = useMemo(() => SCOPES.find((s) => s.value === scope)?.hint ?? '', [scope]);

  function onScopeChange(next: RuleScope) {
    setScope(next);
    // Clear keys that no longer apply so we never post a stale insurer/group/shop.
    if (next === 'DEFAULT') { setInsurerId(''); setGroupId(''); setShopId(''); }
    if (next === 'INSURER') { setGroupId(''); setShopId(''); }
    if (next === 'SHOP_GROUP') { setShopId(''); }
    if (next === 'SHOP_LOCATION') { setGroupId(''); }
  }

  async function onSave() {
    setError(null);

    let config: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(configText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('not an object');
      }
      config = parsed as Record<string, unknown>;
    } catch {
      setError('Config is not valid JSON — fix it before saving.');
      return;
    }

    if (!name.trim()) {
      setError('Give the rule a name.');
      return;
    }

    setSaving(true);
    try {
      if (isEdit && id) {
        const patch: UpdatePricingRuleInput = {
          name: name.trim(),
          active,
          country: country.trim() || undefined,
          config,
        };
        await pricingRulesApi.updateRule(id, patch);
      } else {
        const body: CreatePricingRuleInput = {
          scope,
          insurerId: showInsurer && insurerId ? insurerId : undefined,
          groupId: showGroup && groupId ? groupId : undefined,
          shopId: showShop && shopId ? shopId : undefined,
          country: country.trim() || undefined,
          name: name.trim(),
          config,
        };
        await pricingRulesApi.createRule(body);
      }
      navigate('/call-center/admin/pricing-rules');
    } catch (err) {
      setError((err as ApiErrorResponse)?.message ?? 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      await pricingRulesApi.deleteRule(id);
      navigate('/call-center/admin/pricing-rules');
    } catch (err) {
      setError((err as ApiErrorResponse)?.message ?? 'Delete failed.');
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <button
          onClick={() => navigate('/call-center/admin/pricing-rules')}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to price rules
        </button>
        <h1 className="mt-2 text-xl font-semibold text-foreground">
          {isEdit ? 'Edit price rule' : 'New price rule'}
        </h1>
      </header>

      {error && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      )}

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          What this rule applies to
        </h2>

        <div>
          <Select
            label="Scope"
            value={scope}
            disabled={isEdit}
            onChange={(e) => onScopeChange(e.target.value as RuleScope)}
            helperText={isEdit ? 'Scope + keys are fixed once created.' : scopeHint}
          >
            {SCOPES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {showInsurer && (
            <Select
              label={`Insurer${insurerRequired ? '' : ' (optional)'}`}
              value={insurerId}
              disabled={isEdit}
              required={insurerRequired}
              onChange={(e) => setInsurerId(e.target.value)}
            >
              <option value="">{insurerRequired ? 'Select an insurer…' : 'Any insurer'}</option>
              {meta?.insurers.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.code})
                </option>
              ))}
            </Select>
          )}

          {showGroup && (
            <Select
              label="Shop group"
              value={groupId}
              disabled={isEdit}
              required
              onChange={(e) => setGroupId(e.target.value)}
            >
              <option value="">Select a group…</option>
              {meta?.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.kind})
                </option>
              ))}
            </Select>
          )}

          {showShop && (
            <Select
              label="Shop"
              value={shopId}
              disabled={isEdit}
              required
              onChange={(e) => setShopId(e.target.value)}
            >
              <option value="">Select a shop…</option>
              {meta?.shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          )}
        </div>
      </section>

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Rule details
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. BCAA — Belron" />
          <Input
            label="Country (optional)"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder="CA"
            maxLength={3}
          />
        </div>
        <Checkbox label="Active" checked={active} onChange={(e) => setActive(e.target.checked)} />
      </section>

      <section className="space-y-3 rounded-lg border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Config
          </h2>
          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
            Field-by-field editor coming
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Glass discounts, labour, adhesive kits, calibration, chip/crack, moulding, hardware and
          admin fees. A form matching the GlassBooking price-rule screen replaces this JSON next; for
          now, edit the config directly. A <span className="font-medium">Default</span> rule holds a
          complete config; the other scopes hold only the fields they override.
        </p>
        <textarea
          value={configText}
          onChange={(e) => setConfigText(e.target.value)}
          spellCheck={false}
          rows={14}
          className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </section>

      <div className="flex items-center justify-between">
        <div>
          {isEdit &&
            (confirmingDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Delete this rule?</span>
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
          <Button variant="outline" onClick={() => navigate('/call-center/admin/pricing-rules')}>
            Cancel
          </Button>
          <Button onClick={onSave} isLoading={saving}>
            {isEdit ? 'Save changes' : 'Create rule'}
          </Button>
        </div>
      </div>
    </div>
  );
}
