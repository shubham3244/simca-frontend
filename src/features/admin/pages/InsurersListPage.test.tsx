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
  defaultRule: { id: 'r1', name: 'BCAA base', version: 2, complete: true },
  carrierNumber: '8096394', phone: null, billingEmail: null, contactName: null,
  contactPhone: null, address1: null, address2: null, city: null,
  province: 'BC', postalCode: null, note: null,
  createdAt: '2026-01-01T00:00:00.000Z', ...over,
});

describe('InsurersListPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows WHICH rule prices each carrier — name+version, Incomplete, or None', async () => {
    list.mockResolvedValue([
      insurer({}),
      insurer({ id: 'i2', code: 'PEEL', name: 'Peel Mutual', hasDefaultRule: false, defaultRule: null }),
      insurer({
        id: 'i3', code: 'DEMO', name: 'demo',
        defaultRule: { id: 'r9', name: 'demo base', version: 1, complete: false },
      }),
    ]);
    renderWithProviders(<InsurersListPage />);
    await waitFor(() => expect(screen.getByText('BCAA base')).toBeInTheDocument());
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.getByText(/none — claims can't price/i)).toBeInTheDocument();
    expect(screen.getByText('Incomplete')).toBeInTheDocument();
  });

  it('shows carrier number and region columns', async () => {
    list.mockResolvedValue([insurer({})]);
    renderWithProviders(<InsurersListPage />);
    await waitFor(() => expect(screen.getByText('8096394')).toBeInTheDocument());
    expect(screen.getByText('BC, CA')).toBeInTheDocument();
  });

  it('shows an error when the load fails', async () => {
    list.mockRejectedValue({ message: 'nope' });
    renderWithProviders(<InsurersListPage />);
    await waitFor(() => expect(screen.getByText('nope')).toBeInTheDocument());
  });
});
