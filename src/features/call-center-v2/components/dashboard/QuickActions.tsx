import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../../../hooks/useAppStore';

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
  batchedInvoicesReady: number;
}

export function QuickActions({
  messagesUnread,
  batchedInvoicesReady,
}: QuickActionsProps) {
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
    {
      to: '/call-center/batched-invoices',
      label: 'Batched Invoices',
      hint: `${batchedInvoicesReady} ready to export`,
      iconBg: 'bg-cc2-success-soft',
      iconColor: 'text-cc2-success',
      icon: (
        <svg {...SVG_PROPS}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      ),
    },
  ];

  // Batched Invoices maps to an ADMIN-only route — hide that tile for non-admins.
  const role = useAppSelector((s) => s.auth.user?.role) ?? null;
  const visibleTiles = tiles.filter(
    (t) => t.label !== 'Batched Invoices' || role === 'ADMIN',
  );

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
