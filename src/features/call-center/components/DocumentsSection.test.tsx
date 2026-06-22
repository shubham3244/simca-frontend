import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DocumentsSection } from './DocumentsSection';
import { ConfirmProvider } from '../../../components/ui/ConfirmDialog';
import type { ClaimPart } from '../types/claim-detail.types';

// Keep the real CLAIM_DOCUMENT_KINDS (used at runtime by the type menu); stub
// only the network surface.
vi.mock('../api/claims.api', async () => {
  const actual = await vi.importActual<typeof import('../api/claims.api')>('../api/claims.api');
  return {
    ...actual,
    claimsApi: {
      listDocuments:  vi.fn(),
      uploadDocument: vi.fn(),
      deleteDocument: vi.fn(),
      downloadDocument: vi.fn(),
    },
  };
});
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { claimsApi, type ClaimDocument } from '../api/claims.api';
const mockList   = vi.mocked(claimsApi.listDocuments);
const mockUpload = vi.mocked(claimsApi.uploadDocument);

function part(overrides: Partial<ClaimPart>): ClaimPart {
  return {
    id: 'p', partNumber: 'X', description: '', quantity: 1, taxable: true,
    listPrice: 0, shopPrice: 0, carrierPrice: 0, nagsPartId: null,
    ...overrides,
  };
}
const GLASS    = part({ id: 'g', partNumber: 'FW04260', lineType: 'GLASS' });
const CAL      = part({ id: 'c', partNumber: 'CAL-DYNAMIC', lineType: 'CALIBRATION' });
const CAL_NONE = part({ id: 'n', partNumber: 'CAL-NONE', lineType: 'CALIBRATION' });

function renderSection(props: { claimIdOrRef: string | null; isClaimSaved: boolean; parts: ClaimPart[] }) {
  return render(<ConfirmProvider><DocumentsSection {...props} /></ConfirmProvider>);
}

describe('DocumentsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue([]);
  });

  it('gates on an unsaved claim — prompts to save and never calls the API', () => {
    renderSection({ claimIdOrRef: null, isClaimSaved: false, parts: [] });
    expect(screen.getByText(/save the claim first/i)).toBeInTheDocument();
    expect(mockList).not.toHaveBeenCalled();
  });

  it('lists documents for a saved claim on mount', async () => {
    renderSection({ claimIdOrRef: 'WC-1', isClaimSaved: true, parts: [GLASS] });
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-1'));
  });

  // "Calibration report" also appears as an always-present upload TILE, so the
  // checklist row is identified by its unique "ADAS · Required" chip instead.
  it('shows the calibration checklist row ONLY when a non-CAL-NONE calibration line exists', async () => {
    renderSection({ claimIdOrRef: 'WC-1', isClaimSaved: true, parts: [GLASS, CAL] });
    expect(await screen.findByText('ADAS · Required')).toBeInTheDocument();
    expect(screen.getByText(/needed to complete this claim/i)).toBeInTheDocument();
  });

  it('does NOT show the calibration checklist row when the claim has no calibration line', async () => {
    renderSection({ claimIdOrRef: 'WC-2', isClaimSaved: true, parts: [GLASS] });
    // invoice row always present; calibration checklist row absent
    expect(await screen.findByText('Shop invoice')).toBeInTheDocument();
    expect(screen.queryByText('ADAS · Required')).not.toBeInTheDocument();
  });

  it('treats a CAL-NONE opt-out line as NOT requiring a calibration report', async () => {
    renderSection({ claimIdOrRef: 'WC-3', isClaimSaved: true, parts: [GLASS, CAL_NONE] });
    expect(await screen.findByText('Shop invoice')).toBeInTheDocument();
    expect(screen.queryByText('ADAS · Required')).not.toBeInTheDocument();
  });

  it('lets the CSR retry a failed upload with the same kind — no re-stage', async () => {
    const user = userEvent.setup();
    renderSection({ claimIdOrRef: 'WC-9', isClaimSaved: true, parts: [GLASS] });
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-9'));

    // Stage a file via the (hidden) input, then tag it — first POST fails.
    const file = new File(['x'], 'shop_invoice.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Upload claim document'), file);
    mockUpload.mockRejectedValueOnce(new Error('Network error during upload'));
    await user.click(screen.getByRole('button', { name: /pick type to save/i }));
    await user.click(screen.getByRole('menuitem', { name: /invoice \/ annexure/i }));

    // Error row + a Retry affordance (NOT a dead-end).
    expect(await screen.findByText(/network error during upload/i)).toBeInTheDocument();
    const retry = await screen.findByRole('button', { name: /retry/i });

    // Retry re-POSTs with the SAME kind and the list refreshes to the saved row.
    const saved: ClaimDocument = {
      id: 'd9', name: 'shop_invoice.pdf', kind: 'INVOICE_ANNEXURE',
      mimeType: 'application/pdf', sizeBytes: 1, uploadedAt: '2026-06-22T09:00:00.000Z', uploadedBy: null,
    };
    mockUpload.mockResolvedValueOnce(saved);
    mockList.mockResolvedValueOnce([saved]);
    await user.click(retry);

    await waitFor(() =>
      expect(mockUpload).toHaveBeenLastCalledWith('WC-9', file, 'INVOICE_ANNEXURE', expect.any(Function), expect.anything()),
    );
    expect(await screen.findByText('shop_invoice.pdf')).toBeInTheDocument();
  });

  it('pre-pick: choosing a type tile then a file uploads directly with that kind (no staged step)', async () => {
    const user = userEvent.setup();
    const saved: ClaimDocument = {
      id: 'd7', name: 'inv.pdf', kind: 'INVOICE_ANNEXURE',
      mimeType: 'application/pdf', sizeBytes: 1, uploadedAt: '2026-06-22T09:00:00.000Z', uploadedBy: null,
    };
    renderSection({ claimIdOrRef: 'WC-7', isClaimSaved: true, parts: [GLASS] });
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-7'));

    // Pick the type FIRST (tile), then choose the file → uploads directly.
    mockUpload.mockResolvedValueOnce(saved);
    mockList.mockResolvedValueOnce([saved]);
    await user.click(screen.getByRole('button', { name: /invoice \/ annexure/i }));
    const file = new File(['x'], 'inv.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Upload claim document'), file);

    await waitFor(() =>
      expect(mockUpload).toHaveBeenCalledWith('WC-7', file, 'INVOICE_ANNEXURE', expect.any(Function), expect.anything()),
    );
    // Pre-pick means no "pick a type to save" staged step.
    expect(screen.queryByRole('button', { name: /pick type to save/i })).not.toBeInTheDocument();
    expect(await screen.findByText('inv.pdf')).toBeInTheDocument();
  });

  it('hides the checklist once the invoice is uploaded (no calibration needed) and shows the uploader name', async () => {
    const doc: ClaimDocument = {
      id: 'd1', name: 'invoice.pdf', kind: 'INVOICE_ANNEXURE',
      mimeType: 'application/pdf', sizeBytes: 438272,
      uploadedAt: '2026-06-22T09:14:00.000Z', uploadedBy: { id: 'u1', name: 'Sarah J.' },
    };
    mockList.mockResolvedValueOnce([doc]);
    renderSection({ claimIdOrRef: 'WC-4', isClaimSaved: true, parts: [GLASS] });
    expect(await screen.findByText('invoice.pdf')).toBeInTheDocument();
    expect(screen.getByText('Sarah J.')).toBeInTheDocument();
    expect(screen.queryByText(/needed to complete this claim/i)).not.toBeInTheDocument();
  });
});
