import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Textarea } from '../../../components/ui/Textarea';
import { COUNTRIES } from '../../../lib/locations';
import { formatDate } from '../../../utils/format';
import {
  insurersApi,
  pricingRulesApi,
  type CreateInsurerInput,
  type InsurerContact,
  type InsurerDetail,
  type PricingRuleSummary,
  type UpdateInsurerInput,
} from '../api/pricingRules.api';
import type { ApiErrorResponse } from '../../../types/api.types';

// Akash's vocabulary (2026-07-21): the carrier-wide rule is its BASE; group/shop
// rules are EXCEPTIONS ("a shop that doesn't have any other exception price
// rules will use that default price rule").
const SCOPE_LABEL: Record<string, string> = {
  INSURER: 'Base — all shops',
  SHOP_GROUP: 'Exception — shop group',
  SHOP_LOCATION: 'Exception — one shop',
};

/** Sentinel option in the create-form rule picker: author a brand-new rule
 *  right after the insurer is created (opens the rule editor pre-scoped). */
const NEW_RULE = '__NEW__';

type ContactState = Record<keyof InsurerContact, string>;
const EMPTY_CONTACT: ContactState = {
  carrierNumber: '', phone: '', billingEmail: '', contactName: '', contactPhone: '',
  address1: '', address2: '', city: '', province: '', postalCode: '', note: '',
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
 * on claims — that's the bridge the pricing resolver uses to find this carrier's
 * rules. The default-rule section implements Akash's flow (2026-07-21): open an
 * insurer → ASSIGN a price rule → that becomes its default (another carrier's
 * base is cloned in, since rules are per-carrier). Contact/billing fields mirror
 * GlassBooking's "Insurer infos".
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
  const [contact, setContact] = useState<ContactState>(EMPTY_CONTACT);
  const [detail, setDetail] = useState<InsurerDetail | null>(null);
  const [insurerRules, setInsurerRules] = useState<PricingRuleSummary[]>([]);
  const [baseRules, setBaseRules] = useState<PricingRuleSummary[]>([]);
  const [assignId, setAssignId] = useState('');

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const setC = (k: keyof InsurerContact) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setContact((c) => ({ ...c, [k]: e.target.value }));

  useEffect(() => {
    if (!isEdit || !id) {
      // Create mode still needs the base rules — the optional "default price
      // rule" picker lets the admin assign one in the same step as creating.
      let cancelledNew = false;
      pricingRulesApi
        .listRules({ scope: 'INSURER' })
        .then((bases) => !cancelledNew && setBaseRules(bases))
        .catch(() => undefined); // picker just stays empty
      return () => {
        cancelledNew = true;
      };
    }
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
        setContact(Object.fromEntries(
          (Object.keys(EMPTY_CONTACT) as Array<keyof InsurerContact>).map((k) => [k, i[k] ?? '']),
        ) as ContactState);
        setInsurerRules(own);
        setBaseRules(bases);
        // Akash: the dropdown should show the ASSIGNED default by default.
        setAssignId(i.defaultRule?.id ?? '');
      })
      .catch((err: ApiErrorResponse | undefined) => !cancelled && setError(err?.message ?? 'Failed to load.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  // Assignable rules: this carrier's own carrier-wide rules, then other
  // carriers' active BASE rules (child rules excluded — a child's config alone
  // is partial, the backend rejects them for cross-carrier assign).
  const ownBases = useMemo(
    // Only true BASE rules (no parent) are assignable as the default — a child
    // rule alone is a hollow base (backend rejects it too).
    () => baseRules.filter((r) => r.insurer?.id === id && !r.parentId),
    [baseRules, id],
  );
  const otherBases = useMemo(
    () => baseRules.filter((r) => r.insurer?.id !== id && r.active && !r.parentId),
    [baseRules, id],
  );

  async function onAssign() {
    if (!id || !assignId) return;
    setAssigning(true);
    setError(null);
    try {
      const fresh = await insurersApi.setDefaultRule(id, assignId);
      setDetail(fresh);
      setAssignId(fresh.defaultRule?.id ?? '');
      toast.success(`Default rule assigned${fresh.defaultRule ? `: ${fresh.defaultRule.name}` : ''}`);
      // the assign may have created/re-activated rules — refresh both lists
      const [own, bases] = await Promise.all([
        pricingRulesApi.listRules({ insurerId: id }),
        pricingRulesApi.listRules({ scope: 'INSURER' }),
      ]);
      setInsurerRules(own);
      setBaseRules(bases);
    } catch (err) {
      setError((err as ApiErrorResponse)?.message ?? 'Assign failed.');
    } finally {
      setAssigning(false);
    }
  }

  function contactPayload(clearWithNull: boolean): Partial<Record<keyof InsurerContact, string | null>> {
    return Object.fromEntries(
      (Object.keys(EMPTY_CONTACT) as Array<keyof InsurerContact>).map((k) => [
        k,
        contact[k].trim() || (clearWithNull ? null : undefined),
      ]),
    );
  }

  async function onSave() {
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Code and name are required.');
      return;
    }
    setSaving(true);
    try {
      if (isEdit && id) {
        // '' → null clears a field on update ('' would be dropped as undefined)
        const body: UpdateInsurerInput = {
          code: code.trim(),
          name: name.trim(),
          country: country.trim() || null,
          active,
          ...contactPayload(true),
        };
        await insurersApi.update(id, body);
        navigate('/call-center/admin/insurers');
      } else {
        const body: CreateInsurerInput = {
          code: code.trim(),
          name: name.trim(),
          country: country.trim() || undefined,
          ...(contactPayload(false) as Partial<Record<keyof InsurerContact, string>>),
        };
        const created = await insurersApi.create(body);
        if (assignId === NEW_RULE) {
          // "Create a new rule from scratch" — go straight to the rule editor,
          // pre-scoped to the freshly created carrier.
          toast.success('Insurer created — now set up its price rule');
          navigate(`/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=${created.id}`);
          setAssignId('');
          setSaving(false);
          return;
        }
        if (assignId) {
          // The admin picked a default rule on the create form — assign it in
          // the same step (failure degrades to the editor's "None yet" state).
          try {
            await insurersApi.setDefaultRule(created.id, assignId);
          } catch {
            /* editor will show the missing-rule state; assign can be retried there */
          }
          setAssignId('');
        }
        toast.success('Insurer created');
        // Land on the editor. NOTE: /new and /:id render this same component, so
        // React KEEPS the instance across this navigate — reset saving or the
        // edit page's Save button spins forever (bug seen in manual testing).
        navigate(`/call-center/admin/insurers/${created.id}`);
        setSaving(false);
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

  // /new and /:id are the SAME persisted component, so after create→navigate(/:id)
  // `loading` (init-once = false in create mode) stays false until the edit effect
  // runs post-paint — which would flash the edit form with stale/empty data. Also
  // hold the first paint until this id's detail has actually loaded.
  if (loading || (isEdit && detail?.id !== id && !error)) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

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
          {isEdit ? name || 'Edit insurer' : 'New insurer'}
        </h1>
      </header>

      {error && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      )}

      {/* FIRST section in edit mode — assigning/checking the default rule is the
          most common task on an insurer (Akash), and after "Create insurer"
          lands here it must be visible without scrolling. */}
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
            <p className="text-sm text-foreground">
              {dr.name} <span className="text-xs text-muted-foreground">v{dr.version}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              No default rule yet. Claims for this carrier can't price until one is assigned.
            </p>
          )}
          {dr && !dr.complete && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
              This base rule is incomplete — some fields required to price a claim on its own are
              missing. Open the rule to fill them in, or claims for this carrier may fail to price.
            </p>
          )}
          {detail && detail.activeRuleCount > 1 && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
              {detail.activeRuleCount} active carrier-wide rules exist for this insurer — the highest
              version wins. Assigning below deactivates the others.
            </p>
          )}

          {(ownBases.length > 0 || otherBases.length > 0) && (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Select
                  label={dr ? 'Assign a different rule' : 'Assign a price rule'}
                  value={assignId}
                  onChange={(e) => setAssignId(e.target.value)}
                  helperText="Picking another carrier's rule copies its pricing in as this carrier's own default."
                >
                  <option value="">— choose a rule —</option>
                  {ownBases.length > 0 && (
                    <optgroup label="This carrier's rules">
                      {ownBases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {/* date keeps same-named versions tellable apart */}
                          {r.name} (v{r.version}{r.active ? '' : ', inactive'} · {formatDate(r.updatedAt)})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherBases.length > 0 && (
                    <optgroup label="Copy from another carrier">
                      {otherBases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {/* skip the carrier prefix when the rule name already starts with it */}
                          {r.insurer && !r.name.startsWith(r.insurer.name) ? `${r.insurer.name} — ` : ''}
                          {r.name} (v{r.version} · {formatDate(r.updatedAt)})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              </div>
              <Button
                variant="outline"
                disabled={!assignId || assignId === dr?.id}
                isLoading={assigning}
                onClick={onAssign}
                title={assignId && assignId === dr?.id ? 'Already the default' : undefined}
              >
                Assign
              </Button>
            </div>
          )}

          {/* Always offered — Akash's quarterly flow: the carrier sends new
              pricing → create a new rule (e.g. "BCAA 1st August") → the newest
              active rule becomes the default the resolver picks. */}
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                navigate(`/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=${id}`)
              }
            >
              Create a new rule for this carrier
            </Button>
            <span className="text-xs text-muted-foreground">
              e.g. when the carrier sends updated pricing — the new rule becomes the default.
            </span>
          </div>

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
                      {r.active ? '' : ' · inactive'} · updated {formatDate(r.updatedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Insurer info
        </h2>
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
          <Input
            label="Carrier number (optional)"
            value={contact.carrierNumber}
            onChange={setC('carrierNumber')}
            placeholder="e.g. 8095991"
            helperText="Industry carrier ID — used on invoices/exports."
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

      {/* Create mode: pick the default rule up front — it's assigned right after
          the insurer is created (one step, no hunting for the section later). */}
      {!isEdit && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Default price rule (optional)
          </h2>
          <Select
            label="How should this carrier get its pricing?"
            value={assignId}
            onChange={(e) => setAssignId(e.target.value)}
            helperText="Applied right after you create the insurer — adjust anytime."
          >
            <option value="">— none yet (assign later) —</option>
            <option value={NEW_RULE}>Create a new rule from scratch (opens the rule editor next)</option>
            {otherBases.length > 0 && (
              <optgroup label="Copy from an existing carrier">
                {otherBases.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.insurer && !r.name.startsWith(r.insurer.name) ? `${r.insurer.name} — ` : ''}
                    {r.name} (v{r.version} · {formatDate(r.updatedAt)})
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </section>
      )}

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Contact & billing (optional)
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Billing email" type="email" value={contact.billingEmail} onChange={setC('billingEmail')}
            placeholder="billing@carrier.com" helperText="Where this carrier receives invoices." />
          <Input label="Main telephone" value={contact.phone} onChange={setC('phone')} placeholder="e.g. 555-555-5555" />
          <Input label="Contact person" value={contact.contactName} onChange={setC('contactName')} />
          <Input label="Contact phone" value={contact.contactPhone} onChange={setC('contactPhone')} />
          <Input label="Address 1" value={contact.address1} onChange={setC('address1')} />
          <Input label="Address 2" value={contact.address2} onChange={setC('address2')} />
          <Input label="City" value={contact.city} onChange={setC('city')} />
          <Input label="Province / State" value={contact.province} onChange={setC('province')} />
          <Input label="Postal code" value={contact.postalCode} onChange={setC('postalCode')} />
        </div>
        <Textarea label="Carrier note" value={contact.note} onChange={setC('note')} rows={3}
          placeholder="Internal notes about this carrier…" />
      </section>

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
