import { breadcrumbFromPath } from './Topbar';

describe('breadcrumbFromPath', () => {
  it('labels admin routes without leaking the raw UUID', () => {
    const id = 'dce04c93-093a-49dc-a791-febeb77523db';
    expect(breadcrumbFromPath('/call-center/admin/pricing-rules')).toBe('Admin / Price Rules');
    expect(breadcrumbFromPath('/call-center/admin/pricing-rules/new')).toBe('Admin / Price Rules / New');
    expect(breadcrumbFromPath(`/call-center/admin/pricing-rules/${id}`)).toBe('Admin / Price Rules / Edit');
    expect(breadcrumbFromPath('/call-center/admin/groups')).toBe('Admin / Shop Groups');
    expect(breadcrumbFromPath('/call-center/admin/groups/new')).toBe('Admin / Shop Groups / New');
    expect(breadcrumbFromPath(`/call-center/admin/groups/${id}`)).toBe('Admin / Shop Groups / Edit');
  });

  it('drops UUID segments in the generic fallback (no id ever shown)', () => {
    const id = 'dce04c93-093a-49dc-a791-febeb77523db';
    expect(breadcrumbFromPath(`/call-center/widgets/${id}`)).toBe('Widgets');
  });

  it('keeps the existing known routes intact', () => {
    expect(breadcrumbFromPath('/call-center/claims')).toBe('Claims Management');
    expect(breadcrumbFromPath('/call-center-v2')).toBe('Dashboard');
  });
});
