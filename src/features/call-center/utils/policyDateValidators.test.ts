import { describe, expect, it } from 'vitest';
import { checkPolicyDates } from './policyDateValidators';

describe('checkPolicyDates — loss-date coverage-window advisory', () => {
  it('flags a loss date BEFORE the effective date', () => {
    const r = checkPolicyDates('2022-06-01', '2023-06-01', '2022-05-31');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/before the policy's effective date/i);
  });

  it('flags a loss date AFTER the expiry date (e.g. an expired policy on an edit-loaded claim)', () => {
    const r = checkPolicyDates('2021-06-01', '2022-06-01', '2022-06-02');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/after the policy's expiry date/i);
  });

  it('passes when the loss date is inside the window', () => {
    expect(checkPolicyDates('2022-01-01', '2022-12-31', '2022-06-15')).toEqual({ ok: true });
  });

  it('treats the window as inclusive at both bounds', () => {
    expect(checkPolicyDates('2022-01-01', '2022-12-31', '2022-01-01')).toEqual({ ok: true }); // == effective
    expect(checkPolicyDates('2022-01-01', '2022-12-31', '2022-12-31')).toEqual({ ok: true }); // == expiry
  });

  it('never flags when the loss date is blank (send-tier: still being entered)', () => {
    expect(checkPolicyDates('2022-06-01', '2022-01-01', '')).toEqual({ ok: true }); // inverted bounds, but loss blank
    expect(checkPolicyDates('2022-06-01', '2023-06-01', null)).toEqual({ ok: true });
    expect(checkPolicyDates('2022-06-01', '2023-06-01', undefined)).toEqual({ ok: true });
  });

  it('only checks the bounds that are present', () => {
    // effective missing → only the expiry side is checked
    expect(checkPolicyDates('', '2022-06-01', '2022-05-01')).toEqual({ ok: true });
    expect(checkPolicyDates('', '2022-06-01', '2022-07-01').ok).toBe(false);
    // expiry missing → only the effective side is checked
    expect(checkPolicyDates('2022-06-01', '', '2022-07-01')).toEqual({ ok: true });
    expect(checkPolicyDates('2022-06-01', '', '2022-05-01').ok).toBe(false);
    // both missing → nothing to compare
    expect(checkPolicyDates('', '', '2022-06-15')).toEqual({ ok: true });
  });

  it('reports the effective-date miss first when the loss is before BOTH bounds', () => {
    const r = checkPolicyDates('2022-06-01', '2022-12-31', '2022-01-01');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/effective date/i);
  });
});
