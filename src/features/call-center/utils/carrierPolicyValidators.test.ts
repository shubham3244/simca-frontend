import { describe, it, expect } from 'vitest';
import {
  checkPolicyNumber,
  getCarrierPolicyRule,
  normalizeCarrierKey,
} from './carrierPolicyValidators';

/**
 * The real sample policy numbers from Maheshwar's "Policy Numbers - Carriers -
 * Regex Format" workbook (OriginalFile sheet). Every one must pass its own
 * carrier's format (the workbook's own examples).
 */
const REAL_SAMPLES: Record<string, string[]> = {
  'BCAA Insurance': [
    'CAR1115773', 'CAR1117304', 'CAR1237047', 'CAR1245158', 'CAR1244037',
    'CAR1249519', 'CAR1232677', 'car1252921', 'car1226605', 'CAR1266501',
    'CAR1264428', 'car1145759', 'car1253037', 'CAR1224610', 'CAR1250673',
    'CAR1219372',
  ],
  'CAA - SK & MB': [
    'A001165344', 'A000885169', 'A001073334', 'A001009181', 'A000842308',
    'A000912917', 'A001147106', 'A001261059', 'A001152992', 'A000925673',
    'A001221028', 'A001184670', 'A001316462', 'A001067116', 'A001093294',
    'A000853256', 'A000947851', 'A000901613',
  ],
  'HD Mutual Insurance': ['36021a01', '36508A01', '33068A02'],
  'Heartland Insurance': [
    '2095413a01', '2754758A01', '2373835a01', '1581065A01', '94402A01',
    '70738A01', '29781NSA01', '2435235a01', '89184a01', '2178183a01',
    '2155843A01',
  ],
  'Peel Mutual Insurance': ['A1000026691', 'A1000013251', 'A1000017995', 'A1000055145'],
  Stratford: [
    'ALW106929-03', 'ACD100060-02', 'HCW103484-03', 'ALW102894-03', 'ALW101637-04',
    'ALW104231-03', 'HCO101589-04', 'HCO108013-03', 'ALW104316-03', 'HCO113813-01',
    'HCO106673-03', 'HCO113252-02', 'HCO101879-04', 'ALW103944-04', 'HCO104043-04',
    'MAX102697-03', 'MAX101724-03', 'MAX105482-02', 'HCO101297-05', 'HCO114466-01',
    'SUS113529-04', 'CAP0001-04', 'MAX109630-01', 'SUS122386-03', 'ALW107801-03',
    'HCW105818-03',
  ],
};

describe('carrierPolicyValidators — real workbook samples', () => {
  for (const [carrier, samples] of Object.entries(REAL_SAMPLES)) {
    it(`accepts every ${carrier} sample (${samples.length})`, () => {
      for (const value of samples) {
        expect(checkPolicyNumber(carrier, value)).toEqual({ ok: true, known: true });
      }
    });
  }
});

describe('carrierPolicyValidators — mismatch is flagged against the SELECTED carrier', () => {
  it('rejects a Peel number when BCAA is selected', () => {
    const res = checkPolicyNumber('BCAA Insurance', 'A1000026691');
    expect(res.ok).toBe(false);
    expect(res).toMatchObject({ known: true });
    if (!res.ok) {
      expect(res.message).toContain('BCAA');
      expect(res.message).toContain('CAR1234567');
    }
  });

  it('rejects a BCAA number when Peel is selected', () => {
    const res = checkPolicyNumber('Peel Mutual Insurance', 'CAR1115773');
    expect(res.ok).toBe(false);
  });

  it('rejects a plainly malformed value', () => {
    expect(checkPolicyNumber('BCAA Insurance', '12345').ok).toBe(false);
  });

  it('distinguishes CAA (9 digits) from Peel (10 digits) by length', () => {
    // A CAA-shaped number (A + 9) is NOT valid for Peel (needs A + 10).
    expect(checkPolicyNumber('Peel Mutual Insurance', 'A001165344').ok).toBe(false);
    // A Peel-shaped number (A + 10) is NOT valid for CAA (needs A + 9).
    expect(checkPolicyNumber('CAA - SK & MB', 'A1000026691').ok).toBe(false);
  });
});

describe('carrierPolicyValidators — never blocks on blank / unknown', () => {
  it('treats a blank value as ok (send-tier required check lives elsewhere)', () => {
    expect(checkPolicyNumber('BCAA Insurance', '')).toEqual({ ok: true, known: true });
    expect(checkPolicyNumber('BCAA Insurance', '   ')).toEqual({ ok: true, known: true });
    expect(checkPolicyNumber('BCAA Insurance', null)).toEqual({ ok: true, known: true });
    expect(checkPolicyNumber('BCAA Insurance', undefined)).toEqual({ ok: true, known: true });
  });

  it('does not validate carriers we have no rule for', () => {
    // The current mock dropdown carries these — they must never be flagged.
    for (const carrier of ['State Farm', 'Geico', 'Allstate', 'Progressive', 'Liberty Mutual']) {
      expect(checkPolicyNumber(carrier, 'literally-anything')).toEqual({ ok: true, known: false });
    }
  });

  it('treats an empty / null carrier as unknown', () => {
    expect(checkPolicyNumber('', 'CAR1115773')).toEqual({ ok: true, known: false });
    expect(checkPolicyNumber(null, 'CAR1115773')).toEqual({ ok: true, known: false });
  });
});

describe('carrierPolicyValidators — case & label tolerance', () => {
  it('is case-insensitive for BCAA (CAR vs car)', () => {
    expect(checkPolicyNumber('BCAA Insurance', 'CAR1115773').ok).toBe(true);
    expect(checkPolicyNumber('BCAA Insurance', 'car1252921').ok).toBe(true);
  });

  it('resolves via aliases and dash/space variants', () => {
    expect(getCarrierPolicyRule('BCAA')?.label).toBe('BCAA');
    expect(getCarrierPolicyRule('bcaa insurance')?.label).toBe('BCAA');
    // en-dash and spacing variants of CAA still resolve
    expect(getCarrierPolicyRule('CAA – SK & MB')?.label).toBe('CAA – SK & MB');
    expect(getCarrierPolicyRule('Peel')?.label).toBe('Peel Mutual');
    expect(getCarrierPolicyRule('Stratford Insurance')?.label).toBe('Stratford');
  });

  it('normalizeCarrierKey trims, upper-cases, unifies dashes and whitespace', () => {
    expect(normalizeCarrierKey('  bcaa   insurance ')).toBe('BCAA INSURANCE');
    expect(normalizeCarrierKey('CAA — SK & MB')).toBe('CAA - SK & MB');
    expect(normalizeCarrierKey(null)).toBe('');
  });
});
