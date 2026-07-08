import { describe, it, expect } from 'vitest';
import { allowedNextStatuses } from './claimStatusTransitions';

describe('allowedNextStatuses (status dropdown filter)', () => {
  it('OPEN: CSR can only cancel', () => {
    expect(allowedNextStatuses('OPEN', 'CSR')).toEqual(['CANCELLED']);
  });
  it('IN_PROCESS: CSR can cancel but not reopen', () => {
    expect(allowedNextStatuses('IN_PROCESS', 'CSR')).toEqual(['CANCELLED']);
  });
  it('IN_PROCESS: MANAGER can cancel or reopen', () => {
    expect(allowedNextStatuses('IN_PROCESS', 'MANAGER').sort()).toEqual(['CANCELLED', 'OPEN']);
  });
  it('INVOICED: CSR gets nothing (reopen is manager-only)', () => {
    expect(allowedNextStatuses('INVOICED', 'CSR')).toEqual([]);
  });
  it('INVOICED: MANAGER can reopen to In Process', () => {
    expect(allowedNextStatuses('INVOICED', 'MANAGER')).toEqual(['IN_PROCESS']);
  });
  it('EXPORTED is terminal for everyone (incl. admin)', () => {
    expect(allowedNextStatuses('EXPORTED', 'ADMIN')).toEqual([]);
  });
  it('a null/agent role gets no elevated (reopen) moves', () => {
    expect(allowedNextStatuses('IN_PROCESS', null)).toEqual(['CANCELLED']);
  });
});
