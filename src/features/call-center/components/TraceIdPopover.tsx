import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAppSelector } from '../../../hooks/useAppStore';
import type { UserRole } from '../../auth/store/auth.types';

interface TraceIdPopoverProps {
  /** Audit row trace ID — typically the OTel / Pino correlation ID for
   *  the request that wrote the row. Null when the BE didn't capture one
   *  (legacy rows, system actions). */
  traceId: string | null;
}

/** Roles allowed to see the trace ID button + popover. INSURER and
 *  CUSTOMER deliberately excluded — leaking infra detail to external
 *  audiences would be a quiet info-disclosure. CSRs raise support
 *  tickets the most, so they get it too. */
const TRACE_ID_VISIBLE_ROLES: ReadonlySet<UserRole> = new Set<UserRole>([
  'CALL_CENTER_AGENT',
  'CSR',
  'MANAGER',
  'ADMIN',
  'WORKSHOP',
  'TECHNICIAN',
]);

/**
 * Discreet "ⓘ" affordance per audit row. When clicked, reveals a small
 * popover with the trace ID + a copy button. Hidden entirely from
 * INSURER and CUSTOMER per Sprint 3.11 design call — they get an
 * already-redacted view via the insurer mapper.
 *
 * Renders nothing when traceId is null (legacy rows / system actions).
 */
export function TraceIdPopover({ traceId }: TraceIdPopoverProps) {
  const role = useAppSelector((s) => s.auth.user?.role) ?? null;
  const [open, setOpen] = useState(false);
  /** 'right' anchors right-0, 'left' anchors left-0. Decided on open by
   *  measuring trigger geometry against the viewport so the popover
   *  never clips off-screen on narrow modals or mobile. */
  const [anchor, setAnchor] = useState<'right' | 'left'>('right');
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const triggerRef   = useRef<HTMLButtonElement | null>(null);

  // Close on outside-click + Escape so the popover behaves like a native
  // tooltip while still being keyboard-dismissable.
  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Pick the anchor side that won't clip the popover off-screen.
  // The 288px-wide popover (w-72) needs that much room horizontally;
  // if the trigger is < 288px from the right viewport edge, anchor
  // LEFT instead so the popover expands rightward inside the viewport.
  // Runs in a layout effect so the user never sees a frame of mis-anchored
  // popover before the swap.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const POPOVER_WIDTH = 288; // matches w-72 below
    const spaceRight = window.innerWidth - rect.left;
    setAnchor(spaceRight < POPOVER_WIDTH + 16 ? 'left' : 'right');
  }, [open]);

  // Role check FIRST — INSURER / CUSTOMER never see anything here, not
  // even a layout placeholder.
  if (!role || !TRACE_ID_VISIBLE_ROLES.has(role)) return null;

  // When traceId is missing but the role would see one, render an
  // invisible-but-same-size placeholder so rows with traceId and rows
  // without it don't reflow the right-aligned actor block by ~24px.
  if (!traceId) {
    return <span aria-hidden className="inline-block size-5" />;
  }

  async function copy() {
    if (!traceId) return;
    try {
      await navigator.clipboard.writeText(traceId);
      toast.success('Trace ID copied');
      setOpen(false);
    } catch {
      toast.error('Could not copy');
    }
  }

  return (
    <span ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-label={open ? 'Hide trace ID' : 'Show trace ID'}
        aria-expanded={open}
        className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
      >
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
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Trace ID"
          className={`absolute z-10 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-md border border-border bg-background p-3 text-xs shadow-lg ${anchor === 'left' ? 'left-0' : 'right-0'}`}
        >
          <p className="mb-1 font-semibold text-foreground">Trace ID</p>
          <p
            className="mb-2 select-all break-all rounded bg-secondary px-2 py-1.5 font-mono text-[11px] text-foreground"
            title="Click to select"
          >
            {traceId}
          </p>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">
              Quote this in support tickets
            </p>
            <button
              type="button"
              onClick={copy}
              className="rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-secondary"
            >
              Copy
            </button>
          </div>
        </div>
      )}
    </span>
  );
}
