import { useMemo } from 'react';
import { Input } from '../../../components/ui/Input';
import {
  CATEGORY_ORDER,
  CATEGORY_STYLE,
  categoryOf,
  type AuditCategory,
} from '../utils/auditActionTaxonomy';
import { dayKeyOf } from '../../../utils/formatAuditTimestamp';
import type { AuditLogRow } from '../types/audit-log.types';

export interface LogsFilterState {
  /** Set of categories to show. Empty = show all (no chips pressed). */
  categories: ReadonlySet<AuditCategory>;
  /** Set of actor labels (email or kind fallback) to show. Empty = all. */
  actors:     ReadonlySet<string>;
  /** Case-insensitive substring search applied to title + change values
   *  + actor name + raw field names. Empty = no search. */
  search:     string;
  /** Optional date floor (inclusive). ISO string YYYY-MM-DD or empty. */
  dateFrom:   string;
  /** Optional date ceiling (inclusive). ISO string YYYY-MM-DD or empty. */
  dateTo:     string;
}

export const EMPTY_FILTER_STATE: LogsFilterState = {
  categories: new Set(),
  actors:     new Set(),
  search:     '',
  dateFrom:   '',
  dateTo:     '',
};

interface ClaimLogsFiltersProps {
  /** All rows currently loaded — drives the actor list. We don't fetch a
   *  separate actor index; the multi-select shows only actors present
   *  in the loaded data so the dropdown can't dangle on unknowns. */
  rows:    AuditLogRow[];
  state:   LogsFilterState;
  onChange: (next: LogsFilterState) => void;
}

/** Tone classes per chip — matches the audit-action category palette so
 *  pressing "Parts & labour" highlights in the same purple the per-row
 *  badges use. */
const CHIP_TONE_CLASSES: Record<string, { off: string; on: string }> = {
  blue:    { off: 'border-blue-200    text-blue-700    hover:bg-blue-50',
             on:  'border-blue-500    bg-blue-100      text-blue-900' },
  purple:  { off: 'border-purple-200  text-purple-700  hover:bg-purple-50',
             on:  'border-purple-500  bg-purple-100    text-purple-900' },
  green:   { off: 'border-green-200   text-green-700   hover:bg-green-50',
             on:  'border-green-500   bg-green-100     text-green-900' },
  indigo:  { off: 'border-indigo-200  text-indigo-700  hover:bg-indigo-50',
             on:  'border-indigo-500  bg-indigo-100    text-indigo-900' },
  amber:   { off: 'border-amber-200   text-amber-700   hover:bg-amber-50',
             on:  'border-amber-500   bg-amber-100     text-amber-900' },
  gray:    { off: 'border-gray-200    text-gray-700    hover:bg-gray-50',
             on:  'border-gray-400    bg-gray-200      text-gray-900' },
};

export function ClaimLogsFilters({ rows, state, onChange }: ClaimLogsFiltersProps) {
  const actors = useMemo(() => {
    // Identity key is actor.userId where present — two distinct users
    // with the same display name (rare but real) must remain distinct
    // chips. Falls back to the email/kind label only for SYSTEM /
    // legacy rows that have no userId.
    const seen = new Map<string, { id: string; label: string; count: number }>();
    for (const row of rows) {
      const label =
        row.actor.name ||
        row.actor.email ||
        row.actor.kind ||
        'unknown';
      const id = row.actor.userId ?? label;
      const existing = seen.get(id);
      if (existing) existing.count += 1;
      else seen.set(id, { id, label, count: 1 });
    }
    return Array.from(seen.values()).sort((a, b) => b.count - a.count);
  }, [rows]);

  function toggleCategory(cat: AuditCategory) {
    const next = new Set(state.categories);
    if (next.has(cat)) next.delete(cat);
    else next.add(cat);
    onChange({ ...state, categories: next });
  }

  function toggleActor(id: string) {
    const next = new Set(state.actors);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...state, actors: next });
  }

  function clearAll() {
    onChange(EMPTY_FILTER_STATE);
  }

  const hasAnyFilter =
    state.categories.size > 0 ||
    state.actors.size > 0 ||
    state.search.length > 0 ||
    state.dateFrom.length > 0 ||
    state.dateTo.length > 0;

  return (
    <div className="flex flex-col gap-3 border-b border-border bg-background pb-3">
      {/* Category chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Category
        </span>
        {CATEGORY_ORDER.map((cat) => {
          const style    = CATEGORY_STYLE[cat];
          const pressed  = state.categories.has(cat);
          const tone     = CHIP_TONE_CLASSES[style.tone] ?? CHIP_TONE_CLASSES.gray;
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={pressed}
              onClick={() => toggleCategory(cat)}
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${pressed ? tone.on : tone.off}`}
            >
              {style.label}
            </button>
          );
        })}
      </div>

      {/* Actor multi-select (chips), search, date range */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Actor
          </span>
          {actors.length === 0 && (
            <span className="text-xs text-muted-foreground">—</span>
          )}
          {actors.slice(0, 8).map((a) => {
            const pressed = state.actors.has(a.id);
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={pressed}
                onClick={() => toggleActor(a.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition ${pressed
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:bg-secondary'}`}
                title={a.label}
              >
                <span className="max-w-[12rem] truncate">{a.label}</span>
                <span className="text-[10px] text-muted-foreground">{a.count}</span>
              </button>
            );
          })}
          {actors.length > 8 && (
            <span className="text-xs text-muted-foreground">
              +{actors.length - 8} more
            </span>
          )}
        </div>
      </div>

      {/* Search + date range row */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Input
          type="search"
          placeholder="Search title, field name, value, actor…"
          value={state.search}
          onChange={(e) => onChange({ ...state, search: e.target.value })}
          className="flex-1"
          aria-label="Search audit log"
        />
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={state.dateFrom}
            onChange={(e) => onChange({ ...state, dateFrom: e.target.value })}
            className="w-36"
            aria-label="From date"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="date"
            value={state.dateTo}
            onChange={(e) => onChange({ ...state, dateTo: e.target.value })}
            className="w-36"
            aria-label="To date"
          />
        </div>
        {hasAnyFilter && (
          <button
            type="button"
            onClick={clearAll}
            className="shrink-0 text-xs font-medium text-primary hover:underline focus-visible:underline focus-visible:outline-none"
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Decorated row with pre-computed fields the filter predicate uses.
 * Building it once per `rows` change (not once per keystroke) turns
 * the filter loop from O(N × changes-size) into O(N).
 */
export interface DerivedRow {
  row:       AuditLogRow;
  category:  AuditCategory;
  /** Stable identity for the actor — userId when available, otherwise
   *  the display-label fallback. */
  actorId:   string;
  /** Viewer-local YYYY-MM-DD calendar day (NOT UTC). Aligns with the
   *  day-separator labels in the modal so date filters and headers
   *  agree on what "June 9" means. */
  dayKey:    string;
  /** Lowercased, pre-joined search corpus. Includes title + action
   *  string (canonical event name like "claim.work_order_sent_email"
   *  — what a power user actually greps for) + actor identity +
   *  stringified changes payload. */
  haystack:  string;
}

/** Project one row into its decorated form. Cheap (single JSON.stringify
 *  per row per load) and amortised across all filter evaluations. */
export function deriveRow(row: AuditLogRow): DerivedRow {
  const label = row.actor.name || row.actor.email || row.actor.kind || 'unknown';
  return {
    row,
    category: categoryOf(row.action),
    actorId:  row.actor.userId ?? label,
    dayKey:   dayKeyOf(row.timestamp),
    haystack: [
      row.title,
      row.action,
      row.actor.name,
      row.actor.email,
      row.actor.kind,
      JSON.stringify(row.changes ?? ''),
    ].filter(Boolean).join(' ').toLowerCase(),
  };
}

/**
 * Pure predicate — given a DerivedRow + the active filter state,
 * returns true when the row should be visible. Pulled out of the
 * component so it can be unit tested independently.
 *
 * Sprint 3.11 review fix: date comparison uses the derived dayKey
 * (viewer-local) rather than `timestamp.slice(0, 10)` (which is UTC).
 * Without this fix, an EDT viewer with `From=2026-06-09` would EXCLUDE
 * a row at 2026-06-09 23:30 EDT (= 2026-06-10 03:30 UTC) even though
 * the day-separator above the row reads "Today, 2026-06-09".
 */
export function rowMatchesFilter(
  derived: DerivedRow,
  state:   LogsFilterState,
): boolean {
  if (state.categories.size > 0) {
    if (!state.categories.has(derived.category)) return false;
  }
  if (state.actors.size > 0) {
    if (!state.actors.has(derived.actorId)) return false;
  }
  if (state.dateFrom) {
    if (derived.dayKey < state.dateFrom) return false;
  }
  if (state.dateTo) {
    if (derived.dayKey > state.dateTo) return false;
  }
  if (state.search.trim()) {
    const needle = state.search.trim().toLowerCase();
    if (!derived.haystack.includes(needle)) return false;
  }
  return true;
}
