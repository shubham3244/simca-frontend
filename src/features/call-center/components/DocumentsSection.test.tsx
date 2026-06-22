import { StrictMode } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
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

import { toast } from 'sonner';
import { claimsApi, type ClaimDocument } from '../api/claims.api';
const mockList   = vi.mocked(claimsApi.listDocuments);
const mockUpload = vi.mocked(claimsApi.uploadDocument);
const mockDelete = vi.mocked(claimsApi.deleteDocument);
const toastError = vi.mocked(toast.error);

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

  // The oversize→"Choose a smaller file" recovery must keep WHICHEVER tile type
  // was picked — invoice, calibration, photo, or other.
  it.each([
    ['Invoice / annexure', 'INVOICE_ANNEXURE'],
    ['Calibration report', 'CALIBRATION_REPORT'],
    ['Photo',              'PHOTO'],
    ['Other',              'OTHER'],
  ] as const)(
    'error → "Choose a smaller file" keeps the "%s" type (no staged step, no Retry on a too-big file)',
    async (tileName, kind) => {
      const user = userEvent.setup();
      // Photo is restricted to images, so use a type-appropriate extension.
      const ext  = kind === 'PHOTO' ? 'jpg' : 'pdf';
      const mime = kind === 'PHOTO' ? 'image/jpeg' : 'application/pdf';
      renderSection({ claimIdOrRef: 'WC-8', isClaimSaved: true, parts: [GLASS] });
      await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-8'));

      // Pre-pick the type, then choose a >10 MB file → rejected (no Retry).
      await user.click(screen.getByRole('button', { name: new RegExp(tileName, 'i') }));
      const big = new File([new ArrayBuffer(11 * 1024 * 1024)], `big.${ext}`, { type: mime });
      await user.upload(screen.getByLabelText('Upload claim document'), big);
      expect(await screen.findByText(/over the 10 MB limit/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();

      // "Choose a smaller file" → the replacement keeps the SAME type (no staged step).
      const saved: ClaimDocument = {
        id: 'd8', name: `small.${ext}`, kind,
        mimeType: mime, sizeBytes: 1, uploadedAt: '2026-06-22T00:00:00.000Z', uploadedBy: null,
      };
      mockUpload.mockResolvedValueOnce(saved);
      mockList.mockResolvedValueOnce([saved]);
      await user.click(screen.getByRole('button', { name: /choose a smaller file/i }));
      const small = new File(['x'], `small.${ext}`, { type: mime });
      await user.upload(screen.getByLabelText('Upload claim document'), small);

      await waitFor(() =>
        expect(mockUpload).toHaveBeenCalledWith('WC-8', small, kind, expect.any(Function), expect.anything()),
      );
      expect(screen.queryByRole('button', { name: /pick type to save/i })).not.toBeInTheDocument();
    },
  );

  it('rejects a PDF on the Photo tile, then allows one-click re-tag to a doc type (not a dead-end)', async () => {
    const user = userEvent.setup();
    renderSection({ claimIdOrRef: 'WC-P', isClaimSaved: true, parts: [GLASS] });
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-P'));
    const pdf = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    fireEvent.drop(screen.getByRole('button', { name: /photo/i }), { dataTransfer: { files: [pdf] } });
    expect(await screen.findByText(/photos must be an image/i)).toBeInTheDocument();
    expect(mockUpload).not.toHaveBeenCalled();

    // The rejected row offers the type menu (re-tag), so it's not a dead-end:
    // pick a doc type the PDF is valid for → it uploads.
    const saved: ClaimDocument = {
      id: 'd', name: 'doc.pdf', kind: 'INVOICE_ANNEXURE',
      mimeType: 'application/pdf', sizeBytes: 1, uploadedAt: '2026-06-22T00:00:00.000Z', uploadedBy: null,
    };
    mockUpload.mockResolvedValueOnce(saved);
    mockList.mockResolvedValueOnce([saved]);
    await user.click(screen.getByRole('button', { name: /pick type to save/i }));
    await user.click(screen.getByRole('menuitem', { name: /invoice \/ annexure/i }));
    await waitFor(() =>
      expect(mockUpload).toHaveBeenCalledWith('WC-P', pdf, 'INVOICE_ANNEXURE', expect.any(Function), expect.anything()),
    );
  });

  it('drag-onto-area then tagging Photo on a PDF toasts and KEEPS the row staged (not a dead-end)', async () => {
    const user = userEvent.setup();
    renderSection({ claimIdOrRef: 'WC-A', isClaimSaved: true, parts: [GLASS] });
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-A'));
    const pdf = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    fireEvent.drop(screen.getByTestId('documents-drop-area'), { dataTransfer: { files: [pdf] } });
    expect(await screen.findByText(/pick a type to save/i)).toBeInTheDocument();

    // Tagging it Photo (wrong for a PDF) toasts and leaves it staged for another pick.
    await user.click(screen.getByRole('button', { name: /pick type to save/i }));
    await user.click(screen.getByRole('menuitem', { name: /^photo$/i }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/photos must be an image/i)));
    expect(mockUpload).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /pick type to save/i })).toBeInTheDocument();
  });

  it('completes an upload under React StrictMode (mountedRef reset on remount, not stuck "Uploading")', async () => {
    const user = userEvent.setup();
    const saved: ClaimDocument = {
      id: 's1', name: 'inv.pdf', kind: 'INVOICE_ANNEXURE',
      mimeType: 'application/pdf', sizeBytes: 1, uploadedAt: '2026-06-22T09:00:00.000Z', uploadedBy: null,
    };
    mockUpload.mockResolvedValueOnce(saved);
    render(
      <StrictMode>
        <ConfirmProvider>
          <DocumentsSection claimIdOrRef="WC-S" isClaimSaved={true} parts={[GLASS]} />
        </ConfirmProvider>
      </StrictMode>,
    );
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('WC-S'));
    await user.click(screen.getByRole('button', { name: /invoice \/ annexure/i }));
    await user.upload(screen.getByLabelText('Upload claim document'), new File(['x'], 'inv.pdf', { type: 'application/pdf' }));
    // Before the fix, StrictMode's mount→unmount→remount left mountedRef false,
    // so the success handler bailed and the row stayed stuck "Uploading…".
    await waitFor(() => expect(screen.queryByText(/Uploading/)).not.toBeInTheDocument());
  });

  it('removes a deleted file immediately (optimistic) — does not wait on the list refresh', async () => {
    const user = userEvent.setup();
    const doc: ClaimDocument = {
      id: 'd1', name: 'inv.pdf', kind: 'INVOICE_ANNEXURE',
      mimeType: 'application/pdf', sizeBytes: 1, uploadedAt: '2026-06-22T09:00:00.000Z', uploadedBy: null,
    };
    mockList.mockResolvedValueOnce([doc]); // initial load has it; beforeEach default [] covers the refresh
    mockDelete.mockResolvedValue(undefined);
    renderSection({ claimIdOrRef: 'WC-D', isClaimSaved: true, parts: [GLASS] });
    expect(await screen.findByText('inv.pdf')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /delete inv\.pdf/i }));
    await user.click(await screen.findByRole('button', { name: /^delete$/i })); // confirm dialog
    await waitFor(() => expect(screen.queryByText('inv.pdf')).not.toBeInTheDocument());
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
