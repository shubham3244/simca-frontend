import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '../../../../utils/cn';
import { Dropdown, DropdownItem } from '../../../../components/ui/Dropdown';
import { useAppDispatch, useAppSelector } from '../../../../hooks/useAppStore';
import { roleLabels } from '../../../../lib/permissions/roleHomePath';
import { logoutThunk } from '../../../../features/auth/store/auth.slice';
import { LOGGING_OUT_KEY, REDIRECT_AFTER_LOGIN_KEY } from '../../../../router/guards/RequireAuth';

type Presence = 'available' | 'busy' | 'away';

const PRESENCE_DOT: Record<Presence, string> = {
  available: 'bg-cc2-success',
  busy: 'bg-cc2-warn',
  away: 'bg-cc2-muted-2',
};

const PRESENCE_LABEL: Record<Presence, string> = {
  available: 'Available',
  busy: 'Busy',
  away: 'Away',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function breadcrumbFromPath(pathname: string): string {
  // The shell is shared between /call-center (real pages) and /call-center-v2
  // (dashboard preview), so strip either prefix.
  const stripped = pathname.replace(/^\/call-center(-v2)?\/?/, '');
  if (!stripped) return 'Dashboard';
  // Real v1 pages
  if (stripped === 'claims') return 'Claims Management';
  if (stripped === 'claims/new') return 'New Claim';
  if (stripped.startsWith('claims/')) return 'Claim';
  if (stripped === 'settings') return 'Settings';
  if (stripped === 'batched-invoices') return 'Finance / Carrier Invoices';
  if (stripped.startsWith('batched-invoices/')) return 'Finance / Carrier Invoices / Invoices';
  // Batch posting (ADMIN-only). Explicit cases because the fallback title-caser would
  // render "Batch Posting / History / <uuid dropped>" for a batch, losing which screen it
  // is, and because these are finance's own words for these surfaces.
  /*
   * "Batched Invoice", not "BC365 Export".
   *
   * BC365 is Microsoft Dynamics 365 Business Central — the system finance imports the
   * AP/AR files into. It is OUR plumbing, and naming a screen after the system on the far
   * side of it tells the person using it nothing: legacy calls this Batched Invoice and so
   * does everyone who works it.
   *
   * The route keeps the internal name `batch-posting`, which is fine — it is a URL, not a
   * label. What was leaking was the vocabulary, and it leaked here.
   */
  if (stripped === 'batch-posting') return 'Finance / Batched Invoice';
  if (stripped === 'batch-posting/run') return 'Finance / Batched Invoice / Run';
  if (stripped === 'batch-posting/exceptions') return 'Finance / Batched Invoice / Held Documents';
  if (stripped === 'batch-posting/history') return 'Finance / Batched Invoice / History';
  if (stripped.startsWith('batch-posting/history/')) return 'Finance / Batched Invoice / Batch';
  if (stripped === 'batch-posting/insurers') return 'Finance / Batched Invoice / Insurer Accounts';
  if (stripped === 'batch-posting/shops') return 'Finance / Batched Invoice / Shop Accounts';
  // Admin (ADMIN-only) pages — label the id routes as New / Edit rather than
  // letting the raw UUID fall through to the title-caser.
  if (stripped === 'admin/pricing-rules') return 'Admin / Price Rules';
  if (stripped === 'admin/pricing-rules/new') return 'Admin / Price Rules / New';
  if (stripped.startsWith('admin/pricing-rules/')) return 'Admin / Price Rules / Edit';
  if (stripped === 'admin/groups') return 'Admin / Shop Groups';
  if (stripped === 'admin/groups/new') return 'Admin / Shop Groups / New';
  if (stripped.startsWith('admin/groups/')) return 'Admin / Shop Groups / Edit';
  // v2 preview sections (coming soon)
  if (stripped === 'quotes') return 'Quotes';
  if (stripped === 'quotes/new') return 'Quotes / New Quote';
  if (stripped === 'my-queue') return 'My Queue';
  if (stripped === 'messages') return 'Messages';
  if (stripped === 'knowledge-base') return 'Knowledge Base';
  // Fallback: title-case each segment, but drop id-looking (UUID) segments so an
  // unlabelled detail route never shows a raw id.
  return stripped
    .split('/')
    .filter((seg) => !UUID_RE.test(seg))
    .map((seg) => seg.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()))
    .join(' / ');
}

export function Topbar() {
  const { pathname } = useLocation();
  const [presence, setPresence] = useState<Presence>('available');
  // The global search + New Claim only belong on the dashboard; the real pages
  // (Claims Management, etc.) have their own, so hide them there to avoid dupes.
  const isDashboard = pathname === '/call-center-v2';
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const displayName = user?.name ?? 'Guest';
  const roleLabel = user ? roleLabels[user.role] : 'Not signed in';
  const initials =
    displayName
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?';

  const handleLogout = async () => {
    // Mirror ProfileMenu: don't let RequireAuth capture the current page as the
    // next login's redirect, revoke the session, then bounce to the login flow.
    sessionStorage.setItem(LOGGING_OUT_KEY, '1');
    sessionStorage.removeItem(REDIRECT_AFTER_LOGIN_KEY);
    await dispatch(logoutThunk());
    navigate('/', { replace: true });
  };

  return (
    <header
      className="flex h-[60px] shrink-0 items-center gap-3 border-b border-cc2-line bg-cc2-card px-6"
      style={{ fontFamily: 'var(--font-cc2-sans)' }}
    >
      <h1 className="text-[14.5px] font-semibold text-cc2-ink">
        {breadcrumbFromPath(pathname)}
      </h1>

      {isDashboard ? (
        <>
          <div className="ml-4 flex max-w-md flex-1 items-center gap-2 rounded-md border border-cc2-line bg-cc2-bg px-3 py-1.5">
            <svg
              className="size-4 text-cc2-muted-2"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              placeholder="Search quote/claim ID, customer, phone, VIN, policy #..."
              className="flex-1 bg-transparent text-[12.5px] text-cc2-ink placeholder:text-cc2-muted-2 focus:outline-none"
              style={{ fontFamily: 'var(--font-cc2-sans)' }}
            />
            <kbd
              className="rounded border border-cc2-line bg-cc2-card px-1.5 py-0.5 text-[10px] font-medium text-cc2-muted"
              style={{ fontFamily: 'var(--font-cc2-mono)' }}
            >
              ⌘K
            </kbd>
          </div>

          <Link
            to="/call-center/claims/new"
            className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-cc2-violet px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-cc2-violet/90"
          >
            <svg
              className="size-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Claim
          </Link>
        </>
      ) : (
        // Real pages have their own search + New Claim; a spacer keeps the
        // right-hand controls aligned without duplicating those actions.
        <div className="flex-1" aria-hidden="true" />
      )}

      {/* Agent presence belongs on the dashboard; hide it on the real pages
          to keep their topbar lean (per demo feedback). */}
      {isDashboard && (
        <PresencePill presence={presence} onChange={setPresence} />
      )}

      <button
        type="button"
        className="rounded-md border border-cc2-line bg-cc2-card px-2 py-1.5 text-[12px] font-medium text-cc2-ink hover:bg-cc2-line-2"
      >
        EN
      </button>

      <button
        type="button"
        aria-label="Region: Canada"
        className="flex size-8 items-center justify-center rounded-md border border-cc2-line bg-cc2-card text-base hover:bg-cc2-line-2"
      >
        🇨🇦
      </button>

      <button
        type="button"
        aria-label="Notifications"
        className="relative flex size-8 items-center justify-center rounded-md border border-cc2-line bg-cc2-card text-cc2-muted hover:bg-cc2-line-2"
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
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        <span className="absolute right-[-4px] top-[-4px] flex h-4 min-w-4 items-center justify-center rounded-full bg-cc2-danger px-1 text-[10px] font-semibold text-white">
          2
        </span>
      </button>

      <Dropdown
        align="right"
        panelClassName="w-44"
        trigger={({ toggle, isOpen }) => (
          <button
            type="button"
            onClick={toggle}
            aria-haspopup="menu"
            aria-expanded={isOpen}
            className="flex items-center gap-2 rounded-md border border-cc2-line bg-cc2-card px-2 py-1 hover:bg-cc2-line-2"
          >
            <span className="flex size-7 items-center justify-center rounded-full bg-cc2-violet-soft text-[11px] font-semibold uppercase text-cc2-violet">
              {initials}
            </span>
            <span className="flex flex-col items-start leading-tight">
              <span className="text-[12px] font-semibold text-cc2-ink">
                {displayName}
              </span>
              <span className="text-[10.5px] text-cc2-muted">{roleLabel}</span>
            </span>
            <svg
              className="size-3.5 text-cc2-muted-2"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}
      >
        {(close) => (
          <DropdownItem
            destructive
            onClick={() => {
              close();
              void handleLogout();
            }}
            leftIcon={
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            }
          >
            Log out
          </DropdownItem>
        )}
      </Dropdown>
    </header>
  );
}

function PresencePill({
  presence,
  onChange,
}: {
  presence: Presence;
  onChange: (next: Presence) => void;
}) {
  // Cycle through Available → Busy → Away → Available on click.
  // Real impl would be a dropdown; this gets the UX intent across for v2 preview.
  const handleClick = () => {
    const next: Presence =
      presence === 'available'
        ? 'busy'
        : presence === 'busy'
          ? 'away'
          : 'available';
    onChange(next);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`Presence: ${PRESENCE_LABEL[presence]} (click to change)`}
      className={cn(
        'flex items-center gap-2 rounded-full border border-cc2-line bg-cc2-card px-2.5 py-1 text-[12px] font-medium text-cc2-ink hover:bg-cc2-line-2',
      )}
    >
      <span className={cn('size-2 rounded-full', PRESENCE_DOT[presence])} />
      {PRESENCE_LABEL[presence]}
      <svg
        className="size-3.5 text-cc2-muted-2"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>
  );
}
