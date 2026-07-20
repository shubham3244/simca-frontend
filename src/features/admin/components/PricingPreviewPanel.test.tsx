import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PricingPreviewPanel } from './PricingPreviewPanel';
import { pricingRulesApi } from '../api/pricingRules.api';

vi.mock('../api/pricingRules.api', () => ({
  pricingRulesApi: { meta: vi.fn(), previewRule: vi.fn() },
}));

const api = pricingRulesApi as unknown as Record<string, ReturnType<typeof vi.fn>>;

describe('PricingPreviewPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.meta.mockResolvedValue({
      insurers: [{ id: 'ins1', code: 'BCAA', name: 'BCAA' }],
      shops: [
        { id: 'sA', code: 'AAA', name: 'Shop A' },
        { id: 'sB', code: 'BBB', name: 'Shop B' },
      ],
      groups: [],
      rules: [],
    });
    api.previewRule.mockImplementation((shopId: string) =>
      Promise.resolve(
        shopId === 'sA'
          ? {
              shop: { id: 'sA', code: 'AAA', name: 'Shop A' }, group: null,
              rule: { id: 'r1', version: 1, name: 'BCAA base' },
              config: { glassDiscountPct: { foreignWindshield: 8 }, adminFees: { carrier: 25 } },
            }
          : {
              shop: { id: 'sB', code: 'BBB', name: 'Shop B' }, group: { id: 'g1', name: 'Belron' },
              rule: { id: 'r2', version: 1, name: 'BCAA x Belron' },
              config: { glassDiscountPct: { foreignWindshield: 20 }, adminFees: { carrier: 37 } },
            },
      ),
    );
  });

  it('compares two shops and shows the differing resolved values', async () => {
    render(<PricingPreviewPanel />);
    // collapsed by default → no meta call yet
    expect(api.meta).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /preview & compare/i }));
    await waitFor(() => expect(screen.getByLabelText('Shop A')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Carrier'), { target: { value: 'ins1' } });
    fireEvent.change(screen.getByLabelText('Shop A'), { target: { value: 'sA' } });
    fireEvent.change(screen.getByLabelText('Shop B'), { target: { value: 'sB' } });

    // both shops' resolved foreign-windshield discounts render, and B names its group
    await waitFor(() => expect(screen.getByText('8%')).toBeInTheDocument());
    expect(screen.getByText('20%')).toBeInTheDocument();
    // shop B resolves the group child rule (proves the group effect is shown)
    expect(screen.getByText('BCAA x Belron')).toBeInTheDocument();
  });
});
