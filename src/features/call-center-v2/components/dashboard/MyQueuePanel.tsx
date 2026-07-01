import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../../../utils/cn';
import { formatCad } from '../../utils/formatCad';
import { SourceBadge } from '../SourceBadge';
import { StuckOnCell } from '../StuckOnCell';
import type { QueueTab, QuoteSummary } from '../../types/quote.types';

interface MyQueuePanelProps {
  rows: QuoteSummary[];
}

const TABS: Array<{ value: QueueTab; label: string; count: number }> = [
  { value: 'at_risk', label: 'At risk', count: 3 },
  { value: 'open_quotes', label: 'Open quotes', count: 5 },
  { value: 'awaiting_insurer', label: 'Awaiting insurer', count: 4 },
  { value: 'awaiting_customer', label: 'Awaiting customer', count: 3 },
  { value: 'awaiting_workshop', label: 'Awaiting workshop', count: 2 },
  { value: 'recently_updated', label: 'Recently updated', count: 7 },
];

export function MyQueuePanel({ rows }: MyQueuePanelProps) {
  const [tab, setTab] = useState<QueueTab>('at_risk');

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-cc2-line bg-cc2-card">
      <header className="flex flex-col gap-1 border-b border-cc2-line-2 px-5 pt-5 pb-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-cc2-ink">My Queue</h3>
          <Link
            to="/call-center-v2/my-queue"
            className="text-[12px] font-medium text-cc2-brand hover:underline"
          >
            View all →
          </Link>
        </div>
        <p className="text-[12px] text-cc2-muted">
          Quotes &amp; claims assigned to you, prioritised by SLA
        </p>
      </header>

      <div className="overflow-x-auto px-2">
        <div role="tablist" aria-label="Queue filter" className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => setTab(t.value)}
              className={cn(
                'shrink-0 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors',
                tab === t.value
                  ? 'bg-cc2-ink text-white'
                  : 'text-cc2-muted hover:bg-cc2-line-2 hover:text-cc2-ink',
              )}
            >
              {t.label}
              <span
                className={cn(
                  'ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                  tab === t.value
                    ? 'bg-white/15 text-white'
                    : 'bg-cc2-line-2 text-cc2-muted',
                )}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      <ul className="flex flex-col gap-0">
        {rows.map((row) => (
          <li
            key={row.id}
            className="grid grid-cols-[100px_1fr_auto_auto] items-center gap-4 border-t border-cc2-line-2 px-5 py-3.5 first:border-t-0"
          >
            <div className="flex flex-col gap-1">
              <Link
                to={`/call-center-v2/quotes/${row.id}`}
                className="font-mono text-[12px] font-semibold text-cc2-brand hover:underline"
                style={{ fontFamily: 'var(--font-cc2-mono)' }}
              >
                {row.id}
              </Link>
              <SourceBadge source={row.source} size="sm" iconOnly />
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-[12.5px] font-semibold text-cc2-ink">
                {row.customerName}
              </span>
              <span className="text-[11.5px] text-cc2-muted">
                {row.insurer}
                {' · '}
                <span style={{ fontFamily: 'var(--font-cc2-mono)' }}>
                  {row.customerPhone}
                </span>
              </span>
            </div>

            <StuckOnCell
              actor={row.stuckOn}
              nextAction={row.stuckOnNextAction}
              ageMinutes={row.stuckOnAgeMinutes}
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Call ${row.customerName}`}
                className="flex size-8 items-center justify-center rounded-md border border-cc2-line text-cc2-muted hover:bg-cc2-line-2 hover:text-cc2-ink"
              >
                <svg
                  className="size-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.37 1.9.72 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.35 1.85.59 2.81.72A2 2 0 0 1 22 16.92z" />
                </svg>
              </button>
              <Link
                to={`/call-center-v2/quotes/${row.id}`}
                className="rounded-md bg-cc2-ink px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-cc2-ink-2"
              >
                Open
              </Link>
              <span className="ml-2 hidden text-right text-[12px] font-semibold tabular-nums text-cc2-ink xl:inline">
                {formatCad(row.valueCAD)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
