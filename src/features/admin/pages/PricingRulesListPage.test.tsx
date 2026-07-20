import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { PricingRulesListPage } from './PricingRulesListPage';
import { pricingRulesApi, type PricingRuleSummary, type GroupSummary } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  pricingRulesApi: { listRules: vi.fn(), listGroups: vi.fn() },
}));

const listRules = pricingRulesApi.listRules as ReturnType<typeof vi.fn>;
const listGroups = pricingRulesApi.listGroups as ReturnType<typeof vi.fn>;

const rule = (over: Partial<PricingRuleSummary>): PricingRuleSummary => ({
  id: 'r1', scope: 'INSURER', name: 'BCAA default', version: 1, active: true,
  country: 'CA', insurer: { id: 'i1', code: 'BCAA', name: 'BCAA' }, group: null, shop: null,
  parentId: null, parent: null,
  updatedAt: '2026-07-01T00:00:00.000Z', ...over,
});

const belron: GroupSummary = {
  id: 'g1', code: 'BELRON', name: 'Belron', kind: 'BELRON', country: 'CA',
  active: true, shopCount: 2, ruleCount: 5, createdAt: '2026-01-01T00:00:00.000Z',
};

describe('PricingRulesListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listGroups.mockResolvedValue([belron]);
  });

  it('renders rules, the group summary strip, and the applies-to column', async () => {
    listRules.mockResolvedValue([
      rule({ id: 'r1', scope: 'INSURER', name: 'BCAA default' }),
      rule({ id: 'r2', scope: 'SHOP_GROUP', name: 'BCAA x Belron', group: { id: 'g1', code: 'BELRON', name: 'Belron' } }),
    ]);

    renderWithProviders(<PricingRulesListPage />);

    await waitFor(() => expect(screen.getByText('BCAA default')).toBeInTheDocument());
    expect(screen.getByText('BCAA x Belron')).toBeInTheDocument();
    // group strip
    expect(screen.getByText('Belron')).toBeInTheDocument();
    expect(screen.getByText(/2 shops · 5 rules/)).toBeInTheDocument();
    // applies-to renders the group code
    expect(screen.getByText(/group:BELRON/)).toBeInTheDocument();
  });

  it('shows a visible Edit action on every row (discoverable affordance)', async () => {
    listRules.mockResolvedValue([rule({}), rule({ id: 'r2', name: 'Second' })]);
    renderWithProviders(<PricingRulesListPage />);
    await waitFor(() => expect(screen.getByText('BCAA default')).toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: /edit/i })).toHaveLength(2);
  });

  it('filters the table by scope', async () => {
    listRules.mockResolvedValue([
      rule({ id: 'r1', scope: 'INSURER', name: 'BCAA default' }),
      rule({ id: 'r2', scope: 'SHOP_GROUP', name: 'BCAA x Belron', group: { id: 'g1', code: 'BELRON', name: 'Belron' } }),
    ]);

    renderWithProviders(<PricingRulesListPage />);
    await waitFor(() => expect(screen.getByText('BCAA default')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/filter by scope/i), { target: { value: 'SHOP_GROUP' } });

    expect(screen.queryByText('BCAA default')).not.toBeInTheDocument();
    expect(screen.getByText('BCAA x Belron')).toBeInTheDocument();
  });

  it('shows an error message when the load fails', async () => {
    listRules.mockRejectedValue({ message: 'boom' });
    renderWithProviders(<PricingRulesListPage />);
    await waitFor(() => expect(screen.getByText('boom')).toBeInTheDocument());
  });
});
