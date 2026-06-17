import { useState } from 'react';

interface AuditValueExpanderProps {
  /** Truncated, ready-to-render display string with ellipsis if needed. */
  display:   string;
  /** Full untruncated value the user can expand to. */
  full:      string;
  /** When false, the component renders just `display` without an expander
   *  affordance. Lets the caller use the same component unconditionally. */
  truncated: boolean;
  /** Optional className passthrough so the caller can size/colour the
   *  rendered value. */
  className?: string;
}

/**
 * Inline "Show more / Show less" expander for long non-JSON audit values.
 *
 * Replaces the previous hover-tooltip pattern, which had three problems:
 *   1. Broken on touch / mobile (no hover state)
 *   2. Slow on desktop (user has to hover each row to read)
 *   3. Prevents copy-paste — the tooltip is a `title` attribute, you
 *      can't select its text
 *
 * For JSON-shaped values the caller uses {@link JsonViewerModal} instead.
 */
export function AuditValueExpander({
  display,
  full,
  truncated,
  className,
}: AuditValueExpanderProps) {
  const [expanded, setExpanded] = useState(false);

  if (!truncated) {
    // Short value — no expander needed. Render as plain text so selection /
    // copy works without any extra UI.
    return <span className={className}>{display}</span>;
  }

  return (
    <span className={className}>
      <span className="whitespace-pre-wrap break-words">
        {expanded ? full : display}
      </span>
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="ml-1 inline-flex shrink-0 text-xs font-medium text-primary hover:underline focus-visible:underline focus-visible:outline-none"
        aria-expanded={expanded}
      >
        {expanded ? 'Show less' : 'Show more'}
      </button>
    </span>
  );
}
