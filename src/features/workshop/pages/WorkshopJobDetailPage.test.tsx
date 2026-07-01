import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../../../test-utils';
import { WorkshopJobDetailPage } from './WorkshopJobDetailPage';
import { workOrdersApi } from '../api/work-orders.api';
import type { ApiErrorResponse } from '../../../types/api.types';
import type { WorkOrderDetail } from '../types/workshop.types';

vi.mock('../api/work-orders.api', () => ({
  workOrdersApi: {
    findOne: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

const mockDetail: WorkOrderDetail = {
  workOrderNo: 'WO-2024-015',
  carrier: 'Intact Insurance',
  customerName: 'John Smith',
  customerEmail: 'john.smith@example.com',
  customerPhone: '(555) 123-4567',
  vehicleLabel: '2022 Honda Civic',
  date: '2026-05-12',
  status: 'PENDING',
  overallConfidence: {
    vinMatch: 'Verified',
    yearMakeModel: 'Exact Match',
    oemSpec: 'Certified',
    percent: 96,
  },
  partMatchConfidence: {
    vinMatch: 'Verified',
    yearMakeModel: 'Exact Match',
    oemSpec: 'Certified',
    percent: 91,
  },
  customer: {
    fullName: 'John Smith',
    email: 'john.smith@example.com',
    phone: '(555) 123-4567',
  },
  vehicle: {
    label: '2022 Honda Civic',
    vin: '1HGFC2F59NA000001',
    licensePlate: 'ABC 123',
  },
  workDetails: {
    damageDescription: 'Chip in lower driver-side of windshield spread into a crack.',
    requiredService: 'Windshield Replacement',
  },
  recommendedParts: [
    {
      partNumber: 'DW02345GTYN',
      description: 'OEM Windshield — Acoustic, HUD',
      price: 412.5,
      tag: 'recommended',
    },
    {
      partNumber: 'FW04567',
      description: 'Aftermarket Windshield — Acoustic',
      price: 289.0,
      tag: 'alternative',
    },
  ],
  pendingCsrAudit: false,
  parts: [
    {
      partNumber: 'DW02345GTYN',
      description: 'OEM Windshield — Acoustic, HUD',
      taxable: true,
      listPrice: 412.5,
      shopPrice: 330.0,
      carrierPrice: 350.0,
      lineType: 'GLASS',
    },
  ],
  labour: [
    { label: 'Glass Replacement Labour', amount: 120.0 },
  ],
  totalEstimate: 470.0,
  invoice: null,
  calibrationLabel: null,
};

beforeEach(() => {
  vi.mocked(workOrdersApi.findOne).mockImplementation((idOrNo: string) => {
    if (idOrNo === 'WO-2024-015') {
      return Promise.resolve(mockDetail);
    }
    const notFound: ApiErrorResponse = {
      statusCode: 404,
      error: 'Not Found',
      message: `We couldn’t find a job for ${idOrNo}.`,
    };
    return Promise.reject(notFound);
  });
  vi.mocked(workOrdersApi.updateStatus).mockResolvedValue(mockDetail);
});

function renderDetail(workOrderNo: string) {
  return renderWithProviders(
    <Routes>
      <Route
        path="/workshop/work-orders/:workOrderNo"
        element={<WorkshopJobDetailPage />}
      />
    </Routes>,
    { initialEntries: [`/workshop/work-orders/${workOrderNo}`] },
  );
}

describe('WorkshopJobDetailPage', () => {
  it('renders the job header with the work order number', async () => {
    renderDetail('WO-2024-015');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'WO-2024-015' }),
    ).toBeInTheDocument();
  });

  it('masks customer email and phone (no reveal toggle)', async () => {
    renderDetail('WO-2024-015');

    // Masked forms are shown (also proves the data has loaded)
    expect(await screen.findByText('j***@example.com')).toBeInTheDocument();
    expect(screen.getByText(/\(555\) \*\*\*-4567/)).toBeInTheDocument();

    // Real email/phone should never be visible
    expect(screen.queryByText('john.smith@example.com')).not.toBeInTheDocument();
    expect(screen.queryByText('(555) 123-4567')).not.toBeInTheDocument();
  });

  it('shows Start Work button for PENDING jobs and confirms before transitioning', async () => {
    const user = userEvent.setup();
    renderDetail('WO-2024-015');

    const startBtn = await screen.findByRole('button', { name: /start work/i });
    await user.click(startBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/start this job\?/i)).toBeInTheDocument();
  });

  it('switches to Parts & Invoice tab', async () => {
    const user = userEvent.setup();
    renderDetail('WO-2024-015');

    await user.click(await screen.findByRole('tab', { name: /parts & invoice/i }));

    expect(
      screen.getByRole('heading', { name: /parts list/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /labour & pricing breakdown/i }),
    ).toBeInTheDocument();
  });

  it('shows a not-found message for unknown work orders', async () => {
    renderDetail('WO-MISSING-999');
    expect(
      await screen.findByRole('heading', { name: /work order not found/i }),
    ).toBeInTheDocument();
  });
});
