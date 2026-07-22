import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../../../test-utils';
import { PricingRuleEditorPage } from './PricingRuleEditorPage';
import { pricingRulesApi } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  pricingRulesApi: {
    meta: vi.fn(),
    getRule: vi.fn(),
    createRule: vi.fn(),
    updateRule: vi.fn(),
    deleteRule: vi.fn(),
    previewRule: vi.fn(),
    listRules: vi.fn(),
  },
}));

const api = pricingRulesApi as unknown as Record<string, ReturnType<typeof vi.fn>>;

const ui = (
  <Routes>
    <Route path="/call-center/admin/pricing-rules/new" element={<PricingRuleEditorPage />} />
  </Routes>
);

describe('PricingRuleEditorPage (create) — query-param prefill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.meta.mockResolvedValue({
      insurers: [{ id: 'ins1', code: 'PEEL', name: 'Peel Mutual' }],
      groups: [],
      shops: [],
      rules: [],
    });
  });

  it('prefills scope + insurer + name from the query string', async () => {
    renderWithProviders(ui, {
      initialEntries: ['/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=ins1'],
    });
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('Peel Mutual — base'));
    expect(api.getRule).not.toHaveBeenCalled();
  });

  it('copyFrom loads the source rule config as the starting values', async () => {
    api.getRule.mockResolvedValue({ config: { glassLaborRate: 65 } });
    renderWithProviders(ui, {
      initialEntries: ['/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=ins1&copyFrom=r9'],
    });
    await waitFor(() => expect(api.getRule).toHaveBeenCalledWith('r9'));
    // the page still renders (config applied, no crash)
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('Peel Mutual — base'));
  });

  it('a bad copyFrom id starts blank instead of failing the editor', async () => {
    api.getRule.mockRejectedValue({ message: 'not found' });
    renderWithProviders(ui, {
      initialEntries: ['/call-center/admin/pricing-rules/new?scope=INSURER&insurerId=ins1&copyFrom=stale'],
    });
    await waitFor(() => expect(api.getRule).toHaveBeenCalledWith('stale'));
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('Peel Mutual — base'));
    expect(screen.queryByText(/failed to load the editor/i)).not.toBeInTheDocument();
  });
});
