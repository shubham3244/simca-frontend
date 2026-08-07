import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { DocumentIcons } from './DocumentIcons';

/**
 * The document icons, in every state a claim actually passes through.
 *
 * A row of icons where one silently does nothing is worse than the button it
 * replaced, so each of the three states is pinned: the document exists and opens,
 * it does not exist yet and says what will produce it, or there is no claim and
 * the row is absent entirely.
 *
 * The failure this guards against is the boring one — an icon rendered as a link
 * with no href, or a "pending" icon that looks pressable and isn't.
 */

const WORK_ORDER = {
  id: 'doc-wo', name: 'work-order-2000131.pdf', createdAt: '2026-08-07T10:00:00.000Z',
};
const CARRIER = {
  id: 'doc-ci', name: 'carrier-invoice-2000131.pdf', createdAt: '2026-08-07T17:23:22.993Z',
};
const SHOP = {
  id: 'doc-si', name: 'shop-invoice-2000131.pdf', createdAt: '2026-08-07T17:23:23.076Z',
};

const noop = () => {};

describe('before the claim is saved', () => {
  it('renders nothing — there is no claim to have documents', () => {
    renderWithProviders(
      <DocumentIcons controlNo={null} onPrintWorkOrder={noop} printing={false} />,
    );
    expect(screen.queryByTestId('document-icons')).not.toBeInTheDocument();
  });
});

describe('before the audit', () => {
  it('shows both invoices as not-yet-issued, saying what will issue them', () => {
    /*
     * The state a CSR is in for most of a claim's life. Hiding the icons until
     * the audit would leave the row changing shape as the claim progresses, with
     * no way to tell "not issued yet" from "this screen doesn't show it".
     */
    renderWithProviders(
      <DocumentIcons controlNo="2000131" docs={{ WORK_ORDER_PDF: WORK_ORDER }}
        onPrintWorkOrder={noop} printing={false} />,
    );
    for (const kind of ['CARRIER_INVOICE_PDF', 'SHOP_INVOICE_PDF']) {
      const el = screen.getByTestId(`doc-icon-${kind}-pending`);
      expect(el).toHaveAttribute('title', expect.stringMatching(/issued when the invoice is audited/i));
      expect(el).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('keeps the work order PRESSABLE when it has never been sent', () => {
    // It renders from the claim, not the frozen invoice, so it can be produced on
    // demand — this is the old "Print Claim" button, preserved.
    const onPrintWorkOrder = vi.fn();
    renderWithProviders(
      <DocumentIcons controlNo="2000131" onPrintWorkOrder={onPrintWorkOrder} printing={false} />,
    );
    fireEvent.click(screen.getByTestId('doc-icon-WORK_ORDER_PDF'));
    expect(onPrintWorkOrder).toHaveBeenCalledTimes(1);
  });

  it('disables the work order while it is opening', () => {
    renderWithProviders(
      <DocumentIcons controlNo="2000131" onPrintWorkOrder={noop} printing />,
    );
    expect(screen.getByTestId('doc-icon-WORK_ORDER_PDF')).toBeDisabled();
  });
});

describe('after the audit', () => {
  function renderAll() {
    renderWithProviders(
      <DocumentIcons
        controlNo="2000131"
        docs={{ WORK_ORDER_PDF: WORK_ORDER, CARRIER_INVOICE_PDF: CARRIER, SHOP_INVOICE_PDF: SHOP }}
        onPrintWorkOrder={noop}
        printing={false}
      />,
    );
  }

  it('links each document to its own id, opening in a new tab', () => {
    renderAll();
    const cases: Array<[string, string]> = [
      ['WORK_ORDER_PDF', 'doc-wo'],
      ['CARRIER_INVOICE_PDF', 'doc-ci'],
      ['SHOP_INVOICE_PDF', 'doc-si'],
    ];
    for (const [kind, id] of cases) {
      const a = screen.getByTestId(`doc-icon-${kind}`);
      // The document route, so auth and tenant scoping still apply — NOT a blob URL.
      expect(a).toHaveAttribute('href', `/api/v1/claims/2000131/documents/${id}`);
      expect(a).toHaveAttribute('target', '_blank');
      // Without this, the opened tab can reach back through window.opener.
      expect(a).toHaveAttribute('rel', expect.stringContaining('noopener'));
    }
  });

  it('names the version being opened, because a re-audit issues another', () => {
    renderAll();
    expect(screen.getByTestId('doc-icon-CARRIER_INVOICE_PDF'))
      .toHaveAttribute('title', expect.stringMatching(/issued 7 Aug 2026/i));
  });

  it('leaves no pending placeholders behind', () => {
    // The bug this catches: rendering both the link and its dimmed twin.
    renderAll();
    expect(screen.queryByTestId('doc-icon-CARRIER_INVOICE_PDF-pending')).not.toBeInTheDocument();
    expect(screen.queryByTestId('doc-icon-SHOP_INVOICE_PDF-pending')).not.toBeInTheDocument();
  });

  it('survives a document whose timestamp is unreadable', () => {
    // Rather than printing "Invalid Date" into a tooltip.
    renderWithProviders(
      <DocumentIcons controlNo="2000131"
        docs={{ CARRIER_INVOICE_PDF: { ...CARRIER, createdAt: 'not-a-date' } }}
        onPrintWorkOrder={noop} printing={false} />,
    );
    expect(screen.getByTestId('doc-icon-CARRIER_INVOICE_PDF'))
      .not.toHaveAttribute('title', expect.stringContaining('Invalid'));
  });
});
