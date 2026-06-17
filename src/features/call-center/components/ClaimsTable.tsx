import { Link } from 'react-router-dom';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { maskPhone } from '../../../lib/pii/mask';
import type { ClaimSummary } from '../types/claim.types';

interface ClaimsTableProps {
  claims: ClaimSummary[];
  onOpenChat?: (controlNo: string) => void;
}

// Sprint 3.12 — leading 'Edit' column added so CSRs migrating from old
// simca see the familiar pencil affordance. Removing it (or just having
// a clickable claim number with no explicit edit cue) tested badly in
// review — new users couldn't tell the claim number was the edit entry
// point. Pencil icon + styled claim number link = two visual cues for
// the same destination.
const COLUMNS = [
  'Edit',
  'Control No.',
  'Carrier/Insurer',
  'Shop Name',
  'Last Name',
  'First Name',
  'Phone No.',
  'Status',
  'Chat/Notes',
];

export function ClaimsTable({ claims, onOpenChat }: ClaimsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-240 text-sm">
        <thead>
          <tr className="border-b border-border text-left text-foreground">
            {COLUMNS.map((col) => (
              <th key={col} className="py-3 pr-4 font-semibold">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {claims.length === 0 ? (
            <tr>
              <td
                colSpan={COLUMNS.length}
                className="py-12 text-center text-sm text-muted-foreground"
              >
                No claims match your filters.
              </td>
            </tr>
          ) : (
            claims.map((claim) => {
              const editHref = `/call-center/claims/${claim.controlNo}`;
              return (
              <tr
                key={claim.controlNo}
                className="border-b border-border/60 last:border-b-0"
              >
                <td className="py-4 pr-4">
                  <Link
                    to={editHref}
                    aria-label={`Edit claim ${claim.controlNo}`}
                    title={`Edit claim ${claim.controlNo}`}
                    // Tailwind blue-* palette (matches the StatusBadge "Open"
                    // accent family — visibly blue against white). The app's
                    // CSS-var `--primary` is #0A233F (dark navy) which reads
                    // as black-ish, so we don't use it for action colors.
                    className="inline-flex size-8 items-center justify-center rounded-md text-blue-600 transition hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <svg
                      className="size-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                    </svg>
                  </Link>
                </td>
                <td className="py-4 pr-4">
                  <Link
                    to={editHref}
                    className="font-medium text-primary underline decoration-primary/30 underline-offset-2 transition hover:decoration-primary"
                  >
                    {claim.controlNo}
                  </Link>
                </td>
                <td className="py-4 pr-4 text-foreground">{claim.carrier}</td>
                <td className="py-4 pr-4 text-foreground">{claim.shopName}</td>
                <td className="py-4 pr-4 text-foreground">{claim.customerLastName}</td>
                <td className="py-4 pr-4 text-foreground">{claim.customerFirstName}</td>
                <td className="py-4 pr-4 text-foreground">
                  {maskPhone(claim.phone)}
                </td>
                <td className="py-4 pr-4">
                  <StatusBadge status={claim.status} />
                </td>
                <td className="py-4 pr-4">
                  <button
                    type="button"
                    onClick={() => onOpenChat?.(claim.controlNo)}
                    aria-label={`Open chat for ${claim.controlNo}`}
                    className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    </svg>
                  </button>
                </td>
              </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
