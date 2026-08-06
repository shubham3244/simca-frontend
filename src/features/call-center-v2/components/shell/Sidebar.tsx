import type { ReactElement } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../../../../utils/cn';
import { useAppSelector } from '../../../../hooks/useAppStore';

interface SidebarItem {
  to: string;
  label: string;
  /** Exact-match active state (for the index route). */
  end?: boolean;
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

// Trimmed to match the v1 Call Center nav (Dashboard / Claims Management /
// Settings). Dashboard is the v2 preview; Claims Management opens the real v1
// page; Settings is a placeholder for now.
const items: SidebarItem[] = [
  {
    to: '/call-center-v2',
    label: 'Dashboard',
    end: true,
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
    to: '/call-center/claims',
    label: 'Claims Management',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    to: '/call-center-v2/settings',
    label: 'Settings',
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

// ADMIN-only entries — the admin endpoints are ADMIN-gated, so these tabs are
// appended only for admins (a non-admin clicking them would 403 + get bounced
// by the route guard anyway).
const adminItems: SidebarItem[] = [
  {
    to: '/call-center/admin/pricing-rules',
    label: 'Price Rules',
    icon: (
      <svg {...ICON_PROPS}>
        <line x1="4" y1="21" x2="4" y2="14" />
        <line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" />
        <line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" />
        <line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </svg>
    ),
  },
  {
    to: '/call-center/admin/insurers',
    label: 'Insurers',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    ),
  },
  {
    // Finance surface. Flat rather than a "Finance" parent with children: the sidebar has
    // no disclosure capability today, this shell is shared by two layouts, and where
    // finance sits is still an open product question — building the grouping now would be
    // speculative structure in a shared component. `end` is false so the nested
    // exceptions / history / repair routes keep the parent highlighted.
    to: '/call-center/batch-posting',
    label: 'Batch Posting',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M3 5h13l5 5v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <path d="M8 9h5M8 13h8M8 17h6" />
      </svg>
    ),
  },
  {
    to: '/call-center/admin/groups',
    label: 'Shop Groups',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
];

export function Sidebar() {
  const role = useAppSelector((s) => s.auth.user?.role);
  const navItems = role === 'ADMIN' ? [...items, ...adminItems] : items;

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
            Simca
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
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors',
                isActive
                  ? 'bg-white/[0.08] text-white'
                  : 'text-white/70 hover:bg-white/[0.05] hover:text-white',
              )
            }
          >
            {item.icon}
            <span className="flex-1 truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto px-5 py-4 text-[10.5px] uppercase tracking-wider text-white/35">
        v2 preview
      </div>
    </aside>
  );
}
