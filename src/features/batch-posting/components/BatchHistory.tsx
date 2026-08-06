import { useState } from 'react';

import { cn } from '../../../utils/cn';
import type {
  BatchFileSummary,
  BatchHistoryQuery,
  BatchHistoryRow,
  UploadBacklog,
} from '../types';
import { parseAmount, plural } from '../format';
import {
  Banner,
  IcChevron,
  IcLock,
  IcPlay,
  IcSearch,
  bpBtnGhost,
  bpBtnPrimary,
  bpBtnSm,
  bpCard,
  bpCardAct,
  bpCardHead,
  bpCardSub,
  bpCardTitle,
  bpCrumb,
  bpEmpty,
  bpEmptyIcon,
  bpEmptySub,
  bpEmptyTitle,
  bpScroll,
} from './BatchPostingShared';

/**
 * Batch history — the finance record of every BC365 export run.
 *
 * Two questions it has to answer at a glance: DID THIS RUN GET UPLOADED, and WHY IS THIS
 * ONE VOIDED. The second matters because an operator void and a system abort are the same
 * status in the data (`VOIDED`) and mean opposite things — one is retryable, one never is.
 *
 * Purely presentational. Filtering, search and paging are SERVER-side and travel back up
 * through `onQueryChange`: the export runs twice weekly, so within a year the stranded
 * batch this screen exists to catch has fallen off the first page, and a browser-side
 * filter would quietly stop finding it exactly when it starts to matter.
 */

// ── Props ────────────────────────────────────────────────────────────────────

export interface BatchHistoryProps {
  /** One page of runs, newest first — already ordered and filtered by the server. */
  items: BatchHistoryRow[];
  /** Rows matching the CURRENT query across the whole table, not `items.length`. */
  total: number;
  /**
   * Whole-table un-uploaded figure straight from the API. Never recounted from `items`:
   * under any filter or past page 1 a recount reads as authoritative and is wrong in the
   * direction that hides the problem.
   */
  backlog: UploadBacklog;
  /** The query these `items` were fetched with — the chips and pager render from it. */
  query: BatchHistoryQuery;
  /**
   * Receives the COMPLETE next query, not a patch. The "All" chip has to clear three keys
   * at once, and a patch of `{ status: undefined }` only clears anything if the caller
   * spreads rather than assigns — too subtle a contract to rely on.
   */
  onQueryChange: (next: BatchHistoryQuery) => void;
  /** Must equal the `take` the page sends, or the pager's skip arithmetic drifts. */
  pageSize?: number;
  /** Days a finished run may go unconfirmed before "Not yet" turns amber. */
  agedUploadDays?: number;
  /**
   * Start time of the OLDEST run in the table, for "438 runs since 4 Feb 2022". Cannot be
   * derived here — this page holds the newest runs — and there is no API field for it, so
   * the footer drops the clause when it is absent rather than dating the table wrongly.
   */
  earliestStartedAt?: string | null;
  onOpen?: (row: BatchHistoryRow) => void;
  onRun?: () => void;
  /** Renders the breadcrumb's first crumb as a link when supplied. */
  onBack?: () => void;
}

// ── Local styles ─────────────────────────────────────────────────────────────
// Only rules the shared file does not already own. Everything structural (card, buttons,
// banner, empty block) is imported so the contrast split cannot drift.

/** `.pill` — a status badge. Not in the shared file: nothing else uses these four tones. */
const pill =
  'inline-flex items-center gap-[5px] whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11px] font-bold';

/** `.chip` — a filter toggle. `aria-pressed` carries the state; the class follows it. */
const chip =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-[13px] py-1.5 text-[12.5px] font-semibold ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bp-brand';
const chipOff = 'border-bp-line bg-white text-bp-ink-2';
const chipOn  = 'border-[#BCD3FF] bg-bp-brand-soft text-bp-brand-2';

/** `.thead` — sticky resolves against `.tscroll` below, never the viewport. */
const th =
  'sticky top-0 z-[5] border-b border-bp-line bg-[#F5F8FC] py-[13px] text-left ' +
  'text-[10.5px] font-bold tracking-[.05em] text-bp-muted uppercase';

/** `.reason code` — a machine string; nowrap so it never breaks mid-token. */
const reasonCode =
  'whitespace-nowrap rounded-[4px] bg-[#EEF2F7] px-[5px] py-px font-bp-mono text-[11.5px]';

/**
 * The grid's `gap:14px` applied on both axes, so the void annotation sat 14px below the
 * cells it belongs to plus its own 3px. Rebuilt as cell padding here.
 */
const REASON_PT = 'pt-[17px]';

/**
 * The empty-state glyph is a CHART, not `IcArchive`. Archive is the right metaphor for the
 * history record and the wrong one here: this state is "no run has ever produced a figure",
 * so the mock draws axes with nothing plotted on them. Local because the shared icon set is
 * closed to me and a rotated/composed glyph cannot make this shape.
 */
const IcChart = ({ s = 26 }: { s?: number }) => (
  <svg
    width={s}
    height={s}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    aria-hidden
  >
    <path d="M3 3v18h18" />
    <path d="M7 15l4-4 3 3 5-6" />
  </svg>
);

// ── Formatting ───────────────────────────────────────────────────────────────

const dateStr  = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const timeStr  = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const daysSince = (iso: string) =>
  Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

/**
 * `−198,430.00` — signed, no currency glyph, and a real U+2212 MINUS.
 *
 * Deliberately not `money()`: this is a control total whose only job is to reconcile
 * against the CSV, the sign is the side (AP negative, AR positive) rather than a
 * credit, and a `$` on a US_AP row would be asserting a currency the file does not state.
 * `controlTotal` arrives as a Decimal STRING, so it is parsed rather than compared.
 */
function signedTotal(amount: string): string {
  const v = parseAmount(amount);
  return (v < 0 ? '−' : '+') + Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * "took 4s" / "stopped after 2s". Derived, because the API has no `durationMs`.
 *
 * `null` while a run is still going: `Date.now() − startedAt` would render a duration that
 * grows every re-render on a row whose run has not finished, which reads as a fact.
 */
function durationLabel(row: BatchHistoryRow): string | null {
  if (row.finishedAt === null) return null;
  const ms = new Date(row.finishedAt).getTime() - new Date(row.startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const verb = row.itemCount === 0 ? 'stopped after' : 'took';
  return `${verb} ${Math.round(ms / 1000)}s`;
}

/**
 * ABORTED is a UI LABEL derived from `voidOrigin === 'SYSTEM_ABORT'`. It is NOT a member of
 * `BatchStatus` and the API can never return it — never compare a status against it.
 *
 * Branching on `voidOrigin` and not on `status` is the whole point: an operator void and an
 * abort are both `VOIDED`, and telling finance a run can be retried when a safety check
 * refused the calculation sends them round the loop for nothing.
 */
function statusOf(row: BatchHistoryRow): { label: string; tone: string } {
  if (row.status === 'VOIDED' && row.voidOrigin === 'SYSTEM_ABORT')
    return { label: 'ABORTED', tone: 'bg-bp-danger-soft text-bp-danger' };
  if (row.status === 'VOIDED') return { label: 'VOIDED',  tone: 'bg-[#EEF2F7] text-bp-muted' };
  if (row.status === 'FAILED') return { label: 'FAILED',  tone: 'bg-bp-danger-soft text-bp-danger' };
  if (row.status === 'PARTIAL') return { label: 'PARTIAL', tone: 'bg-bp-warn-soft text-bp-warn-text' };
  // RUNNING gets its own branch rather than falling through: the mock has no in-flight row,
  // and a default of COMPLETED would label a run that has not finished as a success.
  if (row.status === 'RUNNING') return { label: 'RUNNING', tone: 'bg-bp-brand-soft text-bp-brand-2' };
  return { label: 'COMPLETED', tone: 'bg-bp-ok-soft text-bp-ok-text' };
}

// ── Filters ──────────────────────────────────────────────────────────────────

type FilterId = 'all' | 'notUploaded' | 'voided' | 'recent';

/**
 * Each chip builds the next query from scratch, carrying only `q` and `take` forward. That
 * is how "All" clears three server filters without relying on `undefined` surviving a
 * merge, and it makes the chips mutually exclusive, which is what a single `aria-pressed`
 * chip claims to be.
 *
 * "Voided" also returns aborts — an abort IS a voided batch — which is correct: an operator
 * scanning for voids wants both.
 */
const FILTERS: ReadonlyArray<{
  id: FilterId;
  label: string;
  next: (q: BatchHistoryQuery) => BatchHistoryQuery;
}> = [
  { id: 'all',         label: 'All',           next: (q) => ({ q: q.q, take: q.take, skip: 0 }) },
  { id: 'notUploaded', label: 'Not uploaded',  next: (q) => ({ q: q.q, take: q.take, uploaded: 'no', skip: 0 }) },
  { id: 'voided',      label: 'Voided',        next: (q) => ({ q: q.q, take: q.take, status: 'VOIDED', skip: 0 }) },
  { id: 'recent',      label: 'Last 30 days',  next: (q) => ({ q: q.q, take: q.take, sinceDays: 30, skip: 0 }) },
];

/**
 * Which chip reads as pressed. Ordered, not exhaustive: the page may hold a query no chip
 * can produce (a hand-built link, a restored URL), and lighting up the closest chip is a
 * smaller lie than lighting up "All" while a filter is active.
 */
function activeFilter(q: BatchHistoryQuery): FilterId {
  if (q.status === 'VOIDED') return 'voided';
  if (q.uploaded === 'no') return 'notUploaded';
  if (q.sinceDays !== undefined) return 'recent';
  return 'all';
}

function isFiltered(q: BatchHistoryQuery): boolean {
  return (
    q.status !== undefined ||
    q.uploaded !== undefined ||
    q.sinceDays !== undefined ||
    (q.q ?? '') !== ''
  );
}

// ── Component ────────────────────────────────────────────────────────────────

export function BatchHistory({
  items,
  total,
  backlog,
  query,
  onQueryChange,
  pageSize = 25,
  agedUploadDays = 7,
  earliestStartedAt = null,
  onOpen,
  onRun,
  onBack,
}: BatchHistoryProps) {
  // The input is a draft until submitted: a keystroke-per-request search over a table this
  // deep is a request storm, and each round trip would reorder the rows under the cursor.
  const [draft, setDraft] = useState(query.q ?? '');

  // Re-seeded when the page changes `q` from OUTSIDE — "Clear filters", a restored URL,
  // the backlog banner's "Show only these". Adjusted during render rather than in an
  // effect: an effect would paint the stale draft first and then correct it, so a cleared
  // search would visibly flash the old term back at the operator. This is React's
  // documented pattern for state derived from props, and the extra render it schedules
  // happens before the browser paints anything.
  const [lastAppliedQ, setLastAppliedQ] = useState(query.q);
  if (query.q !== lastAppliedQ) {
    setLastAppliedQ(query.q);
    setDraft(query.q ?? '');
  }

  const filtered = isFiltered(query);

  /**
   * State 3 — nothing has ever run. Distinct from "nothing matched", and the distinction is
   * load-bearing: pressing "Voided" on a healthy table would otherwise announce that no
   * batch has ever run while hundreds sit one chip away. This card carries no head and no
   * filter bar, because there is nothing yet to filter.
   */
  if (total === 0 && !filtered) {
    return (
      <div className={bpCard}>
        <div className={bpEmpty}>
          <div className={bpEmptyIcon}><IcChart /></div>
          <div className={bpEmptyTitle}>No batches have been run yet</div>
          <div className={bpEmptySub}>
            Every run is recorded here — what it emitted, the files it produced, and whether
            it reached BC365. Running twice a week is the normal rhythm.
          </div>
          <button type="button" className={cn(bpBtnPrimary, 'mx-auto')} onClick={onRun}>
            Run a batch
          </button>
        </div>
      </div>
    );
  }

  const active = activeFilter(query);
  const showBacklog = backlog.count > 0;

  // Clamp before anything renders: a filter that shortens the table leaves a stale skip
  // behind, and the page would draw an empty body under a live header above a footer
  // reading "Page 4 of 2".
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor((query.skip ?? 0) / pageSize) + 1), pageCount);
  const goToPage = (next: number) =>
    onQueryChange({ ...query, skip: (next - 1) * pageSize });

  const submitSearch = () => {
    const q = draft.trim();
    onQueryChange({ ...query, q: q === '' ? undefined : q, skip: 0 });
  };

  return (
    <div className={bpCard}>
      <div className={bpCardHead}>
        <div>
          <div className={bpCrumb}>
            {onBack ? (
              <button
                type="button"
                className="cursor-pointer font-semibold text-bp-brand hover:text-bp-brand-2"
                onClick={onBack}
              >
                Batch posting
              </button>
            ) : (
              <span className="font-semibold">Batch posting</span>
            )}
            <IcChevron s={13} className="text-bp-muted-2" />
            Batch history
          </div>
          <h3 className={bpCardTitle}>Batch history</h3>
          <p className={bpCardSub}>
            Every run, newest first. Click a row to open its documents and files.
          </p>
        </div>
        <div className={bpCardAct}>
          <button type="button" className={cn(bpBtnPrimary, bpBtnSm)} onClick={onRun}>
            <IcPlay s={14} /> Run a batch
          </button>
        </div>
      </div>

      {/*
        State 2 — the one thing only history can catch. Leads with the AGE because that is
        the reason to act; the count is context. Figures come from the API's whole-table
        `backlog`, so they stay true on page 9 and under any filter.
      */}
      {showBacklog && (
        <Banner tone="warn" className="mx-6 mt-[18px]">
          <>
            <b>
              A finished batch has been waiting{' '}
              {plural(backlog.oldestDays, 'day', 'days')} to be marked uploaded.
            </b>{' '}
            {backlog.count} {backlog.count === 1 ? 'batch is' : 'batches are'} still not
            confirmed, and their documents can’t be re-exported while they sit here — import
            the files into BC365 and confirm, or void them to send the documents back to the
            pool.{' '}
            {/*
              Lands on a filter the operator can SEE: the chip below goes pressed and the bar
              stays on screen, so the view they end up in is legible as a filtered one and
              reversible from the same place.
            */}
            <button
              type="button"
              className="cursor-pointer font-semibold text-bp-brand underline-offset-2 hover:underline"
              onClick={() => onQueryChange(FILTERS[1].next(query))}
            >
              Show only these →
            </button>
          </>
        </Banner>
      )}

      {/* `.tbar` — takes a top border only under the banner; otherwise the card head's own
          hairline already separates it. */}
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 border-b border-bp-line-2 bg-[#FAFBFD] px-6 py-[13px]',
          showBacklog && 'mt-[18px] border-t border-bp-line-2',
        )}
        role="group"
        aria-label="Filter runs"
      >
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={cn(chip, active === f.id ? chipOn : chipOff)}
            aria-pressed={active === f.id}
            onClick={() => onQueryChange(f.next(query))}
          >
            {f.label}
          </button>
        ))}

        {/*
          Finance arrives by document, not by run — "which run did claim 2000016 go out in?".
          A match returns the RUN CONTAINING it, and neither the control no. nor the document
          no. is a column here, so the placeholder says so outright rather than leaving the
          operator hunting for the value they typed.
        */}
        <form
          role="search"
          className="relative ml-auto min-w-[260px] flex-1"
          onSubmit={(e) => { e.preventDefault(); submitSearch(); }}
        >
          <IcSearch
            s={14}
            className="pointer-events-none absolute top-1/2 left-[9px] -translate-y-1/2 text-bp-muted-2"
          />
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={submitSearch}
            placeholder="Find the run containing a control no. or document"
            aria-label="Find the run containing a control number or document"
            className={cn(
              'w-full rounded-lg border border-bp-line bg-white py-[7px] pr-[11px] pl-[30px]',
              'text-[12.5px] text-bp-ink',
              'focus:border-bp-brand focus:shadow-[0_0_0_3px_var(--bp-brand-soft)] focus:outline-none',
            )}
          />
        </form>
      </div>

      {/* `.tscroll` — the ONLY reason the sticky header works. Also owns the horizontal
          overflow, so a squeeze scrolls the table instead of the page. */}
      <div className={cn(bpScroll, 'max-h-[460px]')}>
        {/*
          The column budget is 160+132+96+210+126 = 724, measured against this container's
          USABLE width — the vertical scrollbar takes ~23px of it. FILES gets the remainder
          with 210px as its floor: on a bare `1fr` it collapses against five fixed tracks and
          "1,048 rows" breaks mid-phrase.
        */}
        <table className="w-full min-w-[724px] table-fixed text-[13px]">
          <colgroup>
            <col className="w-[160px]" />
            <col className="w-[132px]" />
            <col className="w-[96px]" />
            <col />
            <col className="w-[126px]" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={cn(th, 'pr-[14px] pl-6')}>
                {/* Started is the sort key, and the only one — mark it rather than leaving
                    the ordering implicit. */}
                <span className="inline-flex items-center gap-1">
                  Started <IcChevron s={11} className="rotate-90 text-bp-muted-2" />
                </span>
              </th>
              <th scope="col" className={cn(th, 'pr-[14px]')}>Status</th>
              <th scope="col" className={cn(th, 'pr-[14px] text-right')}>Documents</th>
              <th scope="col" className={cn(th, 'pr-[14px]')}>Files</th>
              <th scope="col" className={cn(th, 'pr-6')}>Uploaded</th>
            </tr>
          </thead>

          {items.map((row) => {
            const st = statusOf(row);
            const held = row.consideredCount - row.itemCount;
            const voided = row.status === 'VOIDED';
            const aborted = voided && row.voidOrigin === 'SYSTEM_ABORT';
            // `files` is absent on an abort (it voids before writing) but NOT reliably absent
            // on a plain void or a failure — nothing deletes those rows. So the two phrases
            // below branch on STATUS, and `?? []` keeps an unguarded read from throwing above
            // every branch and taking the whole row with it.
            const files: BatchFileSummary[] = row.files ?? [];
            // Two DIFFERENT facts, and the earlier version collapsed them: it tested
            // `files.length === 0` first, so every voided batch read "No files" — losing
            // exactly the distinction the comment below it describes.
            //
            //   never written  an abort voids BEFORE persistFiles runs, so there is
            //                  genuinely nothing, and a failed run that threw early is the
            //                  same
            //   nullified      a voided batch's files WERE written and are no longer a
            //                  deliverable; the server now refuses to serve them, because
            //                  the documents went back to the pool and the next run
            //                  exports them
            const neverWritten = aborted || (row.status === 'FAILED' && files.length === 0);
            const nullified    = !neverWritten && (voided || row.status === 'FAILED' || files.length === 0);
            const stale = !row.uploadedTo365 && daysSince(row.startedAt) >= agedUploadDays;
            const duration = durationLabel(row);

            // Rendered under the cells, spanning the full width. Inside the 126px UPLOADED
            // track it wrapped to five lines and doubled the row height, which defeats a
            // table built for scanning.
            const reason =
              voided && row.notes
                ? aborted
                  ? <>Stopped by a safety check — <code className={reasonCode}>{row.notes}</code>. Re-running would not have helped.</>
                  : <>Voided by an operator — “{row.notes}”. Documents went back to the pool.</>
                : row.status === 'FAILED' && row.notes
                  // A failure is not an abort: the run threw, the reaper releases its
                  // documents, and a new run may well succeed. Silence here would read the
                  // same as the refusal above, which is the one conflation this screen exists
                  // to prevent. "Nothing reached BC365" — not "nothing was exported", which
                  // would overstate what is known about the files.
                  ? <>The run stopped on an error — <code className={reasonCode}>{row.notes}</code>. Nothing reached BC365; its documents are released for a later run.</>
                  : null;

            // Vertical padding moves to the annotation when there is one, so the hairline
            // closes the LOGICAL row rather than cutting between its two lines.
            const cell = cn('align-middle pt-[13px]', reason ? 'pb-0' : 'pb-[13px] border-b border-bp-line-2');
            const open = () => onOpen?.(row);

            return (
              // One <tbody> per run: legal, and it lets the annotation share the row's hover
              // without becoming a second tab stop. THE ROW IS THE CONTROL — a trailing
              // "Open →" would be a redundant second affordance and 110px that FILES needs.
              <tbody key={row.id} className="group">
                <tr
                  role="button"
                  tabIndex={0}
                  className={cn(
                    'cursor-pointer group-hover:bg-[#FAFBFD]',
                    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bp-brand',
                  )}
                  onClick={open}
                  onKeyDown={(e) => {
                    // Space would scroll the container out from under the row it activates.
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
                  }}
                >
                  {/* Runs are identified by START TIME. There is no batch number and no
                      actor — never render "by …", and never surface the UUID as an id. */}
                  <td className={cn(cell, 'pr-[14px] pl-6 font-semibold text-bp-ink')}>
                    {dateStr(row.startedAt)}, {timeStr(row.startedAt)}
                    <span className="mt-0.5 block text-[11.5px] font-normal text-bp-muted">
                      {row.trigger === 'MANUAL' ? 'Manual' : row.trigger}
                      {duration ? ` · ${duration}` : ''}
                    </span>
                  </td>

                  <td className={cn(cell, 'pr-[14px]')}>
                    {/* PARTIAL never stands alone — glossed in place with what it cost.
                        Weight-only de-emphasis on the gloss, never opacity: that composites
                        --bp-warn-text toward its own background and fails AA. */}
                    <span
                      className={cn(pill, st.tone)}
                      title={
                        row.status === 'PARTIAL' && held > 0
                          ? `The run finished; ${plural(held, 'document', 'documents')} ${held === 1 ? 'was' : 'were'} held back and will go out in a later run.`
                          : undefined
                      }
                    >
                      {st.label}
                      {row.status === 'PARTIAL' && held > 0 && (
                        <span className="font-semibold">· {held} held back</span>
                      )}
                    </span>
                  </td>

                  {/* Emitted of CONSIDERED — a real column, not included + excluded, which
                      omits entries the run could not prepare at all. */}
                  <td className={cn(cell, 'pr-[14px] text-right')}>
                    {row.itemCount} of {row.consideredCount}
                  </td>

                  {/* The reconciliation evidence: side, row count and signed control total.
                      "No files" and "Files no longer valid" are DIFFERENT FACTS and never
                      share a dash — one says nothing was written, the other says something
                      was and importing it now would post the same money twice. */}
                  <td className={cn(cell, 'pr-[14px]')}>
                    {neverWritten ? (
                      <span className="text-[12px] text-bp-muted italic">No files</span>
                    ) : nullified ? (
                      <span className="text-[12px] text-bp-muted italic">Files no longer valid</span>
                    ) : (
                      <span className="flex flex-col gap-[3px] text-[12px] text-bp-ink-2">
                        {files.map((f) => (
                          <span key={f.fileType} className="flex items-baseline gap-[7px]">
                            <span className="font-bp-mono font-semibold whitespace-nowrap text-bp-ink">
                              {f.fileType}
                            </span>
                            <span className="tabular-nums whitespace-nowrap text-bp-muted">
                              {f.rowCount.toLocaleString('en-US')} {f.rowCount === 1 ? 'row' : 'rows'}
                            </span>
                            {/* AP is negative and AR positive; equal row counts across the
                                two are normal, so nothing here asserts a relationship. */}
                            <span
                              className={cn(
                                'ml-auto tabular-nums font-semibold whitespace-nowrap',
                                parseAmount(f.controlTotal) < 0 && 'text-bp-danger',
                              )}
                            >
                              {signedTotal(f.controlTotal)}
                            </span>
                          </span>
                        ))}
                      </span>
                    )}
                  </td>

                  {/*
                    THE KEY COLUMN — the only place an un-uploaded batch surfaces at all.
                    "Not yet" always carries its age, because the age is the whole signal.
                    "Never" is reserved for runs that will never be uploaded: a batch run
                    today is not yet, which is a different fact.
                  */}
                  <td className={cn(cell, 'pr-6')}>
                    {row.uploadedTo365 ? (
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#5B37B7]">
                        {/* Violet, the colour of the irreversible commit that produced it.
                            No --bp-* token holds this value. */}
                        <IcLock s={13} />
                        {row.uploadedAt
                          ? `${shortDate(row.uploadedAt)}, ${timeStr(row.uploadedAt)}`
                          : 'Uploaded'}
                      </span>
                    ) : voided || row.status === 'FAILED' ? (
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-normal text-bp-muted">
                        Never
                      </span>
                    ) : row.status === 'RUNNING' ? (
                      // Neither "not yet" nor "never" — the run has not produced anything to
                      // upload, so the cell states nothing rather than starting a clock.
                      <span className="text-bp-muted-2">—</span>
                    ) : (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 text-[12px]',
                          stale ? 'font-bold text-bp-warn-text' : 'font-normal text-bp-muted',
                        )}
                      >
                        Not yet ·{' '}
                        {daysSince(row.startedAt) === 0
                          ? 'today'
                          : plural(daysSince(row.startedAt), 'day', 'days')}
                      </span>
                    )}
                  </td>
                </tr>

                {reason && (
                  // Mouse-activatable with the row above it, but deliberately not focusable
                  // and NOT aria-hidden: two tab stops for one run would double the keyboard
                  // cost of the table, while hiding it would drop the one sentence that tells
                  // finance whether this run can be retried.
                  <tr className="cursor-pointer group-hover:bg-[#FAFBFD]" onClick={open}>
                    <td
                      colSpan={5}
                      className={cn(
                        REASON_PT,
                        'border-b border-bp-line-2 px-6 pb-[13px] text-[11.5px] leading-[1.45] text-bp-muted',
                      )}
                    >
                      {reason}
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>

        {/*
          Filtered to nothing. Kept inside the card with the bar above still on screen: the
          filter that emptied the table is the only thing that can refill it, so the way out
          has to be visible from here.
        */}
        {items.length === 0 && (
          <div className={bpEmpty}>
            <div className={bpEmptyIcon}><IcSearch s={24} /></div>
            <div className={bpEmptyTitle}>No runs match this view</div>
            <div className={bpEmptySub}>
              A search matches the run containing a control or document number — if the
              number is right, the run may be outside the filter rather than missing.
            </div>
            <button
              type="button"
              className={cn(bpBtnGhost, bpBtnSm, 'mx-auto')}
              onClick={() => { setDraft(''); onQueryChange({ take: query.take, skip: 0 }); }}
            >
              Clear filters and search
            </button>
          </div>
        )}
      </div>

      {/* States the page, the size and the TOTAL, so the table's depth is visible without
          scrolling it — twice a week for years is hundreds of runs. */}
      <div className="flex items-center gap-2.5 rounded-b-[14px] border-t border-bp-line bg-[#FAFBFD] px-6 py-3 text-[12px] text-bp-muted">
        <span>
          {/* The page number is bold but stays in the footer's muted tone, as in the mock —
              it is a position, not an emphasis. */}
          Page <b className="font-bold">{page}</b> of {pageCount} · {pageSize} per
          page · {plural(total, 'run', 'runs')}
          {earliestStartedAt ? ` since ${dateStr(earliestStartedAt)}` : ''}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className={cn(bpBtnGhost, bpBtnSm)}
            disabled={page === 1}
            onClick={() => goToPage(page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className={cn(bpBtnGhost, bpBtnSm)}
            disabled={page >= pageCount}
            onClick={() => goToPage(page + 1)}
          >
            Next {pageSize}
          </button>
        </span>
      </div>
    </div>
  );
}
