import type { ReactElement } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../../../../utils/cn';

interface SidebarItem {
  to: string;
  label: string;
  count?: number;
  icon: ReactElement;
}

const ICON_PROPS = {
  className: 'size-[18px] shrink-0',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

const items: SidebarItem[] = [
  {
    to: '/call-center-v2',
    label: 'Dashboard',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="3" width="7" height="9" />
        <rect x="14" y="3" width="7" height="5" />
        <rect x="14" y="12" width="7" height="9" />
        <rect x="3" y="16" width="7" height="5" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/quotes',
    label: 'Quotes',
    count: 12,
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/claims',
    label: 'Claims',
    count: 47,
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/my-queue',
    label: 'My Queue',
    count: 3,
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/messages',
    label: 'Messages',
    count: 12,
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/batched-invoices',
    label: 'Batched Invoices',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/knowledge-base',
    label: 'Knowledge Base',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
      </svg>
    ),
  },
];

export function Sidebar() {
  return (
    <aside
      className="flex h-screen w-[232px] shrink-0 flex-col bg-cc2-navy text-white"
      style={{ fontFamily: 'var(--font-cc2-sans)' }}
    >
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex size-9 items-center justify-center rounded-md bg-white/10 text-[11px] font-semibold tracking-wider">
          TAG
        </div>
        <div className="flex flex-col">
          <span className="text-[14.5px] font-semibold leading-tight">
            Simca Claims
          </span>
          <span className="text-[10.5px] uppercase tracking-wider text-white/55">
            TAG Network
          </span>
        </div>
      </div>

      <p className="px-5 pb-2 pt-4 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/40">
        Workspace
      </p>

      <nav className="flex flex-col gap-0.5 px-2">
        {items.map((item) => {
          // Dashboard-only preview: Dashboard is the sole live route. The rest
          // of the designed nav is shown (to preserve the layout) but disabled
          // so nothing 404s until those v2 pages are brought over.
          const live = item.to === '/call-center-v2';
          const body = (
            <>
              {item.icon}
              <span className="flex-1 truncate">{item.label}</span>
              {item.count !== undefined && (
                <span
                  className={cn(
                    'inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold',
                    // My Queue uses a destructive-tinted badge to flag urgent
                    item.label === 'My Queue'
                      ? 'bg-cc2-danger text-white'
                      : 'bg-white/15 text-white/90',
                  )}
                >
                  {item.count}
                </span>
              )}
            </>
          );

          if (!live) {
            return (
              <span
                key={item.to}
                aria-disabled="true"
                title="Coming soon in the v2 preview"
                className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium text-white/35"
              >
                {body}
              </span>
            );
          }

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors',
                  isActive
                    ? 'bg-white/[0.08] text-white'
                    : 'text-white/70 hover:bg-white/[0.05] hover:text-white',
                )
              }
            >
              {body}
            </NavLink>
          );
        })}
      </nav>

      <div className="mt-auto px-5 py-4 text-[10.5px] uppercase tracking-wider text-white/35">
        v2 preview
      </div>
    </aside>
  );
}
