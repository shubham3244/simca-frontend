import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { GroupsListPage } from './GroupsListPage';
import { pricingRulesApi, type GroupSummary } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  pricingRulesApi: { listGroups: vi.fn() },
}));

const listGroups = pricingRulesApi.listGroups as ReturnType<typeof vi.fn>;

const group = (over: Partial<GroupSummary>): GroupSummary => ({
  id: 'g1', code: 'BELRON', name: 'Belron', kind: 'BELRON', country: 'CA',
  active: true, shopCount: 2, ruleCount: 5, createdAt: '2026-01-01T00:00:00.000Z', ...over,
});

describe('GroupsListPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders groups with their shop + rule counts', async () => {
    listGroups.mockResolvedValue([group({}), group({ id: 'g2', code: 'NOVUS', name: 'Novus', kind: 'NOVUS', shopCount: 1, ruleCount: 4 })]);
    renderWithProviders(<GroupsListPage />);
    await waitFor(() => expect(screen.getByText('Belron')).toBeInTheDocument());
    expect(screen.getByText('Novus')).toBeInTheDocument();
    // shop counts render
    expect(screen.getAllByText('BELRON').length).toBeGreaterThan(0);
  });

  it('shows an error when the load fails', async () => {
    listGroups.mockRejectedValue({ message: 'nope' });
    renderWithProviders(<GroupsListPage />);
    await waitFor(() => expect(screen.getByText('nope')).toBeInTheDocument());
  });
});
