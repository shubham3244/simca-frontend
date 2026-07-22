import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Checkbox } from '../../../components/ui/Checkbox';
import { COUNTRIES } from '../../../lib/locations';
import {
  insurersApi,
  pricingRulesApi,
  type CreateInsurerInput,
  type InsurerDetail,
  type PricingRuleSummary,
} from '../api/pricingRules.api';
import type { ApiErrorResponse } from '../../../types/api.types';

const SCOPE_LABEL: Record<string, string> = {
  INSURER: 'All shops',
  SHOP_GROUP: 'Shop group',
  SHOP_LOCATION: 'One shop',
};

/** Suggest a code from the name: UPPER, non-alphanumerics → dashes, trimmed.
 *  The backend re-normalizes (trim+UPPER) so this is only a friendly default. */
function deriveCode(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/**
 * Create / edit an insurer (carrier). The `code` must match the carrier label used
 * on claims — that's the bridge the pricing resolver uses to find this insurer's
 * rules. The default-rule section links OUT to the price-rule editor (we don't
 * rebuild the config editor here) so an admin can create/inspect the carrier base.
 */
export function InsurerEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [active, setActive] = useState(true);
  const [detail, setDetail] = useState<InsurerDetail | null>(null);
  const [insurerRules, setInsurerRules] = useState<PricingRuleSummary[]>([]);
  const [templates, setTemplates] = useState<PricingRuleSummary[]>([]);
  const [copyFromId, setCopyFromId] = useState('');

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      insurersApi.get(id),
      pricingRulesApi.listRules({ insurerId: id }),
      pricingRulesApi.listRules({ scope: 'INSURER' }),
    ])
      .then(([i, own, bases]) => {
        if (cancelled) return;
        setDetail(i);
        setCode(i.code);
        setName(i.name);
        setCountry(i.country ?? '');
        setActive(i.active);
        setInsurerRules(own);
        // "Copy pricing from" templates: OTHER carriers' active base rules.
        setTemplates(bases.filter((r) => r.active && !r.parentId && r.insurer?.id !== id));
      })
      .catch((err: ApiErrorResponse | undefined) => !cancelled && setError(err?.message ?? 'Failed to load.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  async function onSave() {
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Code and name are required.');
      return;
    }
    setSaving(true);
    try {
      if (isEdit && id) {
        // '' → null clears the country on update ('' would be dropped as undefined)
        await insurersApi.update(id, { code: code.trim(), name: name.trim(), country: country.trim() || null, active });
        navigate('/call-center/admin/insurers');
      } else {
        const body: CreateInsurerInput = {
          code: code.trim(),
          name: name.trim(),
          country: country.trim() || undefined,
        };
        const created = await insurersApi.create(body);
        // Land on the editor: setting the default price rule is the natural next
        // step for a new carrier, so put it right in front of the admin.
        navigate(`/call-center/admin/insurers/${created.id}`);
      }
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
      await insurersApi.remove(id);
      navigate('/call-center/admin/insurers');
    } catch (err) {
      setError((err as ApiErrorResponse)?.message ?? 'Delete failed.');
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const dr = detail?.defaultRule ?? null;

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <button
          onClick={() => navigate('/call-center/admin/insurers')}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to insurers
        </button>
        <h1 className="mt-2 text-xl font-semibold text-foreground">
          {isEdit ? 'Edit insurer' : 'New insurer'}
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
              if (!isEdit && !codeTouched) setCode(deriveCode(v));
            }}
            placeholder="e.g. Peel Mutual Insurance"
          />
          <Input
            label="Code"
            value={code}
            onChange={(e) => { setCode(e.target.value); setCodeTouched(true); }}
            placeholder="e.g. PEEL MUTUAL"
            helperText={
              isEdit
                ? 'Must match the carrier name used on claims. Changing it re-points which claims price with this insurer.'
                : 'Auto-filled from the name. Must match the carrier name used on claims.'
            }
          />
          <Select label="Country (optional)" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">—</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </Select>
        </div>
        {isEdit && <Checkbox label="Active" checked={active} onChange={(e) => setActive(e.target.checked)} />}
      </section>

      {isEdit && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Default price rule
            </h2>
            {dr && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/call-center/admin/pricing-rules/${dr.id}`)}
              >
                Edit rule
              </Button>
            )}
          </div>

          {dr ? (
            <>
              <p className="text-sm text-foreground">
                {dr.name} <span className="text-xs text-muted-foreground">v{dr.version}</span>
              </p>
              {!dr.complete && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  This base rule is incomplete — some fields required to price a claim on its own are
                  missing. Open the rule to fill them in, or claims for this carrier may fail to price.
                </p>
              )}
              {detail && detail.activeRuleCount > 1 && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  {detail.activeRuleCount} active carrier-wide rules exist for this insurer — the highest
                  version wins. Deactivate the older ones to avoid confusion.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                No default rule yet. Claims for this carrier can't price until one exists.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  navigate(`/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=${id}`)
                }
              >
                Create default rule
              </Button>
              {templates.length > 0 && (
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Select
                      label="Or copy pricing from an existing carrier"
                      value={copyFromId}
                      onChange={(e) => setCopyFromId(e.target.value)}
                      helperText="Starts the new rule pre-filled with that carrier's values — adjust and save."
                    >
                      <option value="">— choose a rule to copy —</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.insurer ? `${t.insurer.name} — ` : ''}{t.name} (v{t.version})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    variant="outline"
                    disabled={!copyFromId}
                    onClick={() =>
                      navigate(
                        `/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=${id}&copyFrom=${copyFromId}`,
                      )
                    }
                  >
                    Copy
                  </Button>
                </div>
              )}
            </>
          )}

          {insurerRules.length > 0 && (
            <div className="border-t border-border pt-3">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                All rules for this carrier
              </p>
              <ul className="space-y-1">
                {insurerRules.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-2">
                    <button
                      onClick={() => navigate(`/call-center/admin/pricing-rules/${r.id}`)}
                      className="text-sm text-primary hover:underline"
                    >
                      {r.name}
                    </button>
                    <span className="text-xs text-muted-foreground">
                      {SCOPE_LABEL[r.scope] ?? r.scope} · v{r.version}
                      {r.active ? '' : ' · inactive'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <div className="flex items-center justify-between">
        <div>
          {isEdit &&
            (confirmingDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Delete this insurer?</span>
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
          <Button variant="outline" onClick={() => navigate('/call-center/admin/insurers')}>
            Cancel
          </Button>
          <Button onClick={onSave} isLoading={saving}>
            {isEdit ? 'Save changes' : 'Create insurer'}
          </Button>
        </div>
      </div>
    </div>
  );
}
