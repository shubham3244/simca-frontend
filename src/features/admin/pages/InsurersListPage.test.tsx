import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { InsurersListPage } from './InsurersListPage';
import { insurersApi, type InsurerSummary } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  insurersApi: { list: vi.fn() },
}));

const list = insurersApi.list as ReturnType<typeof vi.fn>;

const insurer = (over: Partial<InsurerSummary>): InsurerSummary => ({
  id: 'i1', code: 'BCAA', name: 'BCAA Insurance', country: 'CA',
  active: true, ruleCount: 3, claimCount: 4, hasDefaultRule: true,
  createdAt: '2026-01-01T00:00:00.000Z', ...over,
});

describe('InsurersListPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders insurers with rule/claim counts and the default-rule state', async () => {
    list.mockResolvedValue([
      insurer({}),
      insurer({ id: 'i2', code: 'PEEL', name: 'Peel Mutual', hasDefaultRule: false }),
    ]);
    renderWithProviders(<InsurersListPage />);
    await waitFor(() => expect(screen.getByText('BCAA Insurance')).toBeInTheDocument());
    expect(screen.getByText('Peel Mutual')).toBeInTheDocument();
    // one insurer has a default rule (Set), one doesn't (Not set)
    expect(screen.getByText('Set')).toBeInTheDocument();
    expect(screen.getByText('Not set')).toBeInTheDocument();
  });

  it('shows an error when the load fails', async () => {
    list.mockRejectedValue({ message: 'nope' });
    renderWithProviders(<InsurersListPage />);
    await waitFor(() => expect(screen.getByText('nope')).toBeInTheDocument());
  });
});
