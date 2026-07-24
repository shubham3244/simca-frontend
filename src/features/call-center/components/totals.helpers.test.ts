import { describe, expect, it } from 'vitest';
import type { PricingPreview } from '../api/claims.api';
import { computeVariance, mapSystemTotals, taxLabelOf } from './totals.helpers';

// Legacy BCAA worked example (project-legacy-glassbooking-totals-model):
// subtotal 922.09, GST 46.10 + PST 64.55, admin −15 / −0.75, deductible −200
// → system total 816.99. Verifies the engine-sign mapping end to end.
const bcaaPreview = (over: Partial<PricingPreview> = {}): PricingPreview =>
  ({
    rule: {
      id: 'r1', version: 1, name: 'NON BELRON SHOPS',
      calibration: { static: 0, dynamic: 0, double: 0 },
      glassLaborRate: 137, defaultHourlyRate: 65, kitFlatByHours: {},
    },
    lines: [], labour: [],
    subtotals: {
      glass: 716.09, adhesive: 69, moulding: 0, hardware: 0, calibration: 0,
      labour: 137, repair: 0, credit: 0, materials: 785.09, labor: 137,
    },
    preTaxAmount: 922.09,
    adminFee: 15, adminFeeKind: 'REPLACE', adminFeeTax: 0.75,
    tax: {
      components: [
        { name: 'GST', rate: 5, base: 'PRE_TAX', amount: 46.1 },
        { name: 'PST', rate: 7, base: 'PRE_TAX', amount: 64.55 },
      ],
      total: 110.65,
    },
    total: 1016.99,
    deductible: 200, appliedDeductible: 200, deductibleExceedsCost: false, totalDue: 816.99,
    ...over,
  }) as PricingPreview;

describe('mapSystemTotals', () => {
  it('maps the BCAA example with engine signs (deductions positive, total = amount due)', () => {
    const s = mapSystemTotals(bcaaPreview());
    expect(s.materials).toBe(785.09);
    expect(s.labour).toBe(137);
    expect(s.subtotal).toBe(922.09);
    expect(s.taxComponents.map((c) => c.name)).toEqual(['GST', 'PST']);
    expect(s.adminFee).toBe(15);
    expect(s.adminFeeTax).toBe(0.75);
    expect(s.deductible).toBe(200);
    expect(s.rawDeductible).toBe(200);
    expect(s.exceedsCost).toBe(false);
    expect(s.total).toBe(816.99); // final amount due
  });

  it('derives appliedDeductible / totalDue when a version-skewed BE omits them', () => {
    const s = mapSystemTotals(
      bcaaPreview({
        total: 1000, deductible: 100,
        appliedDeductible: undefined as unknown as number,
        totalDue: undefined as unknown as number,
        deductibleExceedsCost: undefined as unknown as boolean,
      }),
    );
    expect(s.deductible).toBe(100);   // min(100, 1000)
    expect(s.total).toBe(900);        // 1000 − 100
    expect(s.exceedsCost).toBe(false);
  });

  it('caps the deductible at the total and flags exceedsCost', () => {
    const s = mapSystemTotals(
      bcaaPreview({ total: 100, deductible: 500, appliedDeductible: 100, deductibleExceedsCost: true, totalDue: 0 }),
    );
    expect(s.deductible).toBe(100);   // capped
    expect(s.rawDeductible).toBe(500); // uncapped, for the warning copy
    expect(s.total).toBe(0);          // floored
    expect(s.exceedsCost).toBe(true);
  });

  it('surfaces the BUY_BACK/REBATE credit so materials + labour + credit === subtotal', () => {
    const s = mapSystemTotals(
      bcaaPreview({
        subtotals: {
          glass: 716.09, adhesive: 69, moulding: 0, hardware: 0, calibration: 0,
          labour: 137, repair: 0, credit: -200, materials: 785.09, labor: 137,
        },
        preTaxAmount: 722.09,
      }),
    );
    expect(s.credit).toBe(-200);
    expect(s.materials + s.labour + s.credit).toBeCloseTo(s.subtotal, 2); // 785.09 + 137 − 200 = 722.09
  });

  it('flags exceedsCost at total=0 with a deductible on file when the BE omits the flag', () => {
    const s = mapSystemTotals(
      bcaaPreview({
        total: 0, deductible: 200,
        appliedDeductible: undefined as unknown as number,
        totalDue: undefined as unknown as number,
        deductibleExceedsCost: undefined as unknown as boolean,
      }),
    );
    expect(s.exceedsCost).toBe(true); // 200 > max(0, 0)
    expect(s.deductible).toBe(0);     // capped at max(0, total)
  });
});

describe('taxLabelOf', () => {
  it('joins components province-correctly (GST + PST for BC, never hardcoded HST)', () => {
    expect(taxLabelOf([
      { name: 'GST', rate: 5, base: 'PRE_TAX', amount: 0 },
      { name: 'PST', rate: 7, base: 'PRE_TAX', amount: 0 },
    ])).toBe('GST 5% + PST 7%');
    expect(taxLabelOf([{ name: 'HST', rate: 13, base: 'PRE_TAX', amount: 0 }])).toBe('HST 13%');
    expect(taxLabelOf([])).toBeNull();
  });
});

describe('computeVariance', () => {
  const shopFees = { adminFee: '-15.00', adminFeeTax: '-0.75', deductible: '-200.00' };
  // BC = two PRE_TAX components (GST + PST), no compounding.
  const bcRates = [
    { rate: 5, base: 'PRE_TAX' as const },
    { rate: 7, base: 'PRE_TAX' as const },
  ];

  it('reconciles to the penny when the shop billed the same (matches)', () => {
    const v = computeVariance({ shopAmount: '922.09', ...shopFees }, bcRates, 816.99, 20);
    expect(v.started).toBe(true);
    expect(v.matches).toBe(true);
    expect(v.over).toBe(false);
    expect(Math.abs(v.variance)).toBeLessThan(0.005);
  });

  it('flags over-tolerance when the shop billed materially more', () => {
    const v = computeVariance({ shopAmount: '1000', ...shopFees }, bcRates, 816.99, 20);
    // 1000 + 120 − 15.75 − 200 = 904.25 → +87.26
    expect(v.shopTotal).toBeCloseTo(904.25, 2);
    expect(v.variance).toBeCloseTo(87.26, 2);
    expect(v.over).toBe(true);
    expect(v.matches).toBe(false);
  });

  it('stays within tolerance for a small ±$20 difference', () => {
    // shop 900 + GST/PST 108 = 1008 vs system 1000 → +8, within ±20 but not a match
    const v = computeVariance({ shopAmount: '900', adminFee: '0', adminFeeTax: '0', deductible: '0' },
      bcRates, 1000, 20);
    expect(v.shopTotal).toBeCloseTo(1008, 2);
    expect(v.variance).toBeCloseTo(8, 2);
    expect(v.over).toBe(false);
    expect(v.matches).toBe(false);
  });

  it('is not "started" until a positive shop amount is entered', () => {
    expect(computeVariance({ shopAmount: '', ...shopFees }, bcRates, 816.99, 20).started).toBe(false);
    expect(computeVariance({ shopAmount: '0', ...shopFees }, bcRates, 816.99, 20).started).toBe(false);
  });

  it('cascades a PRE_TAX_PLUS_GST component (Quebec QST on GST-inclusive base) like the engine', () => {
    // QC: GST 5% PRE_TAX, QST 9.975% PRE_TAX_PLUS_GST. preTax 4200 →
    // GST 210, QST = (4200 + 210) × 9.975% = 439.90, tax 649.90, shop total 4849.90.
    const qcRates = [
      { rate: 5, base: 'PRE_TAX' as const },
      { rate: 9.975, base: 'PRE_TAX_PLUS_GST' as const },
    ];
    const shop = { shopAmount: '4200', adminFee: '0', adminFeeTax: '0', deductible: '0' };
    const v = computeVariance(shop, qcRates, 4849.9, 20);
    expect(v.shopTotal).toBeCloseTo(4849.9, 2); // NOT 4200 + 4200×14.975% = 4828.95
    expect(v.matches).toBe(true);               // reconciles to $0, no phantom variance
    expect(v.over).toBe(false);
    // A flat (non-cascaded) sum would be 4828.95 → a phantom −20.95 variance.
    expect(v.shopTotal).not.toBeCloseTo(4828.95, 2);
  });
});
