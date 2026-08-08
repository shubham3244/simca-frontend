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

  it('names the TWO finance exports so neither reads as the other', () => {
    // Both were called a "batch" and sat in the nav as "Batch Posting" and "Batched
    // Invoices", which is indistinguishable to anyone who does not already know the
    // difference. The routes keep their internal names; the crumbs say what each export
    // PRODUCES, and share a Finance parent so they read as siblings.
    expect(breadcrumbFromPath('/call-center/batch-posting')).toBe('Finance / Batched Invoice');
    expect(breadcrumbFromPath('/call-center/batched-invoices')).toBe('Finance / Carrier Invoices');
  });

  it('labels every batch-posting route, and never shows a batch id', () => {
    const id = 'dce04c93-093a-49dc-a791-febeb77523db';
    expect(breadcrumbFromPath('/call-center/batch-posting/exceptions')).toBe('Finance / Batched Invoice / Held Documents');
    expect(breadcrumbFromPath('/call-center/batch-posting/history')).toBe('Finance / Batched Invoice / History');
    expect(breadcrumbFromPath('/call-center/batch-posting/insurers')).toBe('Finance / Batched Invoice / Insurer Accounts');
    expect(breadcrumbFromPath('/call-center/batch-posting/shops')).toBe('Finance / Batched Invoice / Shop Accounts');
    // A specific batch is identified on the page by its START TIME, so the crumb must not
    // fall through to the title-caser and print the uuid.
    expect(breadcrumbFromPath(`/call-center/batch-posting/history/${id}`)).toBe('Finance / Batched Invoice / Batch');
    expect(breadcrumbFromPath(`/call-center/batch-posting/history/${id}`)).not.toContain(id);
  });

  it('keeps the existing known routes intact', () => {
    expect(breadcrumbFromPath('/call-center/claims')).toBe('Claims Management');
    expect(breadcrumbFromPath('/call-center-v2')).toBe('Dashboard');
  });
});
