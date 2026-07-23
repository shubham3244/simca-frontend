import type { ReactNode } from 'react';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';

/**
 * Field-by-field editor for a rule's RuleConfigJson body, laid out to mirror the
 * legacy GlassBooking "Price Rule" screen (Glass & Labour → Kits → Moulding →
 * Hardware → Chip & Crack → Calibration → Admin Fees).
 *
 * INHERITANCE: unlike GlassBooking (one full rule per shop), our non-DEFAULT
 * rules are PARTIAL overrides — an empty field means "inherit from the parent",
 * so a blank input DELETES the key rather than writing 0. Enums/booleans carry
 * an explicit "Inherited" option for the same reason. Unmapped keys already on
 * the config (taxBreakdown, etc.) are preserved untouched.
 *
 * Paths use "/" as the separator (not ".") so dotted object keys like the
 * adhesive kit sizes "1.5" / "2.5" address correctly.
 *
 * The field components (NumField/MoneyField) live at MODULE scope, not inside
 * RuleConfigForm — defining them inline would give them a new identity every
 * render, so React would remount each <input> on every keystroke and the field
 * would lose focus after one character.
 */

type Cfg = Record<string, unknown>;

interface Props {
  value: Cfg;
  onChange: (next: Cfg) => void;
  /** The parent/base rule's resolved values. When set, an unset field shows the
   *  inherited value (not the word "inherited") and a field this rule overrides
   *  is highlighted — so "coloured = changed here, grey = inherited". */
  inherited?: Cfg;
}

/** Format a MoneySpec for display, e.g. "$50" / "10% off" / "10% of". */
function moneyStr(m: unknown): string | null {
  const o = m && typeof m === 'object' ? (m as Record<string, unknown>) : undefined;
  if (!o) return null;
  if (o.mode === 'FLAT') return `$${o.amount}`;
  if (o.mode === 'PERCENT_OFF_LIST') return `${o.percentOff}% off`;
  if (o.mode === 'PERCENT_OF_LIST') return `${o.percentOf}% of`;
  return null;
}

// Highlight applied to a field this rule overrides (vs inherits).
const OVERRIDE_CLS = 'border-primary text-primary font-semibold';

// The inherited value sits IN the box, greyed + italic, so it reads as an applied
// inherited value (not a placeholder) — clearly distinct from an override.
const INHERIT_CLS = 'italic text-muted-foreground';

// Shown (instead of the parent's value) when a parent rule IS attached but it
// doesn't set this field either — so "inherits 137" and "parent has nothing
// here" read differently to the CSR/admin/manager.
const NOT_IN_PARENT = 'not set in parent';

// ── immutable slash-path get/set ──────────────────────────────────────────────
function getPath(cfg: Cfg, path: string): unknown {
  return path.split('/').reduce<unknown>((o, k) => {
    if (o && typeof o === 'object') return (o as Record<string, unknown>)[k];
    return undefined;
  }, cfg);
}

function setPath(cfg: Cfg, path: string, value: unknown): Cfg {
  const keys = path.split('/');
  const root: Cfg = { ...cfg };
  let cur: Record<string, unknown> = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const existing = cur[k];
    cur[k] = existing && typeof existing === 'object' ? { ...(existing as Cfg) } : {};
    cur = cur[k] as Record<string, unknown>;
  }
  const last = keys[keys.length - 1];
  if (value === undefined) {
    delete cur[last];
    // drop the parent object if it's now empty, so a fully-cleared section
    // doesn't leave an empty {} override behind.
    if (keys.length > 1 && Object.keys(cur).length === 0) {
      return setPath(cfg, keys.slice(0, -1).join('/'), undefined);
    }
  } else {
    cur[last] = value;
  }
  return root;
}

function numOrUndef(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

// ── module-scope field components (stable identity → keep input focus) ─────────

interface FieldProps {
  label: string;
  path: string;
  hint?: string;
  value: Cfg;
  inherited?: Cfg;
  onChange: (c: Cfg) => void;
}

function NumField({ label, path, hint, value, inherited, onChange }: FieldProps) {
  const v = getPath(value, path);
  const overridden = typeof v === 'number';
  const parentAttached = inherited !== undefined;
  const inh = parentAttached ? getPath(inherited, path) : undefined;
  const hasInh = typeof inh === 'number';
  // Option A: the inherited value sits IN the box (greyed italic) so it reads as
  // applied. Focusing selects it → typing REPLACES it (no append); overriding
  // turns it coloured and shows a "reset" link; reset (or clearing) returns to
  // the inherited value. "not set in parent" is a caption (nothing to show in-box).
  const inheriting = !overridden && hasInh;
  const stateNote = !overridden && !hasInh && parentAttached ? NOT_IN_PARENT : undefined;
  const helper = [hint, stateNote].filter(Boolean).join(' · ') || undefined;
  return (
    <Input
      label={label}
      type="number"
      step="any"
      value={overridden ? String(v) : inheriting ? String(inh) : ''}
      helperText={helper}
      placeholder={!overridden && !parentAttached ? '—' : undefined}
      className={overridden ? (parentAttached ? OVERRIDE_CLS : undefined) : inheriting ? INHERIT_CLS : undefined}
      onFocus={(e) => e.currentTarget.select()}
      // Reset lives as a compact icon INSIDE the field (only when overridden) so
      // overriding many fields doesn't stack a "reset" line under each one.
      rightIcon={
        overridden && hasInh ? (
          <button
            type="button"
            onClick={() => onChange(setPath(value, path, undefined))}
            aria-label={`Reset to ${inh}`}
            title={`Reset to ${inh} (parent's value)`}
            className="pointer-events-auto text-muted-foreground hover:text-foreground"
          >
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
        ) : undefined
      }
      onChange={(e) => onChange(setPath(value, path, numOrUndef(e.target.value)))}
    />
  );
}

// MoneySpec — { mode:'FLAT'|'PERCENT_OFF_LIST'|'PERCENT_OF_LIST', amount|percentOff|percentOf }
function MoneyField({ label, path, value, inherited, onChange }: Omit<FieldProps, 'hint'>) {
  const spec = getPath(value, path) as Record<string, unknown> | undefined;
  const overridden = !!spec;
  const mode = (spec?.mode as string) ?? '';
  const amount =
    mode === 'FLAT'
      ? spec?.amount
      : mode === 'PERCENT_OFF_LIST'
        ? spec?.percentOff
        : mode === 'PERCENT_OF_LIST'
          ? spec?.percentOf
          : undefined;
  const parentAttached = inherited !== undefined;
  const inhLabel = parentAttached ? moneyStr(getPath(inherited, path)) : null;

  const write = (nextMode: string, nextAmount: string) => {
    if (nextMode === '') return onChange(setPath(value, path, undefined));
    const n = numOrUndef(nextAmount) ?? 0;
    const key =
      nextMode === 'FLAT' ? 'amount' : nextMode === 'PERCENT_OFF_LIST' ? 'percentOff' : 'percentOf';
    onChange(setPath(value, path, { mode: nextMode, [key]: n }));
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      <Select
        label={label}
        value={mode}
        className={overridden ? OVERRIDE_CLS : undefined}
        onChange={(e) => write(e.target.value, amount != null ? String(amount) : '')}
      >
        <option value="">
          {inhLabel ? `Inherited (${inhLabel})` : parentAttached ? `Inherited — ${NOT_IN_PARENT}` : 'Not set'}
        </option>
        <option value="FLAT">$ flat</option>
        <option value="PERCENT_OFF_LIST">% off list</option>
        <option value="PERCENT_OF_LIST">% of list</option>
      </Select>
      <Input
        label="Amount"
        type="number"
        step="any"
        disabled={mode === ''}
        value={amount != null ? String(amount) : ''}
        className={overridden ? OVERRIDE_CLS : undefined}
        onChange={(e) => write(mode || 'FLAT', e.target.value)}
      />
    </div>
  );
}

export function RuleConfigForm({ value, onChange, inherited }: Props) {
  const parentAttached = inherited !== undefined;
  const labourType = (getPath(value, 'labourType') as string) ?? '';
  const labourTypeOverridden = typeof getPath(value, 'labourType') === 'string';
  const inhLabourType = parentAttached ? getPath(inherited, 'labourType') : undefined;
  const inhMmg = parentAttached
    ? (getPath(inherited, 'minMarginGlass') as Record<string, unknown> | undefined)
    : undefined;
  const inhMmgLabel =
    inhMmg?.mode === 'FLOOR_DOLLARS'
      ? `$${inhMmg.amount} floor`
      : inhMmg?.mode === 'FLOOR_PCT_OF_LIST'
        ? `${inhMmg.pct}% floor`
        : null;
  const mmgOverridden = !!getPath(value, 'minMarginGlass');
  const taxableRaw = getPath(value, 'adminFees/taxable');
  const taxable = taxableRaw === true ? 'yes' : taxableRaw === false ? 'no' : '';
  const mmg = getPath(value, 'minMarginGlass') as Record<string, unknown> | undefined;
  const mmgMode = (mmg?.mode as string) ?? '';
  const mmgAmount =
    mmgMode === 'FLOOR_DOLLARS' ? mmg?.amount : mmgMode === 'FLOOR_PCT_OF_LIST' ? mmg?.pct : undefined;
  // Adhesive mode (Akash 2026-07-22): FLAT = kit table below; PER_TUBE = $ × tubes.
  const adh = getPath(value, 'adhesive') as Record<string, unknown> | undefined;
  const adhMode = (adh?.mode as string) ?? '';
  const adhPerTube = adh?.perTube;
  const adhOverridden = !!adh;
  const inhAdh = parentAttached
    ? (getPath(inherited, 'adhesive') as Record<string, unknown> | undefined)
    : undefined;
  const inhAdhLabel =
    inhAdh?.mode === 'PER_TUBE'
      ? `Per tube${inhAdh.perTube != null ? ` $${inhAdh.perTube}` : ''}`
      : inhAdh?.mode === 'FLAT'
        ? 'Flat (kit table)'
        : null;

  // shorthand so the JSX below stays readable
  const N = (label: string, path: string, hint?: string) => (
    <NumField label={label} path={path} hint={hint} value={value} inherited={inherited} onChange={onChange} />
  );
  const M = (label: string, path: string) => (
    <MoneyField label={label} path={path} value={value} inherited={inherited} onChange={onChange} />
  );

  return (
    <div className="space-y-6">
      {parentAttached ? (
        <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          The <span className="font-medium">parent rule's</span> values are shown{' '}
          <span className="italic">greyed inside each field</span> and are in effect. Type to override
          one (it turns <span className="font-semibold text-primary">coloured</span>), then click the{' '}
          <span className="font-medium">↺ reset icon</span> in the field to go back. A field the parent
          doesn't set shows{' '}
          <span className="font-medium">"{NOT_IN_PARENT}"</span>.
        </p>
      ) : (
        <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
          <span className="font-medium">Base rule (no parent).</span> There's no default to fall back
          on, so set every field this rule needs — a field left blank is simply empty, not inherited.
          To inherit and override only a few fields instead, pick a{' '}
          <span className="font-medium">parent rule</span> above.
        </p>
      )}
      <Section title="Glass discount (% off NAGS list)">
        <Grid>
          {N('Domestic Windshield', 'glassDiscountPct/domesticWindshield')}
          {N('Domestic Tempered', 'glassDiscountPct/domesticTempered')}
          {N('Foreign Windshield', 'glassDiscountPct/foreignWindshield')}
          {N('Foreign Tempered', 'glassDiscountPct/foreignTempered')}
          {N('OEM', 'glassDiscountPct/oem', '8 = 8% off; -5 = 5% markup')}
        </Grid>
      </Section>

      <Section title="Labour">
        <Grid>
          <Select
            label="Labour type"
            value={labourType}
            className={labourTypeOverridden ? OVERRIDE_CLS : undefined}
            onChange={(e) => onChange(setPath(value, 'labourType', e.target.value || undefined))}
          >
            <option value="">
              {inhLabourType
                ? `Inherited (${inhLabourType})`
                : parentAttached
                  ? `Inherited — ${NOT_IN_PARENT}`
                  : 'Not set'}
            </option>
            <option value="FLAT">Flat</option>
            <option value="MULTIPLIER">Multiplier</option>
          </Select>
          {N('Flat labour charge', 'glassLabourFlat', 'Used when type = Flat')}
          {N('Glass labour rate', 'glassLaborRate', '× hours when Multiplier — not needed for Flat')}
          {N('Default hourly rate', 'defaultHourlyRate', 'Non-glass parts (optional)')}
        </Grid>
        <p className="mt-4 mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Per-category labour rate
        </p>
        <Grid>
          {N('Domestic Windshield', 'perCategoryLabor/DOMESTIC_WINDSHIELD')}
          {N('Domestic Tempered', 'perCategoryLabor/DOMESTIC_TEMPERED')}
          {N('Foreign Windshield', 'perCategoryLabor/FOREIGN_WINDSHIELD')}
          {N('Foreign Tempered', 'perCategoryLabor/FOREIGN_TEMPERED')}
        </Grid>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Select
            label="Minimum margin glass — mode"
            value={mmgMode}
            className={mmgOverridden ? OVERRIDE_CLS : undefined}
            onChange={(e) => {
              const m = e.target.value;
              if (!m) return onChange(setPath(value, 'minMarginGlass', undefined));
              const key = m === 'FLOOR_DOLLARS' ? 'amount' : 'pct';
              onChange(
                setPath(value, 'minMarginGlass', {
                  mode: m,
                  [key]: numOrUndef(String(mmgAmount ?? '')) ?? 0,
                }),
              );
            }}
          >
            <option value="">
              {inhMmgLabel ? `Inherited (${inhMmgLabel})` : parentAttached ? `Inherited — ${NOT_IN_PARENT}` : 'Not set'}
            </option>
            <option value="FLOOR_DOLLARS">$ floor</option>
            <option value="FLOOR_PCT_OF_LIST">% of list floor</option>
          </Select>
          <Input
            label="Minimum margin — amount"
            type="number"
            step="any"
            disabled={mmgMode === ''}
            className={mmgOverridden ? OVERRIDE_CLS : undefined}
            value={mmgAmount != null ? String(mmgAmount) : ''}
            onChange={(e) => {
              const key = mmgMode === 'FLOOR_PCT_OF_LIST' ? 'pct' : 'amount';
              onChange(
                setPath(value, 'minMarginGlass', {
                  mode: mmgMode || 'FLOOR_DOLLARS',
                  [key]: numOrUndef(e.target.value) ?? 0,
                }),
              );
            }}
          />
        </div>
      </Section>

      <Section title="Adhesive pricing (NAGS AH)">
        <div className="mb-3 grid grid-cols-2 gap-3">
          <Select
            label="Adhesive mode"
            value={adhMode}
            className={adhOverridden ? OVERRIDE_CLS : undefined}
            onChange={(e) => {
              const m = e.target.value;
              if (!m) return onChange(setPath(value, 'adhesive', undefined));
              onChange(
                setPath(
                  value,
                  'adhesive',
                  // Leave perTube UNSET when there's no rate yet — the backend
                  // then falls back to the FLAT kit table instead of pricing $0
                  // (perTube:0 would force every adhesive line to $0).
                  m === 'PER_TUBE'
                    ? { mode: 'PER_TUBE', perTube: numOrUndef(String(adhPerTube ?? '')) }
                    : { mode: 'FLAT' },
                ),
              );
            }}
          >
            <option value="">
              {inhAdhLabel
                ? `Inherited (${inhAdhLabel})`
                : parentAttached
                  ? `Inherited — ${NOT_IN_PARENT}`
                  : 'Flat (kit table) — default'}
            </option>
            <option value="FLAT">Flat (kit table below)</option>
            <option value="PER_TUBE">Per tube ($ × tubes)</option>
          </Select>
          <Input
            label="Per-tube $"
            type="number"
            step="any"
            disabled={adhMode !== 'PER_TUBE'}
            className={adhOverridden ? OVERRIDE_CLS : undefined}
            value={adhPerTube != null ? String(adhPerTube) : ''}
            helperText="Amount = tubes × this rate"
            onChange={(e) =>
              // Blank → perTube unset → backend uses the FLAT kit-table fallback
              // (never $0). See the mode select above.
              onChange(setPath(value, 'adhesive', { mode: 'PER_TUBE', perTube: numOrUndef(e.target.value) }))
            }
          />
        </div>
        <p className="mb-2 text-xs text-muted-foreground">
          Flat = one amount for the job from the kit table below (also the fallback when per-tube is unset). Only Kit — 1 is required — sizes without a price charge the Kit — 1 amount.
        </p>
        <Grid>
          {N('Kit — 1', 'kitFlatByHours/1')}
          {N('Kit — 1.5', 'kitFlatByHours/1.5')}
          {N('Kit — 2', 'kitFlatByHours/2')}
          {N('Kit — 2.5', 'kitFlatByHours/2.5')}
          {N('Kit — 3', 'kitFlatByHours/3')}
        </Grid>
      </Section>

      <Section title="Accessories (moulding, hardware, sensors)">
        <p className="mb-3 text-xs text-muted-foreground">
          All optional — a part with no configured price is flagged on the claim and the CSR enters
          the amount there. NAGS codes: moulding = ML, fasteners/misc hardware = FA (part numbers
          HML…/HFA…); rain sensor, gel pad, rain pad and clip are CSR-added custom lines with no
          NAGS code of their own.
        </p>
        <div className="space-y-4">
          {M('Moulding pricing — NAGS ML', 'moulding')}
          {M('Hardware pricing — NAGS FA + misc', 'hardware')}
          {M('Clip / clip kit — no NAGS code', 'clip')}
          {M('Rain sensor — no NAGS code', 'rainSensor')}
          {M('Gel pad — no NAGS code', 'gelPad')}
          {M('Rain pad — no NAGS code', 'rainPad')}
        </div>
      </Section>

      <Section title="Chip & crack repair (flat rate)">
        <p className="mb-3 text-xs text-muted-foreground">
          Only #1 is required. Leave #2/#3 empty to charge the #1 rate for every repair — enter 0 to
          make later repairs free (flat-per-job carriers).
        </p>
        <Grid>
          {N('Chip #1 (WR-1)', 'repair/wr1')}
          {N('Chip #2 (WR-2)', 'repair/wr2')}
          {N('Chip #3 (WR-3)', 'repair/wr3')}
          {N('Crack #1 — 0–6 in (CR-1)', 'repair/cr1')}
          {N('Crack #2 — 6–12 in (CR-2)', 'repair/cr2')}
          {N('Crack #3 — 12+ in (CR-3)', 'repair/cr3')}
        </Grid>
      </Section>

      <Section title="Calibration">
        <Grid>
          {N('Static', 'calibration/static')}
          {N('Dynamic', 'calibration/dynamic')}
          {N('Double', 'calibration/double')}
        </Grid>
      </Section>

      <Section title="Admin fees">
        <Grid>
          {N('Shop admin fee — replace', 'adminFees/replace', 'Deducted on the Work Order')}
          {N('Shop admin fee — repair', 'adminFees/repair', "Replaced by 'replace' when a glass part is added")}
          {N('Carrier fee', 'adminFees/carrier', 'Carrier invoice only (not the WO)')}
        </Grid>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Select
            label="Admin fee taxable"
            value={taxable}
            onChange={(e) => {
              const v = e.target.value;
              onChange(setPath(value, 'adminFees/taxable', v === '' ? undefined : v === 'yes'));
            }}
          >
            <option value="">Inherited</option>
            <option value="yes">Taxable (GST/HST)</option>
            <option value="no">Not taxable</option>
          </Select>
          {N('Admin fee tax rate override %', 'adminFees/taxRate', 'Blank = region GST/HST')}
        </div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </div>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{children}</div>;
}
