import { useState } from 'react';
import { cn } from '../../../../utils/cn';

type WindowTab = 'today' | 'week' | 'month';

interface GreetingStripProps {
  firstName: string;
  openClaims: number;
  slaRisks: number;
  unreadMessages: number;
  pendingQuotes: number;
}

const TABS: Array<{ value: WindowTab; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'Month' },
];

function todayLabel(): string {
  return new Date().toLocaleDateString('en-CA', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function GreetingStrip({
  firstName,
  openClaims,
  slaRisks,
  unreadMessages,
  pendingQuotes,
}: GreetingStripProps) {
  const [window, setWindow] = useState<WindowTab>('today');

  return (
    <section className="flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
      <div>
        <h2 className="text-[26px] font-bold tracking-tight text-cc2-ink">
          {timeGreeting()}, {firstName}
        </h2>
        <p className="mt-1 text-[13px] text-cc2-muted">
          {todayLabel()} · You have{' '}
          <span className="font-semibold text-cc2-ink">{openClaims} open claims</span>
          {', '}
          <span className="font-semibold text-cc2-ink">{pendingQuotes} pending quotes</span>
          {', '}
          <span className="font-semibold text-cc2-danger">{slaRisks} SLA risks</span>
          {', and '}
          <span className="font-semibold text-cc2-ink">{unreadMessages} unread messages</span>
          .
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Time window"
        className="flex items-center gap-0.5 rounded-md border border-cc2-line bg-cc2-card p-1"
      >
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={window === tab.value}
            onClick={() => setWindow(tab.value)}
            className={cn(
              'rounded px-3 py-1 text-[12.5px] font-medium transition-colors',
              window === tab.value
                ? 'bg-cc2-ink text-white'
                : 'text-cc2-muted hover:text-cc2-ink',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </section>
  );
}
