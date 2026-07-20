import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { GroupEditorPage } from './GroupEditorPage';
import { pricingRulesApi, type ShopRef } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  pricingRulesApi: {
    listAllShops: vi.fn(),
    listGroups: vi.fn(),
    getGroup: vi.fn(),
    createGroup: vi.fn(),
    updateGroup: vi.fn(),
    setGroupShops: vi.fn(),
    deleteGroup: vi.fn(),
  },
}));

const api = pricingRulesApi as unknown as Record<string, ReturnType<typeof vi.fn>>;

const shops: ShopRef[] = [
  { id: 's1', code: 'ALPHA', name: 'Alpha Glass', groupId: null },
  { id: 's2', code: 'BETA', name: 'Beta Glass', groupId: null },
];

describe('GroupEditorPage (new)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listAllShops.mockResolvedValue(shops);
    api.listGroups.mockResolvedValue([]);
    api.createGroup.mockResolvedValue({ id: 'gNew' });
    api.setGroupShops.mockResolvedValue({});
  });

  it('creates a group, then saves the selected shop membership', async () => {
    renderWithProviders(<GroupEditorPage />, { initialEntries: ['/call-center/admin/groups/new'] });

    await waitFor(() => expect(screen.getByText('Alpha Glass')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'FAV' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My Favorites' } });

    // sorted by name → Alpha is the first checkbox; select it
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByRole('button', { name: /create group/i }));

    await waitFor(() => expect(api.createGroup).toHaveBeenCalledTimes(1));
    expect(api.createGroup).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'FAV', name: 'My Favorites', kind: 'ISP' }),
    );
    expect(api.setGroupShops).toHaveBeenCalledWith('gNew', ['s1']);
  });

  it('auto-derives the code from the name until the admin edits the code', async () => {
    renderWithProviders(<GroupEditorPage />, { initialEntries: ['/call-center/admin/groups/new'] });
    await waitFor(() => expect(screen.getByText('Alpha Glass')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Novus British Columbia' } });
    expect(screen.getByLabelText('Code')).toHaveValue('NOVUS-BRITISH-COLUMBIA');

    // once the admin types their own code, it stops following the name
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NOVUS-BC' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Novus BC West' } });
    expect(screen.getByLabelText('Code')).toHaveValue('NOVUS-BC');
  });

  it('filters the member-shop list by the search box', async () => {
    renderWithProviders(<GroupEditorPage />, { initialEntries: ['/call-center/admin/groups/new'] });
    await waitFor(() => expect(screen.getByText('Alpha Glass')).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText(/search shops/i), { target: { value: 'beta' } });
    expect(screen.queryByText('Alpha Glass')).not.toBeInTheDocument();
    expect(screen.getByText('Beta Glass')).toBeInTheDocument();
  });

  it('shows which group a shop already belongs to, by name', async () => {
    api.listAllShops.mockResolvedValue([
      ...shops,
      { id: 's3', code: 'GAMMA', name: 'Gamma Glass', groupId: 'g-x' },
    ]);
    api.listGroups.mockResolvedValue([
      { id: 'g-x', code: 'BELRON', name: 'Belron', kind: 'BELRON', country: 'CA', active: true, shopCount: 1, ruleCount: 0, createdAt: '2026-01-01' },
    ]);
    renderWithProviders(<GroupEditorPage />, { initialEntries: ['/call-center/admin/groups/new'] });
    await waitFor(() => expect(screen.getByText('Gamma Glass')).toBeInTheDocument());
    expect(screen.getByText('in Belron')).toBeInTheDocument();
  });

  it('blocks save until code + name are filled', async () => {
    renderWithProviders(<GroupEditorPage />, { initialEntries: ['/call-center/admin/groups/new'] });
    await waitFor(() => expect(screen.getByText('Alpha Glass')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /create group/i }));
    await waitFor(() => expect(screen.getByText(/code and name are required/i)).toBeInTheDocument());
    expect(api.createGroup).not.toHaveBeenCalled();
  });
});
