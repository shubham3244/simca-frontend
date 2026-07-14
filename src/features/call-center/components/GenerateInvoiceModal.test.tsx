import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { GenerateInvoiceModal } from './GenerateInvoiceModal';
import type { ClaimPart } from '../types/claim-detail.types';

vi.mock('../api/claims.api', () => ({
  claimsApi: {
    getPricingPreview:    vi.fn(),
    listDocuments:        vi.fn(),
    generateInvoice:      vi.fn(),
    downloadWorkOrderPdf: vi.fn(),
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { claimsApi } from '../api/claims.api';
const mockPreview = vi.mocked(claimsApi.getPricingPreview);
const mockList    = vi.mocked(claimsApi.listDocuments);

// Minimal preview shape the modal's open effect reads.
const PREVIEW = { tax: { components: [], total: 0 }, adminFee: 0, adminFeeKind: 'NONE' } as never;

function part(o: Partial<ClaimPart>): ClaimPart {
  return { id: 'p', partNumber: 'X', description: '', quantity: 1, taxable: true, listPrice: 0, shopPrice: 0, carrierPrice: 0, nagsPartId: null, ...o };
}
const GLASS = part({ partNumber: 'FW1', lineType: 'GLASS' });
const CAL   = part({ partNumber: 'CAL-DYNAMIC', lineType: 'CALIBRATION' });

function open(parts: ClaimPart[]) {
  return render(
    <GenerateInvoiceModal isOpen onClose={() => {}} claimIdOrRef="WC-1" parts={parts} onGenerated={() => {}} />,
  );
}

describe('GenerateInvoiceModal — soft-warn gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPreview.mockResolvedValue(PREVIEW);
  });

  it('warns when the invoice doc is missing — but still lets generation proceed (soft-warn)', async () => {
    mockList.mockResolvedValue([]);
    open([GLASS]);
    expect(await screen.findByText(/doesn't have all the documents/i)).toBeInTheDocument();
    expect(screen.getByText(/Shop invoice/)).toBeInTheDocument();
    expect(screen.queryByText(/Calibration report/)).not.toBeInTheDocument();
    // Never blocked — the Generate button is present and enabled.
    expect(screen.getByRole('button', { name: /^generate$/i })).toBeEnabled();
  });

  it('adds the calibration report to the warning when the claim has a calibration line', async () => {
    mockList.mockResolvedValue([]);
    open([GLASS, CAL]);
    expect(await screen.findByText(/doesn't have all the documents/i)).toBeInTheDocument();
    expect(screen.getByText(/Calibration report/)).toBeInTheDocument();
    expect(screen.getByText(/this claim has a calibration line/i)).toBeInTheDocument();
  });

  it('suppresses the warning entirely if the document list fails to load (no false alarm)', async () => {
    mockList.mockRejectedValue(new Error('boom'));
    open([GLASS]);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    // docsLoaded stays false on failure → no banner (and Generate still works).
    expect(screen.queryByText(/doesn't have all the documents/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^generate$/i })).toBeEnabled();
  });

  it('shows no warning once the invoice is uploaded (no calibration needed)', async () => {
    mockList.mockResolvedValue([
      { id: 'd1', name: 'i.pdf', kind: 'INVOICE_ANNEXURE', mimeType: 'application/pdf', sizeBytes: 1, uploadedAt: '2026-06-22T00:00:00.000Z', uploadedBy: null },
    ]);
    open([GLASS]);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByText(/doesn't have all the documents/i)).not.toBeInTheDocument(),
    );
  });

  it('downloads the work-order PDF after a successful generate (previously nothing downloaded)', async () => {
    mockList.mockResolvedValue([]);
    vi.mocked(claimsApi.generateInvoice).mockResolvedValue(
      { invoiceNumber: 'INV-2026-0001', totalSum: 100 } as never,
    );
    vi.mocked(claimsApi.downloadWorkOrderPdf).mockResolvedValue(undefined);
    open([GLASS]);
    await screen.findByRole('button', { name: /^generate$/i });
    fireEvent.click(screen.getByRole('button', { name: /^generate$/i }));
    await waitFor(() =>
      expect(claimsApi.generateInvoice).toHaveBeenCalledWith('WC-1', expect.any(Object)),
    );
    await waitFor(() =>
      expect(claimsApi.downloadWorkOrderPdf).toHaveBeenCalledWith('WC-1'),
    );
  });
});
