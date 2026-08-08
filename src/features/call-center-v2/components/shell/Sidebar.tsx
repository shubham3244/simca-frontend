import type { ReactElement } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '../../../../utils/cn';
import { useAppSelector } from '../../../../hooks/useAppStore';

interface SidebarItem {
  to: string;
  label: string;
  /** Exact-match active state (for the index route). */
  end?: boolean;
  icon: ReactElement;
  /**
   * Sub-items, rendered indented under the parent and expanded whenever the parent's path
   * is active.
   *
   * CURRENTLY UNUSED — every item is flat again. It was added when Finance carried two
   * exports, and that grouping is exactly what Akash asked to remove: one surface per job,
   * no sub-items. Kept because the machinery is generic and correct, and deleting it would
   * only mean rewriting it if a section ever genuinely has two destinations.
   *
   * Think twice before reaching for it. Two rows under one heading is usually the signal
   * that two screens are doing one job, which is a reason to merge them rather than to
   * nest them.
   */
  children?: Array<Omit<SidebarItem, 'icon' | 'children'>>;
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
    /**
     * Finance — ONE surface, and no sub-items.
     *
     * This carried a group of three (BC365 Export, Export History, Carrier
     * Invoices), collapsed to one on Akash 2026-08-08: "remove unnecessary screens
     * and controls related to invoice generation… redesign the finance pages to
     * eliminate duplicate and overlapping functionality", and he does not want the
     * exception queue in the nav at all.
     *
     * It briefly regrew a two-child group, and that was a mistake worth recording.
     * The collapse had pointed Finance at /batched-invoices, which is the
     * legacy-SHAPED screen but still runs the OLD Row-10 export — a client-side
     * CSV, no AP/AR journals, no xlsx, no batch number, no document links. So the
     * one Finance row led to the one surface with none of the current work. The
     * response was to re-expose BC365 Export beside it, which fixed the reachability
     * and brought back the exact duplication the collapse removed.
     *
     * The answer was never a second row: it was pointing the single row at the
     * screen that actually exports. /batch-posting IS legacy's EXPORT BATCH —
     * posting-document.builder.spec verifies it to the cent against legacy's own
     * "CANADA AP/AR FILE [PROCESSED].xlsx" — and it is where Confirm, EXPORT BATCH,
     * the batch number, the per-country files and the document links live.
     *
     * HIDDEN, NOT DELETED. /batched-invoices still resolves, so bookmarks and
     * direct links keep working and nothing has to be rebuilt if its legacy-shaped
     * list is wanted back — most likely folded INTO this screen rather than beside
     * it.
     */
    to: '/call-center/batch-posting',
    label: 'Finance',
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

/**
 * Is this section the one the user is inside?
 *
 * Checked against the parent's path AND every child's, because a section's pages need not
 * share a prefix — Carrier Invoices lives at /batched-invoices, nowhere near
 * /batch-posting, and a prefix test alone would collapse the group the moment it was opened.
 */
function isSectionActive(pathname: string, item: SidebarItem): boolean {
  const paths = [item.to, ...(item.children ?? []).map((c) => c.to)];
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function Sidebar() {
  const role = useAppSelector((s) => s.auth.user?.role);
  const { pathname } = useLocation();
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
          <div key={item.to} className="flex flex-col gap-0.5">
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors',
                  // A parent with children is a heading for its section: it highlights when
                  // any child is active, which `isActive` already does for a prefix match.
                  isActive
                    ? 'bg-white/[0.08] text-white'
                    : 'text-white/70 hover:bg-white/[0.05] hover:text-white',
                )
              }
            >
              {item.icon}
              <span className="flex-1 truncate">{item.label}</span>
            </NavLink>

            {/*
              Children are shown whenever the section is active, and hidden otherwise —
              no disclosure control. There is nothing to remember or mis-set, and the
              sidebar cannot end up in a state where the page you are on is not visible in
              it. Indented past the parent's icon so the hierarchy reads without a rule.
            */}
            {item.children && isSectionActive(pathname, item) && (
              <div className="flex flex-col gap-0.5 pl-[30px]">
                {item.children.map((child) => (
                  <NavLink
                    key={child.to}
                    to={child.to}
                    end={child.end}
                    className={({ isActive }) =>
                      cn(
                        'truncate rounded-md px-3 py-1.5 text-[12.5px] transition-colors',
                        isActive
                          ? 'bg-white/[0.08] font-medium text-white'
                          : 'text-white/55 hover:bg-white/[0.05] hover:text-white',
                      )
                    }
                  >
                    {child.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="mt-auto px-5 py-4 text-[10.5px] uppercase tracking-wider text-white/35">
        v2 preview
      </div>
    </aside>
  );
}
