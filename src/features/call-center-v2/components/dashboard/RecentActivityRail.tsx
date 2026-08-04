import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../../../utils/cn';
import { formatCad, formatRelativeFromIso } from '../../utils/formatCad';
import type { ActivityEvent, ActivityKind } from '../../types/activity.types';

interface RecentActivityRailProps {
  events: ActivityEvent[];
}

const ICON_BY_KIND: Record<ActivityKind, { className: string; svg: ReactElement }> = {
  message_from_workshop: {
    className: 'bg-cc2-success-soft text-cc2-success',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  message_from_customer: {
    className: 'bg-cc2-violet-soft text-cc2-violet',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  sla_approaching: {
    className: 'bg-cc2-warn-soft text-cc2-warn',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
  },
  sla_breached: {
    className: 'bg-cc2-danger-soft text-cc2-danger',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    ),
  },
  invoice_received: {
    className: 'bg-cc2-brand-soft text-cc2-brand',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
      </svg>
    ),
  },
  invoice_exported: {
    className: 'bg-cc2-success-soft text-cc2-success',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    ),
  },
  quote_authorised: {
    className: 'bg-cc2-success-soft text-cc2-success',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    ),
  },
  quote_accepted_converted: {
    className: 'bg-cc2-violet-soft text-cc2-violet',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="15 3 21 3 21 9" />
        <polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </svg>
    ),
  },
  quote_declined: {
    className: 'bg-cc2-danger-soft text-cc2-danger',
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    ),
  },
};

function refColor(refId: string): string {
  // Q-* = violet (Quote); anything else shaped like a claim number = brand blue.
  //
  // Claim numbers are no longer WC-YYYY-XXXX. Since 2026-07-31 a new claim is 7
  // plain digits from 2000000, a migrated legacy claim is 6 digits, and a legacy
  // credit document carries a letter prefix (C910222) — so keying on 'WC-' left
  // every real claim falling through to muted, visually indistinguishable from
  // "unknown". WC- stays recognised: claims created before the change keep theirs.
  if (refId.startsWith('Q-')) return 'text-cc2-violet';
  if (/^WC-/.test(refId) || /^[A-Za-z]?\d{6,9}$/.test(refId)) return 'text-cc2-brand';
  return 'text-cc2-muted';
}

export function RecentActivityRail({ events }: RecentActivityRailProps) {
  return (
    <section className="flex flex-col rounded-xl border border-cc2-line bg-cc2-card">
      <header className="flex items-center justify-between border-b border-cc2-line-2 px-5 pb-3 pt-5">
        <div>
          <h3 className="text-[14.5px] font-semibold text-cc2-ink">
            Recent activity
          </h3>
          <p className="text-[11.5px] text-cc2-muted">On your claims</p>
        </div>
        <Link
          to="/call-center-v2/activity"
          className="text-[12px] font-medium text-cc2-brand hover:underline"
        >
          All
        </Link>
      </header>
      <ul className="flex flex-col">
        {events.map((evt) => {
          const icon = ICON_BY_KIND[evt.kind];
          return (
            <li
              key={evt.id}
              className="flex items-start gap-3 border-t border-cc2-line-2 px-5 py-3 first:border-t-0"
            >
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full *:size-3.5',
                  icon.className,
                )}
              >
                {icon.svg}
              </span>
              <div className="flex flex-1 flex-col">
                <p className="text-[12.5px] leading-snug text-cc2-ink">
                  {evt.message}{' '}
                  <span
                    className={cn(
                      'font-mono font-semibold',
                      refColor(evt.refId),
                    )}
                    style={{ fontFamily: 'var(--font-cc2-mono)' }}
                  >
                    {evt.refId}
                  </span>
                  {evt.amountCAD !== undefined && (
                    <>
                      {' · '}
                      <span className="font-semibold tabular-nums">
                        {formatCad(evt.amountCAD)}
                      </span>
                    </>
                  )}
                </p>
                <span className="text-[11px] text-cc2-muted">
                  {formatRelativeFromIso(evt.occurredAt)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
