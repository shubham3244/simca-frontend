import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { GroupEditorPage } from './GroupEditorPage';
import { pricingRulesApi, type ShopRef } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  pricingRulesApi: {
    listAllShops: vi.fn(),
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

  it('blocks save until code + name are filled', async () => {
    renderWithProviders(<GroupEditorPage />, { initialEntries: ['/call-center/admin/groups/new'] });
    await waitFor(() => expect(screen.getByText('Alpha Glass')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /create group/i }));
    await waitFor(() => expect(screen.getByText(/code and name are required/i)).toBeInTheDocument());
    expect(api.createGroup).not.toHaveBeenCalled();
  });
});
