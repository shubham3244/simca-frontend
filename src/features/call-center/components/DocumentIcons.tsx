import type { SystemDocument, SystemDocumentKind } from '../types/claim-detail.types';

/**
 * The claim's generated documents, as icons.
 *
 * Akash 2026-08-08: "replace large document buttons with small document icons",
 * "invoice icon (visible after audit completion)", "work order reference/download
 * icon", "allow opening documents directly in a new tab for viewing, printing, or
 * downloading". This is that row.
 *
 * THREE STATES PER DOCUMENT, and getting them all right is the point — a row of
 * icons where one silently does nothing is worse than the button it replaced:
 *
 *   exists          a link, opens the PDF in a new tab
 *   not yet made    a dimmed icon with a tooltip saying what produces it
 *   claim unsaved   nothing at all — there is no claim to have documents
 *
 * The dimmed middle state is deliberate. Hiding an icon until its document exists
 * would leave the row silently changing shape as a claim progresses, and a CSR
 * looking for the invoice would have no way to tell "not issued yet" from "this
 * screen doesn't have it". Dimmed-with-a-reason answers the question.
 *
 * A LINK, NOT A FETCH. `<a target="_blank">` on the document route: the browser
 * streams the PDF into a tab with its own viewer, print button and download, which
 * is exactly the three things asked for and none of them our code. The cookie goes
 * with the request, so the route's auth and tenant scoping still apply.
 */

export interface DocumentIconsProps {
  /** Keyed by kind; a kind is absent when no such document exists. */
  docs?: Partial<Record<SystemDocumentKind, SystemDocument>>;
  /** Null until the claim is saved — with no claim there are no documents. */
  controlNo: string | null;
  /** Regenerate-and-open, for the work order specifically. The work order PDF is
   *  produced on demand as well as archived on send, so a claim that has never
   *  been sent can still be printed — which is what this preserves from the old
   *  "Print Claim" button. */
  onPrintWorkOrder: () => void;
  printing: boolean;
}

interface IconSpec {
  kind:  SystemDocumentKind;
  label: string;
  /** Shown when the document does not exist yet — names what produces it. */
  pending: string;
}

const ICONS: readonly IconSpec[] = [
  {
    kind: 'WORK_ORDER_PDF',
    label: 'Work order',
    pending: 'Created when the work order is sent — or press to open a fresh copy',
  },
  {
    kind: 'CARRIER_INVOICE_PDF',
    label: 'Carrier invoice',
    pending: 'Issued when the invoice is audited',
  },
  {
    kind: 'SHOP_INVOICE_PDF',
    label: 'Shop invoice',
    pending: 'Issued when the invoice is audited',
  },
];

function href(controlNo: string, documentId: string): string {
  return `/api/v1/claims/${encodeURIComponent(controlNo)}/documents/${documentId}`;
}

/** ISO → "7 Aug 2026", for the tooltip. Which VERSION you are opening matters:
 *  a re-audit issues a new one and the old is kept. */
function issued(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function PdfGlyph() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

export function DocumentIcons({ docs, controlNo, onPrintWorkOrder, printing }: DocumentIconsProps) {
  // No claim, no documents. The action bar's other buttons carry their own
  // "save the claim first" tooltips; an extra row of dead icons adds nothing.
  if (!controlNo) return null;

  const base =
    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors';

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="document-icons">
      {ICONS.map((spec) => {
        const doc = docs?.[spec.kind];

        if (doc) {
          return (
            <a
              key={spec.kind}
              data-testid={`doc-icon-${spec.kind}`}
              href={href(controlNo, doc.id)}
              target="_blank"
              rel="noopener noreferrer"
              title={`${spec.label} — issued ${issued(doc.createdAt)}. Opens in a new tab.`}
              className={`${base} border-border bg-background text-foreground hover:border-foreground hover:bg-secondary`}
            >
              <PdfGlyph />
              {spec.label}
            </a>
          );
        }

        /*
         * The work order is the one document that can be produced on demand — it
         * renders from the claim, not from the frozen invoice — so its "not yet"
         * state stays PRESSABLE rather than dimmed. That is the old Print Claim
         * button, kept, because a CSR printing a work order for a claim that was
         * never emailed is an ordinary thing to do.
         */
        if (spec.kind === 'WORK_ORDER_PDF') {
          return (
            <button
              key={spec.kind}
              type="button"
              data-testid={`doc-icon-${spec.kind}`}
              onClick={onPrintWorkOrder}
              disabled={printing}
              title={spec.pending}
              className={`${base} border-border bg-background text-foreground hover:border-foreground hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <PdfGlyph />
              {printing ? 'Opening…' : spec.label}
            </button>
          );
        }

        return (
          <span
            key={spec.kind}
            data-testid={`doc-icon-${spec.kind}-pending`}
            title={spec.pending}
            aria-disabled="true"
            className={`${base} cursor-not-allowed border-dashed border-border text-muted-foreground`}
          >
            <PdfGlyph />
            {spec.label}
          </span>
        );
      })}
    </div>
  );
}
