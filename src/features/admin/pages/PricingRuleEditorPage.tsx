import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { COUNTRIES } from '../../../lib/locations';
import { Checkbox } from '../../../components/ui/Checkbox';
import { RuleConfigForm } from '../components/RuleConfigForm';
import {
  pricingRulesApi,
  type CreatePricingRuleInput,
  type RuleMeta,
  type RuleScope,
  type UpdatePricingRuleInput,
} from '../api/pricingRules.api';
import type { ApiErrorResponse } from '../../../types/api.types';

// DEFAULT is intentionally NOT offered: the system-default scope was removed
// (2026-07-20) — an INSURER base rule is the top of the hierarchy now, so we
// don't let the UI recreate a DEFAULT rule.
// Labels name the SHOP BREADTH the rule covers (every scope also picks a carrier
// below, so "Insurer" was a confusing name for the all-shops case).
const SCOPES: Array<{ value: RuleScope; label: string; hint: string }> = [
  { value: 'INSURER', label: 'All shops (carrier-wide)', hint: "A carrier's prices used at every shop — a complete base rule, or a child of another rule." },
  { value: 'SHOP_GROUP', label: 'A group of shops', hint: 'Overrides for a group of shops (optionally for one carrier).' },
  { value: 'SHOP_LOCATION', label: 'One shop', hint: 'Overrides for one shop (optionally for one carrier).' },
];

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
  const [searchParams] = useSearchParams();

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
  const [parentId, setParentId] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [active, setActive] = useState(true);
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [inheritedConfig, setInheritedConfig] = useState<Record<string, unknown> | null>(null);
  const [showRaw, setShowRaw] = useState(false);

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
        setParentId(rule.parentId ?? '');
        setName(rule.name);
        setCountry(rule.country ?? '');
        setActive(rule.active);
        setConfig(rule.config);
      } else {
        // Prefill from the query string when arriving via a "Create default rule"
        // link (Insurers editor → ?scope=INSURER&insurerId=…). Only trust an id
        // that exists in meta so a stale link can't set a dangling key.
        const qsScope = searchParams.get('scope');
        if (qsScope === 'INSURER' || qsScope === 'SHOP_GROUP' || qsScope === 'SHOP_LOCATION') {
          setScope(qsScope);
        }
        const qsInsurer = searchParams.get('insurerId');
        if (qsInsurer && m.insurers.some((ins) => ins.id === qsInsurer)) {
          setInsurerId(qsInsurer);
          const ins = m.insurers.find((x) => x.id === qsInsurer);
          if (ins) setName(`${ins.name} — base`);
        }
        // "Copy pricing from" (Insurers editor): start from an existing rule's
        // values instead of a blank config. A stale/bad id just starts blank.
        const copyFrom = searchParams.get('copyFrom');
        if (copyFrom) {
          try {
            const src = await pricingRulesApi.getRule(copyFrom);
            if (!cancelled) setConfig(src.config);
          } catch {
            /* start blank */
          }
        }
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
  }, [id, isEdit, searchParams]);

  // When a parent (base) rule is attached, load its values so the editor shows
  // them as the inherited baseline (Akash 2026-07-20).
  useEffect(() => {
    let cancelled = false;
    if (!parentId) {
      setInheritedConfig(null);
      return;
    }
    pricingRulesApi
      .getRule(parentId)
      .then((r) => !cancelled && setInheritedConfig(r.config))
      .catch(() => !cancelled && setInheritedConfig(null));
    return () => {
      cancelled = true;
    };
  }, [parentId]);

  const showInsurer = scope === 'INSURER' || scope === 'SHOP_GROUP' || scope === 'SHOP_LOCATION';
  const showGroup = scope === 'SHOP_GROUP';
  const showShop = scope === 'SHOP_LOCATION';
  const insurerRequired = scope === 'INSURER';

  const scopeHint = useMemo(() => SCOPES.find((s) => s.value === scope)?.hint ?? '', [scope]);

  function onScopeChange(next: RuleScope) {
    setScope(next);
    // Clear keys that no longer apply so we never post a stale insurer/group/shop.
    if (next === 'INSURER') { setGroupId(''); setShopId(''); }
    if (next === 'SHOP_GROUP') { setShopId(''); }
    if (next === 'SHOP_LOCATION') { setGroupId(''); }
  }

  async function onSave() {
    setError(null);

    if (!name.trim()) {
      setError('Give the rule a name.');
      return;
    }
    if (Object.keys(config).length === 0) {
      setError('Set at least one field — an empty rule overrides nothing.');
      return;
    }
    // Scope-key requirements (mirrors the backend) — the native `required` on the
    // selects isn't enforced without a form submit, so check here and fail with an
    // inline message instead of a server round-trip. Scope/keys are locked on edit.
    if (!isEdit) {
      if (scope === 'INSURER' && !insurerId) { setError('Select an insurer for an insurer-scoped rule.'); return; }
      if (scope === 'SHOP_GROUP' && !groupId) { setError('Select a shop group.'); return; }
      if (scope === 'SHOP_LOCATION' && !shopId) { setError('Select a shop.'); return; }
    }

    setSaving(true);
    try {
      if (isEdit && id) {
        const patch: UpdatePricingRuleInput = {
          name: name.trim(),
          active,
          country: country.trim() || null, // '' → null clears the country
          parentId: parentId || null, // '' → null detaches (root rule)
          config,
        };
        await pricingRulesApi.updateRule(id, patch);
      } else {
        const body: CreatePricingRuleInput = {
          scope,
          insurerId: showInsurer && insurerId ? insurerId : undefined,
          groupId: showGroup && groupId ? groupId : undefined,
          shopId: showShop && shopId ? shopId : undefined,
          parentId: parentId || undefined,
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

        <div>
          <Select
            label="Parent rule (inherits from)"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            helperText="Optional — a child rule inherits the parent's values and overrides only the fields you set below."
          >
            <option value="">None — this is a base rule</option>
            {meta?.rules
              .filter((r) => r.id !== id)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.scope})
                </option>
              ))}
          </Select>
        </div>
      </section>

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Rule details
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. BCAA — Belron" />
          <Select label="Country (optional)" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">—</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </Select>
        </div>
        <Checkbox label="Active" checked={active} onChange={(e) => setActive(e.target.checked)} />
      </section>

      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Set the price fields below (mirrors the GlassBooking price-rule screen). A{' '}
          <span className="font-medium">base rule</span> (no parent) holds a complete config; a{' '}
          <span className="font-medium">child rule</span> (with a parent) holds only the fields it
          overrides — leave a field blank to inherit it from the parent.
        </p>

        <RuleConfigForm value={config} onChange={setConfig} inherited={inheritedConfig ?? undefined} />

        <div>
          <button
            type="button"
            onClick={() => setShowRaw((v) => !v)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {showRaw ? '▾ Hide raw JSON' : '▸ Show raw JSON'}
          </button>
          {showRaw && (
            <pre className="mt-2 max-h-64 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-[11px] text-foreground">
              {JSON.stringify(config, null, 2)}
            </pre>
          )}
        </div>
      </div>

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
