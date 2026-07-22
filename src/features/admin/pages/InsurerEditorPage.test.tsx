import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../../../test-utils';
import { InsurerEditorPage } from './InsurerEditorPage';
import { insurersApi, type InsurerDetail } from '../api/pricingRules.api';

// The edit page reads :id via useParams, so it must render under a matching Route.
const editUi = (
  <Routes>
    <Route path="/call-center/admin/insurers/:id" element={<InsurerEditorPage />} />
  </Routes>
);

vi.mock('../api/pricingRules.api', () => ({
  insurersApi: {
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}));

const api = insurersApi as unknown as Record<string, ReturnType<typeof vi.fn>>;

const detail = (over: Partial<InsurerDetail>): InsurerDetail => ({
  id: 'i1', code: 'BCAA', name: 'BCAA Insurance', country: 'CA', active: true,
  ruleCount: 3, claimCount: 4, hasDefaultRule: true, createdAt: '2026-01-01T00:00:00.000Z',
  defaultRule: { id: 'r1', name: 'BCAA base', version: 2, complete: true },
  activeRuleCount: 1, ...over,
});

describe('InsurerEditorPage (new)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.create.mockResolvedValue({ id: 'iNew' });
  });

  it('auto-derives the code from the name, then creates the insurer', async () => {
    renderWithProviders(<InsurerEditorPage />, { initialEntries: ['/call-center/admin/insurers/new'] });

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peel Mutual' } });
    expect(screen.getByLabelText('Code')).toHaveValue('PEEL-MUTUAL');

    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'PEEL-MUTUAL', name: 'Peel Mutual' }),
    );
  });

  it('blocks save until code + name are filled', async () => {
    renderWithProviders(<InsurerEditorPage />, { initialEntries: ['/call-center/admin/insurers/new'] });
    fireEvent.click(screen.getByRole('button', { name: /create insurer/i }));
    await waitFor(() => expect(screen.getByText(/code and name are required/i)).toBeInTheDocument());
    expect(api.create).not.toHaveBeenCalled();
  });
});

describe('InsurerEditorPage (edit)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the default-rule pointer with an Edit-rule link when one exists', async () => {
    api.get.mockResolvedValue(detail({}));
    renderWithProviders(editUi, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText('BCAA base')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /edit rule/i })).toBeInTheDocument();
    expect(screen.queryByText(/no default rule yet/i)).not.toBeInTheDocument();
  });

  it('offers "Create default rule" and warns when none exists', async () => {
    api.get.mockResolvedValue(detail({ hasDefaultRule: false, defaultRule: null, activeRuleCount: 0 }));
    renderWithProviders(editUi, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText(/no default rule yet/i)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /create default rule/i })).toBeInTheDocument();
  });

  it('warns when the default rule is incomplete', async () => {
    api.get.mockResolvedValue(detail({ defaultRule: { id: 'r1', name: 'BCAA base', version: 1, complete: false } }));
    renderWithProviders(editUi, { initialEntries: ['/call-center/admin/insurers/i1'] });
    await waitFor(() => expect(screen.getByText(/this base rule is incomplete/i)).toBeInTheDocument());
  });
});
