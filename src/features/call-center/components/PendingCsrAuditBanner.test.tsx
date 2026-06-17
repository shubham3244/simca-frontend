import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PendingCsrAuditBanner } from './PendingCsrAuditBanner';

vi.mock('../api/claims.api', () => ({
  claimsApi: {
    update: vi.fn(),
  },
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import { claimsApi } from '../api/claims.api';
import { toast } from 'sonner';

const mockUpdate = vi.mocked(claimsApi.update);

describe('PendingCsrAuditBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when pendingCsrAudit is false', () => {
    const { container } = render(
      <PendingCsrAuditBanner controlNo="WC-2026-TEST" pendingCsrAudit={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the banner with an Approve button when pendingCsrAudit is true', () => {
    render(
      <PendingCsrAuditBanner controlNo="WC-2026-TEST" pendingCsrAudit={true} />,
    );
    expect(
      screen.getByText(/awaiting your audit approval/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /approve recommendations/i }),
    ).toBeInTheDocument();
  });

  it('PATCHes pendingCsrAudit:false and toasts success, then calls onApproved', async () => {
    const user = userEvent.setup();
    const onApproved = vi.fn();
    mockUpdate.mockResolvedValueOnce({} as never);

    render(
      <PendingCsrAuditBanner
        controlNo="WC-2026-TEST"
        pendingCsrAudit={true}
        onApproved={onApproved}
      />,
    );
    await user.click(screen.getByRole('button', { name: /approve recommendations/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith('WC-2026-TEST', { pendingCsrAudit: false });
    });
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('WC-2026-TEST'),
      expect.objectContaining({ duration: 6000 }),
    );
    expect(onApproved).toHaveBeenCalledTimes(1);
  });

  it('toasts error and does NOT call onApproved when the PATCH fails — button re-enables for retry', async () => {
    const user = userEvent.setup();
    const onApproved = vi.fn();
    mockUpdate.mockRejectedValueOnce({ statusCode: 500, message: 'boom' });

    render(
      <PendingCsrAuditBanner
        controlNo="WC-2026-TEST"
        pendingCsrAudit={true}
        onApproved={onApproved}
      />,
    );
    const button = screen.getByRole('button', { name: /approve recommendations/i });
    await user.click(button);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('boom');
    });
    expect(onApproved).not.toHaveBeenCalled();
    // finally{} re-enables the button so the CSR can retry without reload.
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
  });

  it('guards double-click — a second click while in flight fires only one PATCH', async () => {
    const user = userEvent.setup();
    // Never-resolving promise keeps the request in flight for the whole test.
    mockUpdate.mockReturnValueOnce(new Promise(() => {}) as never);

    render(
      <PendingCsrAuditBanner controlNo="WC-2026-TEST" pendingCsrAudit={true} />,
    );
    const button = screen.getByRole('button', { name: /approve recommendations/i });
    await user.click(button);
    await user.click(button); // second click — must be swallowed

    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  it('shows the in-flight copy while approving', async () => {
    const user = userEvent.setup();
    mockUpdate.mockReturnValueOnce(new Promise(() => {}) as never);

    render(
      <PendingCsrAuditBanner controlNo="WC-2026-TEST" pendingCsrAudit={true} />,
    );
    await user.click(screen.getByRole('button', { name: /approve recommendations/i }));

    expect(screen.getByText(/submitting approval/i)).toBeInTheDocument();
  });
});
