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
 */

type Cfg = Record<string, unknown>;

interface Props {
  value: Cfg;
  onChange: (next: Cfg) => void;
}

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

export function RuleConfigForm({ value, onChange }: Props) {
  const numAt = (path: string): string => {
    const v = getPath(value, path);
    return typeof v === 'number' ? String(v) : '';
  };
  const setNum = (path: string, raw: string) => onChange(setPath(value, path, numOrUndef(raw)));

  const NumField = ({ label, path, hint }: { label: string; path: string; hint?: string }) => (
    <Input
      label={label}
      type="number"
      step="any"
      value={numAt(path)}
      helperText={hint}
      placeholder="inherited"
      onChange={(e) => setNum(path, e.target.value)}
    />
  );

  // MoneySpec — { mode:'FLAT'|'PERCENT_OFF_LIST'|'PERCENT_OF_LIST', amount|percentOff|percentOf }
  const MoneyField = ({ label, path }: { label: string; path: string }) => {
    const spec = getPath(value, path) as Record<string, unknown> | undefined;
    const mode = (spec?.mode as string) ?? '';
    const amount =
      mode === 'FLAT'
        ? spec?.amount
        : mode === 'PERCENT_OFF_LIST'
          ? spec?.percentOff
          : mode === 'PERCENT_OF_LIST'
            ? spec?.percentOf
            : undefined;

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
          onChange={(e) => write(e.target.value, amount != null ? String(amount) : '')}
        >
          <option value="">Inherited</option>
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
          onChange={(e) => write(mode || 'FLAT', e.target.value)}
        />
      </div>
    );
  };

  const labourType = (getPath(value, 'labourType') as string) ?? '';
  const taxableRaw = getPath(value, 'adminFees/taxable');
  const taxable = taxableRaw === true ? 'yes' : taxableRaw === false ? 'no' : '';
  const mmg = getPath(value, 'minMarginGlass') as Record<string, unknown> | undefined;
  const mmgMode = (mmg?.mode as string) ?? '';
  const mmgAmount =
    mmgMode === 'FLOOR_DOLLARS' ? mmg?.amount : mmgMode === 'FLOOR_PCT_OF_LIST' ? mmg?.pct : undefined;

  return (
    <div className="space-y-6">
      <Section title="Glass discount (% off NAGS list)">
        <Grid>
          <NumField label="Domestic Windshield" path="glassDiscountPct/domesticWindshield" />
          <NumField label="Domestic Tempered" path="glassDiscountPct/domesticTempered" />
          <NumField label="Foreign Windshield" path="glassDiscountPct/foreignWindshield" />
          <NumField label="Foreign Tempered" path="glassDiscountPct/foreignTempered" />
          <NumField label="OEM" path="glassDiscountPct/oem" hint="8 = 8% off; -5 = 5% markup" />
        </Grid>
      </Section>

      <Section title="Labour">
        <Grid>
          <Select
            label="Labour type"
            value={labourType}
            onChange={(e) => onChange(setPath(value, 'labourType', e.target.value || undefined))}
          >
            <option value="">Inherited</option>
            <option value="FLAT">Flat</option>
            <option value="MULTIPLIER">Multiplier</option>
          </Select>
          <NumField label="Flat labour charge" path="glassLabourFlat" hint="Used when type = Flat" />
          <NumField label="Glass labour rate" path="glassLaborRate" hint="× hours when Multiplier" />
          <NumField label="Default hourly rate" path="defaultHourlyRate" hint="Non-glass parts" />
        </Grid>
        <p className="mt-4 mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Per-category labour rate
        </p>
        <Grid>
          <NumField label="Domestic Windshield" path="perCategoryLabor/DOMESTIC_WINDSHIELD" />
          <NumField label="Domestic Tempered" path="perCategoryLabor/DOMESTIC_TEMPERED" />
          <NumField label="Foreign Windshield" path="perCategoryLabor/FOREIGN_WINDSHIELD" />
          <NumField label="Foreign Tempered" path="perCategoryLabor/FOREIGN_TEMPERED" />
        </Grid>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Select
            label="Minimum margin glass — mode"
            value={mmgMode}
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
            <option value="">Inherited</option>
            <option value="FLOOR_DOLLARS">$ floor</option>
            <option value="FLOOR_PCT_OF_LIST">% of list floor</option>
          </Select>
          <Input
            label="Minimum margin — amount"
            type="number"
            step="any"
            disabled={mmgMode === ''}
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

      <Section title="Adhesive kit pricing ($ flat by tube count)">
        <Grid>
          <NumField label="Kit — 1" path="kitFlatByHours/1" />
          <NumField label="Kit — 1.5" path="kitFlatByHours/1.5" />
          <NumField label="Kit — 2" path="kitFlatByHours/2" />
          <NumField label="Kit — 2.5" path="kitFlatByHours/2.5" />
          <NumField label="Kit — 3" path="kitFlatByHours/3" />
        </Grid>
      </Section>

      <Section title="Accessories (moulding, hardware, sensors)">
        <div className="space-y-4">
          <MoneyField label="Moulding pricing" path="moulding" />
          <MoneyField label="Hardware pricing" path="hardware" />
          <MoneyField label="Clip / clip kit" path="clip" />
          <MoneyField label="Rain sensor" path="rainSensor" />
          <MoneyField label="Gel pad" path="gelPad" />
          <MoneyField label="Rain pad" path="rainPad" />
        </div>
      </Section>

      <Section title="Chip & crack repair (flat rate)">
        <Grid>
          <NumField label="Chip #1 (WR-1)" path="repair/wr1" />
          <NumField label="Chip #2 (WR-2)" path="repair/wr2" />
          <NumField label="Chip #3 (WR-3)" path="repair/wr3" />
          <NumField label="Crack #1 — 0–6 in (CR-1)" path="repair/cr1" />
          <NumField label="Crack #2 — 6–12 in (CR-2)" path="repair/cr2" />
          <NumField label="Crack #3 — 12+ in (CR-3)" path="repair/cr3" />
        </Grid>
      </Section>

      <Section title="Calibration">
        <Grid>
          <NumField label="Static" path="calibration/static" />
          <NumField label="Dynamic" path="calibration/dynamic" />
          <NumField label="Double" path="calibration/double" />
        </Grid>
      </Section>

      <Section title="Admin fees">
        <Grid>
          <NumField label="Shop admin fee — replace" path="adminFees/replace" hint="Deducted on the Work Order" />
          <NumField label="Shop admin fee — repair" path="adminFees/repair" hint="Replaced by 'replace' when a glass part is added" />
          <NumField label="Carrier fee" path="adminFees/carrier" hint="Carrier invoice only (not the WO)" />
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
          <NumField label="Admin fee tax rate override %" path="adminFees/taxRate" hint="Blank = region GST/HST" />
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
