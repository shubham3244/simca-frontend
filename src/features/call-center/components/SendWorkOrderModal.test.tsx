import { describe, it, expect } from 'vitest';
import { findMissingRequiredFields } from './SendWorkOrderModal';
import { mockClaimDetail } from '../data/mockClaimDetail';
import type { ClaimDetail } from '../types/claim-detail.types';

/**
 * The work-order send-gate must additionally block a policy number that does not
 * match the selected carrier's format — a work order can't go out with a number
 * the insurer will reject. Presence is still its own item (blank → "Policy
 * Number"); a present-but-malformed number adds the format item. Carriers we
 * have no rule for are never format-flagged. We assert on the specific label so
 * the test is robust to other fields on the fixture.
 */
const FORMAT_ITEM = 'Policy Number (format does not match the carrier)';

function claim(overrides: Partial<ClaimDetail>): ClaimDetail {
  return { ...mockClaimDetail, ...overrides };
}

describe('SendWorkOrderModal — policy-number format send-gate', () => {
  it('flags a policy number that does not match the selected carrier', () => {
    const missing = findMissingRequiredFields(
      claim({ carrier: 'BCAA Insurance', policyNumber: 'A1000026691' }), // a Peel number
    );
    expect(missing).toContain(FORMAT_ITEM);
  });

  it('does not flag a valid policy number for the carrier', () => {
    const missing = findMissingRequiredFields(
      claim({ carrier: 'BCAA Insurance', policyNumber: 'CAR1234567' }),
    );
    expect(missing).not.toContain(FORMAT_ITEM);
  });

  it('does not format-flag carriers we have no rule for', () => {
    const missing = findMissingRequiredFields(
      claim({ carrier: 'State Farm', policyNumber: 'POL-2024-12345' }),
    );
    expect(missing).not.toContain(FORMAT_ITEM);
  });

  it('reports missing (presence), not format, when the policy number is blank', () => {
    const missing = findMissingRequiredFields(
      claim({ carrier: 'BCAA Insurance', policyNumber: '' }),
    );
    expect(missing).toContain('Policy Number');
    expect(missing).not.toContain(FORMAT_ITEM);
  });
});
