import { useEffect, useMemo, useState } from 'react';
import { Select } from '../../../components/ui/Select';
import { pricingRulesApi, type PreviewResult, type RuleMeta } from '../api/pricingRules.api';
import type { ApiErrorResponse } from '../../../types/api.types';

type Cfg = Record<string, unknown>;
const asObj = (v: unknown): Cfg | undefined => (v && typeof v === 'object' ? (v as Cfg) : undefined);

function money(v: unknown): string {
  const m = asObj(v);
  if (!m) return '—';
  if (m.mode === 'FLAT') return `$${m.amount}`;
  if (m.mode === 'PERCENT_OFF_LIST') return `${m.percentOff}% off`;
  if (m.mode === 'PERCENT_OF_LIST') return `${m.percentOf}% of`;
  return '—';
}
const pct = (v: unknown): string => (typeof v === 'number' ? `${v}%` : '—');
const num = (v: unknown): string => (typeof v === 'number' ? String(v) : '—');

// The fields that best show the group/child effect, top to bottom.
const FIELDS: Array<{ label: string; get: (c: Cfg) => string }> = [
  { label: 'Domestic windshield', get: (c) => pct(asObj(c.glassDiscountPct)?.domesticWindshield) },
  { label: 'Foreign windshield', get: (c) => pct(asObj(c.glassDiscountPct)?.foreignWindshield) },
  { label: 'OEM', get: (c) => pct(asObj(c.glassDiscountPct)?.oem) },
  { label: 'Labour type', get: (c) => (typeof c.labourType === 'string' ? c.labourType : '—') },
  { label: 'Glass labour flat', get: (c) => num(c.glassLabourFlat) },
  { label: 'Glass labour rate', get: (c) => num(c.glassLaborRate) },
  { label: 'Moulding', get: (c) => money(c.moulding) },
  { label: 'Hardware', get: (c) => money(c.hardware) },
  { label: 'Rain sensor', get: (c) => money(c.rainSensor) },
  { label: 'Gel pad', get: (c) => money(c.gelPad) },
  { label: 'Calibration (static)', get: (c) => num(asObj(c.calibration)?.static) },
  { label: 'Admin fee — replace', get: (c) => num(asObj(c.adminFees)?.replace) },
  { label: 'Admin fee — carrier', get: (c) => num(asObj(c.adminFees)?.carrier) },
];

/**
 * Read-only "test it" panel: pick a carrier + two shops and see the effective
 * resolved rule for each, side by side, with the differing rows highlighted —
 * so the group/child pricing effect is visible without creating a claim.
 */
export function PricingPreviewPanel() {
  const [open, setOpen] = useState(false);
  const [meta, setMeta] = useState<RuleMeta | null>(null);
  const [insurerId, setInsurerId] = useState('');
  const [shopAId, setShopAId] = useState('');
  const [shopBId, setShopBId] = useState('');
  const [a, setA] = useState<PreviewResult | null>(null);
  const [b, setB] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || meta) return;
    pricingRulesApi.meta().then(setMeta).catch(() => setError('Failed to load options.'));
  }, [open, meta]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const run = async () => {
      setA(shopAId ? await pricingRulesApi.previewRule(shopAId, insurerId || undefined) : null);
      if (cancelled) return;
      setB(shopBId ? await pricingRulesApi.previewRule(shopBId, insurerId || undefined) : null);
    };
    run().catch((e: ApiErrorResponse | undefined) => !cancelled && setError(e?.message ?? 'Preview failed.'));
    return () => { cancelled = true; };
  }, [shopAId, shopBId, insurerId]);

  const rows = useMemo(
    () =>
      a && b
        ? FIELDS.map((f) => ({ label: f.label, av: f.get(a.config), bv: f.get(b.config) }))
        : [],
    [a, b],
  );

  return (
    <div className="rounded-lg border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-foreground"
      >
        <span>▸ Preview &amp; compare effective pricing</span>
        <span className="text-xs text-muted-foreground">{open ? 'hide' : 'test a shop + carrier'}</span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-border p-4">
          <p className="text-xs text-muted-foreground">
            Pick a carrier and two shops to see the rule each resolves to — differing values are
            highlighted. This is the price a claim would get; the same shop in a group prices
            differently from one that isn’t.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select label="Carrier" value={insurerId} onChange={(e) => setInsurerId(e.target.value)}>
              <option value="">Retail (no insurer)</option>
              {meta?.insurers.map((i) => (
                <option key={i.id} value={i.id}>{i.name}</option>
              ))}
            </Select>
            <Select label="Shop A" value={shopAId} onChange={(e) => setShopAId(e.target.value)}>
              <option value="">Select a shop…</option>
              {meta?.shops.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </Select>
            <Select label="Shop B" value={shopBId} onChange={(e) => setShopBId(e.target.value)}>
              <option value="">Select a shop…</option>
              {meta?.shops.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </Select>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          {a && b && (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Field</th>
                    <th className="px-3 py-2 font-medium">
                      {a.shop.code} {a.group ? `· ${a.group.name}` : '· (no group)'}
                      <div className="font-normal normal-case">{a.rule?.name ?? 'legacy rule'}</div>
                    </th>
                    <th className="px-3 py-2 font-medium">
                      {b.shop.code} {b.group ? `· ${b.group.name}` : '· (no group)'}
                      <div className="font-normal normal-case">{b.rule?.name ?? 'legacy rule'}</div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => {
                    const differs = r.av !== r.bv;
                    return (
                      <tr key={r.label} className={differs ? 'bg-amber-50' : undefined}>
                        <td className="px-3 py-1.5 text-muted-foreground">{r.label}</td>
                        <td className={`px-3 py-1.5 ${differs ? 'font-semibold text-foreground' : 'text-foreground'}`}>{r.av}</td>
                        <td className={`px-3 py-1.5 ${differs ? 'font-semibold text-foreground' : 'text-foreground'}`}>{r.bv}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
