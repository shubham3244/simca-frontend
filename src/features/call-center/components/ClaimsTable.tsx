import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { maskPhone } from '../../../lib/pii/mask';
import type { ClaimSummary } from '../types/claim.types';

interface ClaimsTableProps {
  claims: ClaimSummary[];
  onOpenChat?: (controlNo: string) => void;
}

// Sprint 3.12 found a bare clickable claim number (no explicit edit cue) tested
// badly — CSRs migrating from old simca couldn't tell it was the edit entry
// point. We keep that cue but drop the separate 'Edit' column: the pencil now
// sits beside the Control No. link, and the whole row is clickable (hover +
// cursor) — a stronger, more discoverable affordance than a separate column.
const COLUMNS = [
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
  const navigate = useNavigate();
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
                onClick={() => navigate(editHref)}
                className="cursor-pointer border-b border-border/60 transition hover:bg-accent/50 last:border-b-0"
              >
                <td className="py-4 pr-4">
                  {/* Control No. is the edit entry point; the pencil sits beside
                      it as the explicit cue Sprint 3.12 found CSRs need. The whole
                      row is clickable too (see <tr> onClick) — stopPropagation
                      here just avoids a redundant double-navigate. The app's
                      --primary (#0A233F navy) reads black-ish, so action colour =
                      Tailwind blue. */}
                  <Link
                    to={editHref}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Edit claim ${claim.controlNo}`}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-600 underline decoration-blue-600/30 underline-offset-2 transition hover:decoration-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <svg
                      className="size-4 shrink-0"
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
                    onClick={(e) => { e.stopPropagation(); onOpenChat?.(claim.controlNo); }}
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
