import { describe, expect, it } from 'vitest';

import { resolveProvinceStateCode } from './locations';

describe('resolveProvinceStateCode', () => {
  it('matches an exact sub-division code (Google shortText)', () => {
    expect(resolveProvinceStateCode('CA', 'QC')).toBe('QC');
    expect(resolveProvinceStateCode('CA', 'ON')).toBe('ON');
    expect(resolveProvinceStateCode('AU', 'NSW')).toBe('NSW');
  });

  it('matches a full name, ignoring case', () => {
    expect(resolveProvinceStateCode('CA', 'ontario')).toBe('ON');
    expect(resolveProvinceStateCode('AU', 'Queensland')).toBe('QLD');
    expect(resolveProvinceStateCode('US', 'california')).toBe('CA');
  });

  it('matches a localized name with diacritics — Québec resolves to QC', () => {
    // Google returns the French "Québec" for Montréal addresses; our list
    // stores the accent-free "Quebec". This is the bug this helper fixes.
    expect(resolveProvinceStateCode('CA', 'Québec')).toBe('QC');
    expect(resolveProvinceStateCode('CA', 'québec')).toBe('QC');
  });

  it('trims surrounding whitespace', () => {
    expect(resolveProvinceStateCode('CA', '  ON  ')).toBe('ON');
  });

  it('returns "" when nothing matches, so the field stays blank', () => {
    expect(resolveProvinceStateCode('CA', 'Zzz')).toBe('');
    expect(resolveProvinceStateCode('CA', '')).toBe('');
    // "CA" is California's code but not a Canadian province — scoped per country.
    expect(resolveProvinceStateCode('CA', 'CA')).toBe('');
  });
});
