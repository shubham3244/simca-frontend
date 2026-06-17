import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { claimsApi } from '../api/claims.api';
import {
  formatAuditTimestamp,
  formatAuditTimestampRelative,
  dayKeyOf,
  dayLabelOf,
} from '../../../utils/formatAuditTimestamp';
import {
  categoryOf,
  styleOf,
  type ChipTone,
  type CategoryIconKey,
} from '../utils/auditActionTaxonomy';
import {
  getChangeLines,
  isMeaningfulRawName,
  isInlineableObject,
  formatObjectInline,
  type ChangeLine,
} from '../utils/auditValueRenderer';
import {
  ClaimLogsFilters,
  EMPTY_FILTER_STATE,
  rowMatchesFilter,
  deriveRow,
  type LogsFilterState,
} from './ClaimLogsFilters';
import { JsonViewerModal } from './JsonViewerModal';
import { AuditValueExpander } from './AuditValueExpander';
import { TraceIdPopover } from './TraceIdPopover';
import type { AuditLogRow } from '../types/audit-log.types';

interface ClaimLogsModalProps {
  isOpen:    boolean;
  onClose:   () => void;
  controlNo: string | undefined;
}

/**
 * Sprint 3.11 — forensic-grade audit timeline.
 *
 * Replaces the v1 flat list with:
 *   - Filter strip (category chips + actor chips + search + date range)
 *   - Day separators (Today / Yesterday / dated header) for fast scroll
 *   - Per-row category badge + icon for at-a-glance scannability
 *   - Absolute timestamp (YYYY-MM-DD HH:MM:SS TZ) with relative tooltip
 *   - Raw field name surfaced as monospace badge next to the human label
 *     so a Manager or Dev can grep DB columns / backend logs
 *   - JSON values open in a dedicated viewer modal with copy-to-clipboard
 *   - Long non-JSON values get inline Show more / Show less
 *   - Trace ID accessible via a small ⓘ popover (role-gated, CSR+)
 *   - Same-save grouping (status_changed + claim.updated from one PATCH
 *     share a thin left connector line, since they share traceId)
 *   - Cursor pagination via "Load earlier" when the BE returns exactly
 *     200 rows
 */
export function ClaimLogsModal({ isOpen, onClose, controlNo }: ClaimLogsModalProps) {
  const [rows,         setRows]         = useState<AuditLogRow[]>([]);
  const [loadingFirst, setLoadingFirst] = useState(false);
  const [loadingMore,  setLoadingMore]  = useState(false);
  const [hasMore,      setHasMore]      = useState(false);
  const [filter,       setFilter]       = useState<LogsFilterState>(EMPTY_FILTER_STATE);
  const [json,         setJson]         = useState<{
    title:    string;
    subtitle: string;
    value:    unknown;
  } | null>(null);

  // Initial load on every fresh open. Reset filters too so a CSR opening
  // a different claim doesn't inherit the previous claim's filter state.
  useEffect(() => {
    if (!isOpen || !controlNo) return;
    let cancelled = false;
    setLoadingFirst(true);
    setRows([]);
    setHasMore(false);
    setFilter(EMPTY_FILTER_STATE);

    claimsApi
      .getAuditLog(controlNo)
      .then((items) => {
        if (cancelled) return;
        setRows(items);
        // BE caps page size at 200 — exactly-200 means "there might be
        // more". This is a probabilistic indicator (a long-tail claim
        // with exactly 200 rows would show the button uselessly once)
        // but that's better than silently hiding the cap from the user.
        setHasMore(items.length === 200);
      })
      .catch((err) => {
        if (cancelled) return;
        const message = (err as { message?: string })?.message ?? 'Failed to load claim logs';
        toast.error(message);
        onClose();
      })
      .finally(() => {
        if (!cancelled) setLoadingFirst(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, controlNo, onClose]);

  async function loadEarlier() {
    if (!controlNo || rows.length === 0) return;
    const oldest = rows[rows.length - 1];
    setLoadingMore(true);
    try {
      // Keyset cursor: forward BOTH the timestamp and the id of the
      // oldest row on this page. A timestamp-only cursor would silently
      // skip rows that share an exact createdAt (same-request audit
      // writes — e.g. claim.glass_added + claim.labour_added).
      const next = await claimsApi.getAuditLog(controlNo, oldest.timestamp, oldest.id);
      if (next.length === 0) {
        // BE returned the empty page — surface explicitly instead of
        // silently flipping hasMore to false (the user just clicked Load
        // earlier; they deserve acknowledgement).
        toast.success('No earlier entries — you have reached the start of the timeline');
      }
      setRows((prev) => [...prev, ...next]);
      setHasMore(next.length === 200);
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to load earlier entries';
      toast.error(message);
    } finally {
      setLoadingMore(false);
    }
  }

  // Pre-decorate each row with the fields the filter predicate needs
  // (category, actorId, dayKey, search haystack). Done once per `rows`
  // change so search keystrokes don't pay JSON.stringify(changes) × N
  // rows on every input event. Memoising the haystack is the single
  // biggest perf win for long-lived claims (200 rows × ~1 KB changes
  // payload each = 200 KB to stringify on every keystroke without
  // this).
  const derived = useMemo(() => rows.map(deriveRow), [rows]);

  // Apply filter predicate over the derived rows.
  const visible = useMemo(() => {
    return derived.filter((d) => rowMatchesFilter(d, filter)).map((d) => d.row);
  }, [derived, filter]);

  // Group visible rows by calendar day for the separator headers.
  const dayGroups = useMemo(() => groupByDay(visible), [visible]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Claim logs"
      maxWidth="2xl"
      // When the JSON viewer modal is open on top, suppress this modal's
      // own Escape handler so a single ESC closes ONLY the inner viewer
      // (not both stacked dialogs at once).
      closeOnEscape={json === null}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
        <ClaimLogsFilters rows={rows} state={filter} onChange={setFilter} />

        <div
          role="region"
          aria-label="Audit log entries"
          className="max-h-[55vh] min-h-0 flex-1 overflow-y-auto"
        >
          {loadingFirst && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Loading…
            </p>
          )}

          {!loadingFirst && rows.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No activity recorded for this claim yet.
            </p>
          )}

          {!loadingFirst && rows.length > 0 && visible.length === 0 && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <p>No entries match the current filters.</p>
              {hasMore && (
                // When the BE returned a full page (200 rows) and the
                // filter excludes ALL of them, there may be matching
                // rows beyond the loaded window. Surface that honestly
                // so the user doesn't conclude "no matches exist" when
                // really we just haven't fetched them yet.
                <p className="mt-1 text-xs">
                  Filter was applied to the most-recent {rows.length} entries only.{' '}
                  <button
                    type="button"
                    onClick={loadEarlier}
                    disabled={loadingMore}
                    className="font-medium text-primary hover:underline disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading earlier…' : 'Load earlier to widen the search'}
                  </button>
                </p>
              )}
              <button
                type="button"
                onClick={() => setFilter(EMPTY_FILTER_STATE)}
                className="mt-2 font-medium text-primary hover:underline focus-visible:underline focus-visible:outline-none"
              >
                Or clear filters
              </button>
            </div>
          )}

          {dayGroups.map(({ dayKey, dayLabel, entries }) => (
            <DayGroup
              key={dayKey}
              label={dayLabel}
              entries={entries}
              onOpenJson={(payload) => setJson(payload)}
            />
          ))}

          {!loadingFirst && hasMore && (
            <div className="mt-3 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={loadEarlier}
                isLoading={loadingMore}
              >
                Load earlier
              </Button>
            </div>
          )}

          {!loadingFirst && rows.length > 0 && !hasMore && (
            <p className="mt-4 text-center text-xs text-muted-foreground">
              End of timeline · {rows.length} entries
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {visible.length} of {rows.length} shown
          </p>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>

      {json && (
        <JsonViewerModal
          isOpen={true}
          onClose={() => setJson(null)}
          title={json.title}
          subtitle={json.subtitle}
          value={json.value}
        />
      )}
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Day group + entry rendering
// ─────────────────────────────────────────────────────────────────────────────

interface DayGroupData {
  dayKey:  string;
  dayLabel: string;
  entries: GroupedEntry[];
}

interface GroupedEntry {
  /** Set of audit rows that share a traceId within a 2-second window —
   *  rendered as a visually-clustered "one save" group. Length 1 for
   *  most entries. */
  rows:   AuditLogRow[];
}

function groupByDay(rows: AuditLogRow[]): DayGroupData[] {
  // Rows are newest-first from the BE; preserve that order.
  const groups: DayGroupData[] = [];
  let current: DayGroupData | null = null;
  for (const row of rows) {
    const key = dayKeyOf(row.timestamp);
    if (!current || current.dayKey !== key) {
      current = { dayKey: key, dayLabel: dayLabelOf(row.timestamp), entries: [] };
      groups.push(current);
    }
    // Same-save grouping: a new audit row joins the previous group when it
    // shares the same traceId AND the previous row's timestamp is within
    // 2 seconds. This catches the (status_changed + claim.updated) pair
    // from one PATCH while keeping unrelated rows separate.
    const lastEntry = current.entries[current.entries.length - 1];
    const lastRow   = lastEntry?.rows[lastEntry.rows.length - 1];
    const sameSave =
      lastRow &&
      row.traceId &&
      lastRow.traceId === row.traceId &&
      Math.abs(new Date(lastRow.timestamp).getTime() - new Date(row.timestamp).getTime()) < 2000;
    if (sameSave) {
      lastEntry.rows.push(row);
    } else {
      current.entries.push({ rows: [row] });
    }
  }
  return groups;
}

function DayGroup({
  label,
  entries,
  onOpenJson,
}: {
  label:   string;
  entries: GroupedEntry[];
  onOpenJson: (payload: { title: string; subtitle: string; value: unknown }) => void;
}) {
  return (
    <section className="mt-2 first:mt-0">
      <h3 className="sticky top-0 z-[1] bg-background py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </h3>
      <ul className="flex flex-col">
        {entries.map((entry, i) => (
          <EntryGroup key={entry.rows[0]?.id ?? i} rows={entry.rows} onOpenJson={onOpenJson} />
        ))}
      </ul>
    </section>
  );
}

function EntryGroup({
  rows,
  onOpenJson,
}: {
  rows: AuditLogRow[];
  onOpenJson: (payload: { title: string; subtitle: string; value: unknown }) => void;
}) {
  const grouped = rows.length > 1;
  // BE writes status_changed BEFORE claim.updated inside one PATCH but
  // returns the audit-log newest-first, so the same-save cluster arrives
  // [claim.updated, status_changed]. Reversing inside the cluster makes
  // the WRITE order read top-down so the user sees the cause (status
  // change) BEFORE the effect (the rest of the diff) — the natural
  // chronology of one save. The OUTER list stays newest-first; only
  // within-cluster order flips.
  const ordered = grouped ? [...rows].reverse() : rows;
  return (
    <li className={`relative border-b border-border last:border-b-0 ${grouped ? 'pl-3' : ''}`}>
      {grouped && (
        <span
          className="absolute left-0 top-3 bottom-3 w-0.5 rounded-full bg-primary/40"
          aria-hidden="true"
        />
      )}
      {ordered.map((row) => (
        <EntryRow key={row.id} row={row} onOpenJson={onOpenJson} />
      ))}
    </li>
  );
}

const BADGE_TONE_CLASSES: Record<ChipTone, string> = {
  blue:   'bg-blue-100   text-blue-800   ring-blue-200',
  purple: 'bg-purple-100 text-purple-800 ring-purple-200',
  green:  'bg-green-100  text-green-800  ring-green-200',
  indigo: 'bg-indigo-100 text-indigo-800 ring-indigo-200',
  amber:  'bg-amber-100  text-amber-800  ring-amber-200',
  gray:   'bg-gray-100   text-gray-800   ring-gray-200',
};

function EntryRow({
  row,
  onOpenJson,
}: {
  row: AuditLogRow;
  onOpenJson: (payload: { title: string; subtitle: string; value: unknown }) => void;
}) {
  const style = styleOf(row.action);
  const lines = getChangeLines(row.action, row.changes);
  const actorPrimary = row.actor.name || row.actor.email || row.actor.kind || 'system';
  const actorEmail   = row.actor.name && row.actor.email ? row.actor.email : null;

  return (
    <div className="flex gap-3 py-3">
      <div className="shrink-0 pt-1">
        <CategoryIcon iconKey={style.iconKey} tone={style.tone} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${BADGE_TONE_CLASSES[style.tone]}`}
          >
            {style.label}
          </span>
          <time
            dateTime={row.timestamp}
            title={formatAuditTimestampRelative(row.timestamp)}
            className="font-mono text-xs text-muted-foreground"
          >
            {formatAuditTimestamp(row.timestamp)}
          </time>
          <span className="ml-auto flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">·</span>
            <span className="font-medium text-foreground">{actorPrimary}</span>
            {actorEmail && (
              <span className="text-muted-foreground">&lt;{actorEmail}&gt;</span>
            )}
            <TraceIdPopover traceId={row.traceId} />
          </span>
        </div>
        <p className="mt-1 text-sm text-foreground">{row.title}</p>
        {lines.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1 border-l-2 border-border pl-3">
            {lines.map((line) => (
              <ChangeLineRow
                key={line.field}
                line={line}
                onOpenJson={(payload) => onOpenJson({
                  title:    payload.title,
                  subtitle: line.field,
                  value:    payload.value,
                })}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ChangeLineRow({
  line,
  onOpenJson,
}: {
  line: ChangeLine;
  onOpenJson: (payload: { title: string; value: unknown }) => void;
}) {
  const showFrom     = line.fromDisplay !== undefined && line.fromDisplay !== '—';
  const showRawChip  = isMeaningfulRawName(line.field, line.label);
  return (
    <li className="flex flex-col text-xs text-muted-foreground">
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="font-medium text-foreground">{line.label}</span>
        {showRawChip && (
          <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
            {line.field}
          </code>
        )}
      </div>
      <div className="ml-0 flex flex-wrap items-baseline gap-x-1">
        {showFrom && (
          <>
            <span className="text-muted-foreground">from</span>
            <JsonOrText
              json={line.fromJson}
              display={line.fromDisplay ?? '—'}
              full={line.fromFull ?? ''}
              truncated={line.fromTruncated ?? false}
              label={`${line.label} — previous`}
              onOpenJson={onOpenJson}
            />
            <span className="text-muted-foreground">→</span>
          </>
        )}
        <JsonOrText
          json={line.toJson}
          display={line.toDisplay}
          full={line.toFull}
          truncated={line.toTruncated}
          label={line.label}
          onOpenJson={onOpenJson}
        />
      </div>
    </li>
  );
}

/**
 * Renders a single side of a change line, picking the right affordance:
 *   - JSON-shaped & SMALL (≤ 3 primitive keys, ≤ ~200 chars stringified)
 *       → inline "key: value, key: value" — saves a modal trip for
 *         trivial payloads like { id, controlNo }
 *   - JSON-shaped & COMPLEX
 *       → "{…} View JSON" button opens the dedicated modal
 *   - Non-JSON
 *       → AuditValueExpander (inline Show more for long text)
 */
function JsonOrText({
  json,
  display,
  full,
  truncated,
  label,
  onOpenJson,
}: {
  json:      object | null | undefined;
  display:   string;
  full:      string;
  truncated: boolean;
  label:     string;
  onOpenJson: (payload: { title: string; value: unknown }) => void;
}) {
  if (json && isInlineableObject(json)) {
    return (
      <span className="font-mono text-foreground" title={JSON.stringify(json)}>
        {formatObjectInline(json)}
      </span>
    );
  }
  if (json) {
    return (
      <button
        type="button"
        onClick={() => onOpenJson({ title: label, value: json })}
        className="font-mono text-foreground underline-offset-2 hover:underline"
      >
        {'{…}'} View JSON
      </button>
    );
  }
  return (
    <AuditValueExpander
      display={display}
      full={full}
      truncated={truncated}
      className="text-foreground"
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Category icon
// ─────────────────────────────────────────────────────────────────────────────

const ICON_TONE_CLASSES: Record<ChipTone, string> = {
  blue:   'text-blue-500',
  purple: 'text-purple-500',
  green:  'text-green-500',
  indigo: 'text-indigo-500',
  amber:  'text-amber-500',
  gray:   'text-gray-500',
};

function CategoryIcon({ iconKey, tone }: { iconKey: CategoryIconKey; tone: ChipTone }) {
  const className = `size-5 shrink-0 ${ICON_TONE_CLASSES[tone]}`;
  // Tiny inline SVGs — no lucide dependency to keep this surface
  // dep-free. Each icon is a recognised metaphor for its category:
  //   pencil → edits, wrench → parts, receipt → invoice, mail → comms,
  //   shield → insurer, gear → system
  switch (iconKey) {
    case 'pencil':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
        </svg>
      );
    case 'wrench':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94L7.79 21.22a2.12 2.12 0 0 1-3-3l8.06-7.74a6 6 0 0 1 7.94-7.94l-3.77 3.77z" />
        </svg>
      );
    case 'receipt':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
          <path d="M16 8H8M16 12H8M13 16H8" />
        </svg>
      );
    case 'mail':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 7-10 6L2 7" />
        </svg>
      );
    case 'shield':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case 'gear':
    default:
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      );
  }
}

// Re-export the public hooks for tests / outside callers.
export { categoryOf };
