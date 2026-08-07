import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface QuickActionTile {
  to: string;
  label: string;
  hint: string;
  iconBg: string;
  iconColor: string;
  icon: ReactNode;
}

const SVG_PROPS = {
  className: 'size-5',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

interface QuickActionsProps {
  messagesUnread: number;
  /**
   * @deprecated Unused since the Batched Invoices tile was removed. Kept on the
   * props so the dashboard page and its tests do not have to change in the same
   * commit as the tile; drop it once the batch screen work settles.
   */
  batchedInvoicesReady?: number;
}

export function QuickActions({ messagesUnread }: QuickActionsProps) {
  const tiles: QuickActionTile[] = [
    {
      to: '/call-center/claims/new',
      label: 'New Claim',
      hint: 'VIN → NAGS → price',
      iconBg: 'bg-cc2-violet-soft',
      iconColor: 'text-cc2-violet',
      icon: (
        <svg {...SVG_PROPS}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      ),
    },
    {
      to: '/call-center-v2/customers',
      label: 'Find Customer',
      hint: 'By phone, name, VIN',
      iconBg: 'bg-cc2-brand-soft',
      iconColor: 'text-cc2-brand',
      icon: (
        <svg {...SVG_PROPS}>
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      ),
    },
    {
      to: '/call-center-v2/messages',
      label: 'Messages',
      hint: `${messagesUnread} unread from workshops`,
      iconBg: 'bg-cc2-warn-soft',
      iconColor: 'text-cc2-warn',
      icon: (
        <svg {...SVG_PROPS}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      ),
    },
    /*
     * NO "Batched Invoices" TILE.
     *
     * Akash 2026-08-08: "remove or hide the Batch Invoice button from the
     * existing dashboard" — batching gets its own place in the nav rather than a
     * shortcut on a page about something else. Finance → Batched Invoice in the
     * sidebar is that place.
     *
     * The tile also gave a count of what was ready to export, which is now the
     * first thing the batch screen itself says ("There are N invoices available
     * for batch process"). A number on a dashboard that only matters once you are
     * on the other screen is a reason to visit it, not information.
     */
  ];

  const visibleTiles = tiles;

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {visibleTiles.map((t) => (
        <Link
          key={t.to}
          to={t.to}
          className="flex items-center gap-3 rounded-xl border border-cc2-line bg-cc2-card p-4 transition-shadow hover:shadow-[var(--cc2-shadow)]"
        >
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${t.iconBg} ${t.iconColor}`}
          >
            {t.icon}
          </span>
          <span className="flex flex-col">
            <span className="text-[13.5px] font-semibold text-cc2-ink">
              {t.label}
            </span>
            <span className="text-[11.5px] text-cc2-muted">{t.hint}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
