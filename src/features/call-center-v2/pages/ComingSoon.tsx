import { Link } from 'react-router-dom';

/**
 * Placeholder for every v2 route that isn't the Dashboard. This preview brings
 * only the Dashboard over; the rest of the v2 nav (Quotes, Claims, Queue,
 * Messages, etc.) resolves here via a wildcard child route so links land on a
 * clean "coming soon" panel inside the v2 shell instead of the global 404.
 */
export function ComingSoon() {
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center"
      style={{ fontFamily: 'var(--font-cc2-sans)' }}
    >
      <div className="flex size-14 items-center justify-center rounded-full bg-cc2-brand-soft text-cc2-brand">
        <svg
          className="size-7"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      </div>
      <div>
        <h2 className="text-[20px] font-semibold text-cc2-ink">Coming soon</h2>
        <p className="mt-1 max-w-sm text-[13.5px] text-cc2-muted">
          This section is part of the Call Center v2 redesign. Only the Dashboard
          is available in this preview so far.
        </p>
      </div>
      <Link
        to="/call-center-v2"
        className="rounded-md bg-cc2-ink px-4 py-2 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
