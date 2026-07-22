import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../../../test-utils';
import { InsurerEditorPage } from './InsurerEditorPage';
import { insurersApi, pricingRulesApi, type InsurerDetail, type PricingRuleSummary } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  insurersApi: {
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  pricingRulesApi: {
    listRules: vi.fn(),
  },
}));

const api = insurersApi as unknown as Record<string, ReturnType<typeof vi.fn>>;
const rulesApi = pricingRulesApi as unknown as Record<string, ReturnType<typeof vi.fn>>;

const detail = (over: Partial<InsurerDetail>): InsurerDetail => ({
  id: 'i1', code: 'BCAA', name: 'BCAA Insurance', country: 'CA', active: true,
  ruleCount: 3, claimCount: 4, hasDefaultRule: true, createdAt: '2026-01-01T00:00:00.000Z',
  defaultRule: { id: 'r1', name: 'BCAA base', version: 2, complete: true },
  activeRuleCount: 1, ...over,
});

const ruleSummary = (over: Partial<PricingRuleSummary>): PricingRuleSummary => ({
  id: 'r1', scope: 'INSURER', name: 'BCAA base', version: 2, active: true, country: 'CA',
  insurer: { id: 'iOther', code: 'BCAA', name: 'BCAA Insurance' }, group: null, shop: null,
  parentId: null, parent: null, updatedAt: '2026-01-01T00:00:00.000Z', ...over,
});

// The edit page reads :id via useParams, so it must render under a matching
// Route. The extra probe routes let tests assert navigation targets.
const ui = (
  <Routes>
    <Route path="/call-center/admin/insurers/new" element={<InsurerEditorPage />} />
    <Route path="/call-center/admin/insurers/:id" element={<InsurerEditorPage />} />
    <Route path="/call-center/admin/pricing-rules/new" element={<div>rule-editor-probe</div>} />
    <Route path="/call-center/admin/pricing-rules/:id" element={<div>rule-editor-probe</div>} />
  </Routes>
);

describe('InsurerEditorPage (new)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.create.mockResolvedValue({ id: 'iNew' });
    api.get.mockResolvedValue(detail({ id: 'iNew', hasDefaultRule: false, defaultRule: null, activeRuleCount: 0 }));
    rulesApi.listRules.mockResolvedValue([]);
  });

  it('auto-derives the code from the name, creates, then lands on the insurer editor', async () => {
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/new'] });

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peel Mutual' } });
    expect(screen.getByLabelText('Code')).toHaveValue('PEEL-MUTUAL');

    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'PEEL-MUTUAL', name: 'Peel Mutual' }),
    );
    // Landed on the editor for the new insurer — the default-rule step is visible.
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('iNew'));
    await waitFor(() => expect(screen.getByText(/no default rule yet/i)).toBeInTheDocument());
  });

  it('blocks save until code + name are filled', async () => {
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/new'] });
    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));
    await waitFor(() => expect(screen.getByText(/code and name are required/i)).toBeInTheDocument());
    expect(api.create).not.toHaveBeenCalled();
  });
});

describe('InsurerEditorPage (edit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rulesApi.listRules.mockResolvedValue([]);
  });

  it('shows the default-rule pointer with an Edit-rule link when one exists', async () => {
    api.get.mockResolvedValue(detail({}));
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText('BCAA base')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /edit rule/i })).toBeInTheDocument();
    expect(screen.queryByText(/no default rule yet/i)).not.toBeInTheDocument();
  });

  it('offers "Create default rule" and warns when none exists', async () => {
    api.get.mockResolvedValue(detail({ hasDefaultRule: false, defaultRule: null, activeRuleCount: 0 }));
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText(/no default rule yet/i)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /create default rule/i })).toBeInTheDocument();
  });

  it('warns when the default rule is incomplete', async () => {
    api.get.mockResolvedValue(detail({ defaultRule: { id: 'r1', name: 'BCAA base', version: 1, complete: false } }));
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText(/this base rule is incomplete/i)).toBeInTheDocument());
  });

  it('offers copy-from templates (other carriers only) and navigates with copyFrom', async () => {
    api.get.mockResolvedValue(detail({ hasDefaultRule: false, defaultRule: null, activeRuleCount: 0 }));
    rulesApi.listRules.mockImplementation((params: { scope?: string; insurerId?: string }) =>
      params?.scope === 'INSURER'
        ? Promise.resolve([
            ruleSummary({ id: 'r9', name: 'Peel base', insurer: { id: 'iOther', code: 'PEEL', name: 'Peel Mutual' } }),
            // this insurer's own base + an inactive one must NOT be offered
            ruleSummary({ id: 'rSelf', insurer: { id: 'i1', code: 'BCAA', name: 'BCAA Insurance' } }),
            ruleSummary({ id: 'rOff', active: false }),
          ])
        : Promise.resolve([]),
    );
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });

    await waitFor(() => expect(screen.getByText(/no default rule yet/i)).toBeInTheDocument());
    const select = screen.getByLabelText(/copy pricing from an existing carrier/i);
    expect(select).toBeInTheDocument();
    // only the other carrier's active base is offered
    expect(screen.getByText('Peel Mutual — Peel base (v2)')).toBeInTheDocument();
    expect(screen.queryByText(/BCAA Insurance — BCAA base/)).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'r9' } });
    fireEvent.click(screen.getByRole('button', { name: /^copy$/i }));
    await waitFor(() => expect(screen.getByText('rule-editor-probe')).toBeInTheDocument());
  });

  it("lists the carrier's existing rules with scope + version", async () => {
    api.get.mockResolvedValue(detail({}));
    rulesApi.listRules.mockImplementation((params: { scope?: string; insurerId?: string }) =>
      params?.insurerId === 'i1'
        ? Promise.resolve([
            ruleSummary({ id: 'r1', name: 'BCAA base' }),
            ruleSummary({ id: 'r2', name: 'BCAA — Novus group', scope: 'SHOP_GROUP', version: 1 }),
          ])
        : Promise.resolve([]),
    );
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });

    await waitFor(() => expect(screen.getByText(/all rules for this carrier/i)).toBeInTheDocument());
    expect(screen.getByText('BCAA — Novus group')).toBeInTheDocument();
    expect(screen.getByText(/shop group · v1/i)).toBeInTheDocument();
  });
});
