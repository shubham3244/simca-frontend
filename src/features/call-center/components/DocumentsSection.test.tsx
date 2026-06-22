import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
const mockList = vi.mocked(claimsApi.listDocuments);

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

  it('shows "Calibration report — Required" ONLY when a non-CAL-NONE calibration line exists', async () => {
    renderSection({ claimIdOrRef: 'WC-1', isClaimSaved: true, parts: [GLASS, CAL] });
    expect(await screen.findByText('Calibration report')).toBeInTheDocument();
    expect(screen.getByText(/needed to complete this claim/i)).toBeInTheDocument();
  });

  it('does NOT list a calibration row when the claim has no calibration line', async () => {
    renderSection({ claimIdOrRef: 'WC-2', isClaimSaved: true, parts: [GLASS] });
    // invoice row always present; calibration row absent
    expect(await screen.findByText('Shop invoice')).toBeInTheDocument();
    expect(screen.queryByText('Calibration report')).not.toBeInTheDocument();
  });

  it('treats a CAL-NONE opt-out line as NOT requiring a calibration report', async () => {
    renderSection({ claimIdOrRef: 'WC-3', isClaimSaved: true, parts: [GLASS, CAL_NONE] });
    expect(await screen.findByText('Shop invoice')).toBeInTheDocument();
    expect(screen.queryByText('Calibration report')).not.toBeInTheDocument();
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
