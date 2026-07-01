import { describe, expect, it } from 'vitest';
import { roleHomePath } from './roleHomePath';

describe('roleHomePath', () => {
  it('lands call-center roles on the v2 dashboard preview', () => {
    for (const role of ['CALL_CENTER_AGENT', 'CSR', 'MANAGER', 'ADMIN'] as const) {
      expect(roleHomePath(role)).toBe('/call-center-v2');
    }
  });

  it('leaves the other portals on their own homes', () => {
    expect(roleHomePath('CUSTOMER')).toBe('/customer');
    expect(roleHomePath('INSURER')).toBe('/insurer');
    expect(roleHomePath('WORKSHOP')).toBe('/workshop');
    expect(roleHomePath('TECHNICIAN')).toBe('/technician');
  });
});
