import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { BatchDetailPage } from './BatchDetailPage';
import { batchesApi } from '../api/batches.api';

// The admin fee is taxed at GST only (5%), stored separately from the province
// taxAmount. The batch row must show it or the columns won't reconcile to the
// total: preTax(291) + tax(35.88) + adminTax(0.75) − deductible(0) = 327.63.
vi.mock('../api/batches.api', () => ({
  batchesApi: { getBatch: vi.fn() },
}));

const row = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 'i1', controlNo: 'BCAA-1', customerName: 'Jane Doe', vehicle: '2022 Honda Civic',
  invoiceNumber: 'INV-1', invoiceDate: '2026-07-16',
  preTaxAmount: 291, taxAmount: 35.88, shopAdminFee: 15, shopAdminTax: 0.75,
  deductible: 0, totalSum: 327.63, exportedAt: null,
  ...over,
});

describe('BatchDetailPage — admin tax column', () => {
  it('shows the Admin Tax column so the row reconciles to the total', async () => {
    (batchesApi.getBatch as ReturnType<typeof vi.fn>).mockResolvedValue([row()]);
    renderWithProviders(<BatchDetailPage />);

    expect(await screen.findByText('Admin Tax')).toBeInTheDocument(); // column header
    expect(screen.getByText('$0.75')).toBeInTheDocument();            // admin GST cell (unique)
    // total ($327.63) shows in both the header summary and the row — reconciles:
    expect(screen.getAllByText('$327.63').length).toBeGreaterThanOrEqual(1);
  });
});
