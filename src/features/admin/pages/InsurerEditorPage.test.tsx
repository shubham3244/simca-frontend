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
    setDefaultRule: vi.fn(),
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
  activeRuleCount: 1,
  carrierNumber: null, phone: null, billingEmail: null, contactName: null,
  contactPhone: null, address1: null, address2: null, city: null,
  province: null, postalCode: null, note: null, ...over,
});

const ruleSummary = (over: Partial<PricingRuleSummary>): PricingRuleSummary => ({
  id: 'r1', scope: 'INSURER', name: 'BCAA base', version: 2, active: true, country: 'CA',
  insurer: { id: 'iOther', code: 'PEEL', name: 'Peel Mutual' }, group: null, shop: null,
  parentId: null, parent: null, updatedAt: '2026-01-01T00:00:00.000Z', ...over,
});

// The edit page reads :id via useParams, so it must render under a matching
// Route. The probe routes let tests assert navigation targets.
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

  it('auto-derives the code, sends contact fields, then lands on the insurer editor', async () => {
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/new'] });

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peel Mutual' } });
    expect(screen.getByLabelText('Code')).toHaveValue('PEEL-MUTUAL');
    fireEvent.change(screen.getByLabelText(/carrier number/i), { target: { value: '8096012' } });
    fireEvent.change(screen.getByLabelText('Billing email'), { target: { value: 'billing@peel.ca' } });

    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'PEEL-MUTUAL', name: 'Peel Mutual',
        carrierNumber: '8096012', billingEmail: 'billing@peel.ca',
      }),
    );
    // Landed on the editor for the new insurer — the assign step is visible.
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('iNew'));
    await waitFor(() => expect(screen.getByText(/no default rule yet/i)).toBeInTheDocument());
    // /new and /:id share the component instance across the navigate — saving
    // must be reset or this button spins forever (regression from manual test).
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled();
  });

  it('picking a default rule on the create form assigns it right after create', async () => {
    rulesApi.listRules.mockResolvedValue([
      ruleSummary({ id: 'rPeel', name: 'Peel base' }),
    ]);
    api.setDefaultRule.mockResolvedValue(detail({ id: 'iNew' }));
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/new'] });

    await waitFor(() => expect(screen.getByLabelText(/how should this carrier get its pricing/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peel Mutual' } });
    fireEvent.change(screen.getByLabelText(/how should this carrier get its pricing/i), { target: { value: 'rPeel' } });
    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.setDefaultRule).toHaveBeenCalledWith('iNew', 'rPeel'));
  });

  it('"create a new rule from scratch" goes straight to the rule editor after create', async () => {
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/new'] });

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peel Mutual' } });
    fireEvent.change(screen.getByLabelText(/how should this carrier get its pricing/i), { target: { value: '__NEW__' } });
    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('rule-editor-probe')).toBeInTheDocument());
    expect(api.setDefaultRule).not.toHaveBeenCalled();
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

  it('warns when the default rule is incomplete', async () => {
    api.get.mockResolvedValue(detail({ defaultRule: { id: 'r1', name: 'BCAA base', version: 1, complete: false } }));
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText(/this base rule is incomplete/i)).toBeInTheDocument());
  });

  it('populates contact fields from the detail and clears with null on save', async () => {
    api.get.mockResolvedValue(detail({ billingEmail: 'old@bcaa.ca', city: 'Burnaby' }));
    api.update.mockResolvedValue(detail({}));
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });

    await waitFor(() => expect(screen.getByLabelText('Billing email')).toHaveValue('old@bcaa.ca'));
    fireEvent.change(screen.getByLabelText('Billing email'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith('i1',
      expect.objectContaining({ billingEmail: null, city: 'Burnaby' }),
    );
  });

  it('assigns a rule as the default (Akash flow) and refreshes the detail', async () => {
    api.get.mockResolvedValue(detail({ hasDefaultRule: false, defaultRule: null, activeRuleCount: 0 }));
    api.setDefaultRule.mockResolvedValue(detail({
      defaultRule: { id: 'rNew', name: 'BCAA Insurance — default', version: 1, complete: true },
    }));
    rulesApi.listRules.mockImplementation((params: { scope?: string; insurerId?: string }) =>
      params?.scope === 'INSURER'
        ? Promise.resolve([
            ruleSummary({ id: 'rPeel', name: 'Peel base' }),                     // other carrier — offered under "Copy from"
            ruleSummary({ id: 'rChild', name: 'Peel child', parentId: 'rPeel' }), // child — NOT offered
          ])
        : Promise.resolve([]),
    );
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });

    await waitFor(() => expect(screen.getByText(/no default rule yet/i)).toBeInTheDocument());
    const select = screen.getByLabelText(/assign a price rule/i);
    // carrier prefix + name + version + updated date (differentiates same names)
    expect(screen.getByText(/Peel Mutual — Peel base \(v2 · \d{2}\/\d{2}\/\d{4}\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Peel child/)).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'rPeel' } });
    fireEvent.click(screen.getByRole('button', { name: /^assign$/i }));

    await waitFor(() => expect(api.setDefaultRule).toHaveBeenCalledWith('i1', 'rPeel'));
    await waitFor(() => expect(screen.getByText('BCAA Insurance — default')).toBeInTheDocument());
  });

  it('preselects the assigned default in the dropdown and disables Assign until changed', async () => {
    api.get.mockResolvedValue(detail({})); // default = r1
    rulesApi.listRules.mockImplementation((params: { scope?: string; insurerId?: string }) =>
      params?.scope === 'INSURER'
        ? Promise.resolve([
            ruleSummary({ id: 'r1', name: 'BCAA base', insurer: { id: 'i1', code: 'BCAA', name: 'BCAA Insurance' } }), // own base = the default
            ruleSummary({ id: 'rPeel', name: 'Peel base' }),
          ])
        : Promise.resolve([]),
    );
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });

    await waitFor(() => expect(screen.getByLabelText(/assign a different rule/i)).toHaveValue('r1'));
    // selection == current default → nothing to assign
    expect(screen.getByRole('button', { name: /^assign$/i })).toBeDisabled();
    // switching to another rule re-enables it
    fireEvent.change(screen.getByLabelText(/assign a different rule/i), { target: { value: 'rPeel' } });
    expect(screen.getByRole('button', { name: /^assign$/i })).toBeEnabled();
  });

  it("lists the carrier's existing rules with scope + version", async () => {
    api.get.mockResolvedValue(detail({}));
    rulesApi.listRules.mockImplementation((params: { scope?: string; insurerId?: string }) =>
      params?.insurerId === 'i1'
        ? Promise.resolve([
            ruleSummary({ id: 'r1', name: 'BCAA base', insurer: { id: 'i1', code: 'BCAA', name: 'BCAA Insurance' } }),
            ruleSummary({ id: 'r2', name: 'BCAA — Novus group', scope: 'SHOP_GROUP', version: 1, insurer: { id: 'i1', code: 'BCAA', name: 'BCAA Insurance' } }),
          ])
        : Promise.resolve([]),
    );
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });

    await waitFor(() => expect(screen.getByText(/all rules for this carrier/i)).toBeInTheDocument());
    expect(screen.getByText('BCAA — Novus group')).toBeInTheDocument();
    // Akash's vocabulary: base vs exception
    expect(screen.getByText(/exception — shop group · v1/i)).toBeInTheDocument();
    expect(screen.getByText(/base — all shops · v2/i)).toBeInTheDocument();
  });

  it('always offers "create a new rule" — even when a default exists (quarterly update flow)', async () => {
    api.get.mockResolvedValue(detail({})); // default rule PRESENT
    renderWithProviders(ui, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText('BCAA base')).toBeInTheDocument());

    const btn = screen.getByRole('button', { name: /create a new rule for this carrier/i });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByText('rule-editor-probe')).toBeInTheDocument());
  });
});
