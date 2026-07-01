import { cn } from '../../../../utils/cn';
import { formatCadShort } from '../../utils/formatCad';
import type { CsrDashboardStats } from '../../types/quote.types';

interface KpiStripProps {
  stats: CsrDashboardStats;
}

export function KpiStrip({ stats }: KpiStripProps) {
  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <KpiCard
        label="My open claims"
        value={stats.myOpenClaims}
        deltaLabel={`${stats.myOpenClaimsDueToday} due today`}
        tone="neutral"
      />
      <KpiCard
        label="My SLA compliance"
        value={`${stats.mySlaPct}%`}
        deltaLabel={
          stats.mySlaWowDelta >= 0
            ? `▲ ${stats.mySlaWowDelta}% week`
            : `▼ ${Math.abs(stats.mySlaWowDelta)}% week`
        }
        tone={stats.mySlaWowDelta >= 0 ? 'positive' : 'negative'}
      />
      <KpiCard
        label="My avg. response"
        value={`${stats.myAvgResponseH}h`}
        deltaLabel={
          stats.myAvgResponseDeltaH < 0
            ? `${Math.abs(stats.myAvgResponseDeltaH).toFixed(1)}h faster`
            : `${stats.myAvgResponseDeltaH.toFixed(1)}h slower`
        }
        tone={stats.myAvgResponseDeltaH < 0 ? 'positive' : 'negative'}
      />
      <KpiCard
        label="Closed today"
        value={stats.closedToday}
        deltaLabel={
          stats.closedTodayDeltaVsAvg >= 0
            ? `▲ ${stats.closedTodayDeltaVsAvg} vs avg`
            : `▼ ${Math.abs(stats.closedTodayDeltaVsAvg)} vs avg`
        }
        tone={stats.closedTodayDeltaVsAvg >= 0 ? 'positive' : 'negative'}
      />
      {/* Pending quotes pipeline card — violet-tinted, the marquee KPI */}
      <PipelineCard
        valueShort={formatCadShort(stats.pendingQuotesValueCAD)}
        awaitingInsurer={stats.pendingQuotesAwaitingInsurer}
        awaitingCustomer={stats.pendingQuotesAwaitingCustomer}
      />
    </section>
  );
}

interface KpiCardProps {
  label: string;
  value: string | number;
  deltaLabel: string;
  tone: 'positive' | 'negative' | 'neutral';
}

function KpiCard({ label, value, deltaLabel, tone }: KpiCardProps) {
  return (
    <article className="rounded-xl border border-cc2-line bg-cc2-card p-4">
      <p className="text-[11.5px] font-medium text-cc2-muted">{label}</p>
      <p
        className="mt-1 text-[26px] font-bold leading-tight tracking-tight tabular-nums text-cc2-ink"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </p>
      <p
        className={cn(
          'mt-1 text-[11.5px] font-medium',
          tone === 'positive' && 'text-cc2-success',
          tone === 'negative' && 'text-cc2-danger',
          tone === 'neutral' && 'text-cc2-muted',
        )}
      >
        {deltaLabel}
      </p>
    </article>
  );
}

function PipelineCard({
  valueShort,
  awaitingInsurer,
  awaitingCustomer,
}: {
  valueShort: string;
  awaitingInsurer: number;
  awaitingCustomer: number;
}) {
  return (
    <article className="rounded-xl border border-cc2-violet/30 bg-cc2-violet-soft p-4">
      <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-cc2-violet">
        <svg
          className="size-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
        Pending quotes
      </p>
      <p
        className="mt-1 text-[26px] font-bold leading-tight tracking-tight tabular-nums text-cc2-violet"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {valueShort}
      </p>
      <ul className="mt-2 flex flex-col gap-0.5 text-[11.5px] font-medium text-cc2-violet/90">
        <li className="flex items-center justify-between">
          <span>▸ Awaiting insurer</span>
          <span className="tabular-nums">{awaitingInsurer}</span>
        </li>
        <li className="flex items-center justify-between">
          <span>▸ Awaiting customer</span>
          <span className="tabular-nums">{awaitingCustomer}</span>
        </li>
      </ul>
    </article>
  );
}

