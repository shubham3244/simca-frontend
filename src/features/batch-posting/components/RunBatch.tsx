import { useState } from 'react';

import { cn } from '../../../utils/cn';
import type { BatchStatus, BatchTrigger, VoidOrigin } from '../types';
import { plural } from '../format';
import {
  AgeChip,
  Banner,
  bpBtnGhost,
  bpBtnPrimary,
  bpBtnSm,
  bpCard,
  bpCardAct,
  bpCardHead,
  bpCardPad,
  bpCardSub,
  bpCardTitle,
  bpEmpty,
  bpEmptyIcon,
  bpEmptySub,
  bpEmptyTitle,
  IcArchive,
  IcClock,
  IcCopy,
  IcDownload,
  IcFlag,
  IcInfo,
  IcNoEntry,
  IcPlay,
  IcRefresh,
  IcTray,
  IcWarn,
  RevNote,
} from './BatchPostingShared';
import { VoidBatchDialog } from './VoidBatchDialog';

/**
 * Run a batch — the finance operator's everyday surface, in 12 moments.
 *
 * The preview has NO side effects: it reports what WOULD happen, and exactly one action
 * commits. That is why the whole screen is built around a reading task rather than a
 * control panel — "how many are held back, and why" is the question, and the run button
 * is the answer to it, not the point of the page.
 *
 * Presentational and props-driven. The page wrapper owns fetching, the poll and routing.
 */

// ── Props ────────────────────────────────────────────────────────────────────

export interface PreviewCause {
  code:        string;
  /** The cause in words. Comes from the FE copy table, not the API. */
  message:     string;
  count:       number;
  /** Worst-in-group. 3+ means it has been failing every run and nobody noticed. */
  maxRunCount: number;
}

export interface RunPreview {
  readyCount:  number;
  /** Set only when the preview could not examine the whole pending pool. */
  previewedOf?: number;
  willExport:  number;
  heldCount:   number;
  /** Documents that will export CARRYING a warning. Never blocks; suppressed at zero. */
  warnCount:   number;
  previewedAt: string;
  lastRunAt:   string | null;
  /** e.g. "Canada only — 2 files". Absent when the scope is unremarkable. */
  fileScope?:  string;
  causes:      PreviewCause[];
}

export interface PoolEntry {
  controlNo: string;
  shopName:  string | null;
  agedDays:  number;
  runCount:  number;
}

export interface PendingPoolView {
  total:      number;
  willExport: number;
  heldCount:  number;
  entries:    PoolEntry[];
}

export interface RunResult {
  id:            string;
  status:        BatchStatus;
  startedAt:     string;
  durationLabel: string;
  trigger:       BatchTrigger;
  emitted:       number;
  considered:    number;
  heldCount:     number;
  warnCount:     number;
  uploaded:      boolean;
  /** The real signal on a VOIDED batch — status alone cannot separate the three. */
  voidOrigin:    VoidOrigin | null;
  systemAborted: boolean;
  failureReason: string | null;
  voidReason:    string | null;
  voidedAt:      string | null;
  files?:        Array<{ name: string; rows: number; controlTotal: number; checksum: string }>;
  /** Supply when `files` is withheld, so the copy can still say how many were nullified. */
  fileCount?:    number;
}

export interface RunBatchProps {
  preview?:  RunPreview | null;
  pool?:     PendingPoolView | null;
  /** Non-null while a run is in flight (state 3). */
  running?:  { startedAt: string } | null;
  /** The 409 payload — a refusal, not an error and not a queue (state 4). */
  refusal?:  { runningStartedAt: string; staleAfterMinutes: number } | null;
  /** A finished run (states 5, 5b, 5c, 5e, 5f). */
  result?:   RunResult | null;
  /** Non-null while the void confirmation is open (state 5d). */
  voidTarget?: { id: string; emitted: number; fileCount: number } | null;
  /**
   * From the API. NEVER defaulted to 30 in a way that can ship: the screens quote this
   * back as a promise ("released automatically after N minutes") and a hardcoded copy
   * would silently disagree with the server the moment the timeout changes.
   */
  staleAfterMinutes: number;
  onRun?:           () => void;
  onRefresh?:       () => void;
  onCheckNow?:      () => void;
  onOpenQueue?:     (hash?: string) => void;
  onOpenBatch?:     () => void;
  onVoid?:          () => void;
  onConfirmVoid?:   (reason: string) => void;
  onCancelVoid?:    () => void;
  onRelease?:       () => void;
  onBackToPreview?: () => void;
  onCopy?:          (payload: string) => void;
  onOpenHistory?:   () => void;
  className?:       string;
}

// ── Component-local classes ──────────────────────────────────────────────────

/** The preview and the pending pool sit side by side until 1040px, then stack. */
const grid2 = 'grid grid-cols-1 items-start gap-[18px] min-[1041px]:grid-cols-[1fr_344px]';

/**
 * The headline is A SENTENCE, not a stat grid.
 *
 * A grid of three equal tiles says the three numbers matter equally. They do not: two are
 * context and one — held back — is the thing an operator must not miss. Prose can rank
 * them; a grid cannot.
 */
const sentence  = 'm-0 text-[19px] font-medium leading-[1.6] tracking-[-.005em] text-bp-ink-2';
const sentenceN = 'tabular-nums font-bold text-bp-ink';
const sentenceSep = 'mx-[9px] font-normal text-bp-muted-2';
/** Segments never break mid-phrase — the line may only wrap at its separators. */
const seg = 'whitespace-nowrap';
/** The one coloured figure, and only when it is non-zero. */
const heldSeg = 'whitespace-nowrap font-extrabold text-bp-warn-text';
/** At zero it turns green: the single state where a figure is good news. */
const noneSeg = 'whitespace-nowrap font-extrabold text-bp-ok-text';

const previewMeta = 'mt-3 flex items-center gap-2 text-[12px] text-bp-muted';
const dot = 'h-1 w-1 shrink-0 rounded-full bg-bp-muted-2';

const heldList = 'mt-[18px] overflow-hidden rounded-[11px] border border-bp-warn-line';
const heldHead = 'flex items-center gap-[9px] bg-bp-warn-soft px-[14px] py-[11px] text-[12.5px] font-bold text-bp-warn-text';
const heldRow  = 'flex items-center gap-3 border-t border-bp-line-2 bg-white px-[14px] py-[11px] text-[13px]';
const heldCode = 'rounded-[5px] bg-[#F2F5FA] px-1.5 py-0.5 font-bp-mono text-[11px] text-bp-muted';
const heldFoot = 'flex items-center gap-[7px] border-t border-bp-line-2 bg-[#FAFBFD] px-[14px] py-2.5 text-[12px] text-bp-muted';

const runRow  = 'mt-5 flex flex-wrap items-center gap-[14px] border-t border-bp-line-2 pt-[18px]';
const runNote = 'max-w-[52%] min-w-[220px] text-[11.5px] leading-[1.45] text-bp-muted';

/**
 * Amber prose with no icon chip — reserved for a caution the operator must ACT on:
 * irreversibility, or futility. Pure reassurance uses the info Banner instead, so amber
 * never becomes background noise.
 */
const revNote = 'mt-4 flex items-start gap-[11px] rounded-[10px] border border-bp-warn-line bg-bp-warn-soft px-[14px] py-3 text-[12.5px] leading-[1.55] text-[#7A5210]';

const pillBase = 'ml-1.5 inline-flex translate-y-[2px] items-center gap-[5px] rounded-full px-2.5 py-[3px] text-[11px] font-bold align-middle';
const PILL: Record<string, string> = {
  PARTIAL:   'bg-bp-warn-soft text-bp-warn-text',
  COMPLETED: 'bg-bp-ok-soft text-bp-ok-text',
  FAILED:    'bg-bp-danger-soft text-bp-danger',
  ABORTED:   'bg-bp-danger-soft text-bp-danger',
  VOIDED:    'bg-[#EEF2F7] text-bp-muted',
  RUNNING:   'bg-bp-brand-soft text-bp-brand',
};

/** The machine's own words, verbatim — this is what gets copied to engineering. */
const machine = 'mt-[9px] block rounded-[7px] border border-bp-danger-line bg-white px-[9px] py-[7px] font-bp-mono text-[11.5px] break-words text-[#8E241E]';

const fileTile = 'rounded-[10px] border border-bp-line bg-[#FAFBFD] px-[14px] py-3';
const linkish  = 'cursor-pointer font-semibold text-bp-brand underline hover:text-bp-brand-2';

// ── Formatting ───────────────────────────────────────────────────────────────

/**
 * A control total, ALWAYS signed — `+$214,905.00` / `−$198,430.00`.
 *
 * Deliberately different from the shared `money()`, which omits the plus. On this card
 * the two files sit side by side and the sign is the reconciliation: AP is what TAG pays
 * out and AR is what it bills, so an unsigned pair would read as two similar numbers
 * rather than as two opposite ones.
 */
function signedMoney(n: number): string {
  return (n < 0 ? '−' : '+') + '$' +
    Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const dayTime = (iso: string) =>
  `${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${time(iso)}`;

// ── Warnings ─────────────────────────────────────────────────────────────────

/**
 * Warnings coexist with held documents and are a different fact: a warned document
 * EXPORTED. Surfaced in every runnable state and wherever documents exported, always
 * naming its subject — it follows a banner about a different set, so "31 documents" alone
 * would read as 31 of the held-back ones.
 */
function WarnLine({ count, of, onOpenQueue }: { count: number; of?: number; onOpenQueue?: (h?: string) => void }) {
  if (!count) return null;
  return (
    <div className={cn(previewMeta, 'gap-0')}>
      <IcFlag className="mr-2 shrink-0 text-bp-muted-2" />
      <span>
        <b className="text-bp-ink-2">
          {/* Singular at n=1 — on BOTH counts. "1 documents carry a warning" is the
              same n=1 copy bug that shipped 25 times across these screens, and a
              preview holding a single document is the ORDINARY case on a quiet day,
              not an edge one; "1 of the 1 exported documents" is that same bug in
              the denominator, which only became reachable once the numerator
              stopped counting held-back documents. */}
          {count}{of ? ` of the ${of} exported document${of === 1 ? '' : 's'}`
                    : count === 1 ? ' document' : ' documents'}
          {count === 1 ? ' carries' : ' carry'} a warning
        </b>{' '}
        — {count === 1 ? 'it exports' : 'they export'}{of ? 'ed' : ''} anyway and need{count === 1 ? 's' : ''} no action.{' '}
        <button type="button" className={linkish} onClick={() => onOpenQueue?.('#warnings')}>
          See what was flagged →
        </button>
      </span>
    </div>
  );
}

/**
 * Everything engineering needs and nothing it does not.
 *
 * The batch UUID is in here because it is the ONLY durable identifier — runs are
 * identified on screen by start time, and there is no batch number and no actor column to
 * quote instead.
 */
function CopyDetails({ batch, onCopy }: { batch: RunResult; onCopy?: (p: string) => void }) {
  const payload = () => JSON.stringify({
    batchId:       batch.id,
    startedAt:     batch.startedAt,
    status:        batch.status,
    voidOrigin:    batch.voidOrigin,
    systemAborted: batch.systemAborted,
    failure:       batch.failureReason,
  }, null, 2);
  return (
    <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={() => onCopy?.(payload())}>
      <IcCopy /> Copy details
    </button>
  );
}

// ── Pending pool panel ───────────────────────────────────────────────────────

/**
 * A PANEL, not a sixth page. It is reassurance data — "nothing is lost" — read alongside
 * the preview, so "View all" expands IN PLACE and never navigates away from the decision
 * the operator came here to make.
 */
function PoolPanel({ pool }: { pool: PendingPoolView }) {
  const [open, setOpen] = useState(false);
  const rows = open ? pool.entries : pool.entries.slice(0, 5);

  return (
    <div className={bpCard}>
      <div className={cn(bpCardHead, 'pb-[14px]')}>
        <div>
          <h3 className={cn(bpCardTitle, 'text-[15px]')}>Pending pool</h3>
          <p className={bpCardSub}>Audited, waiting — oldest first</p>
        </div>
      </div>
      <div className={cn(bpCardPad, 'pt-4')}>
        <p className="text-[13px] leading-[1.5] text-bp-ink-2">
          <b>{plural(pool.total, 'claim', 'claims')}</b> audited and waiting.<br />
          <span className="text-[12.5px] text-bp-muted">
            {pool.willExport} clear to export ·{' '}
            <span className="font-semibold text-bp-warn-text">{pool.heldCount} held back</span>
          </span>
        </p>

        <div className={cn('mt-3', open && 'max-h-[260px] overflow-y-auto')}>
          {rows.map((e) => (
            <div
              key={e.controlNo}
              className="flex items-center gap-[11px] border-b border-bp-line-2 py-[9px] text-[13px] last:border-b-0"
            >
              <span className="font-bp-mono text-[12.5px] font-semibold text-bp-brand">{e.controlNo}</span>
              <span className="truncate text-[12px] text-bp-muted">{e.shopName}</span>
              {/*
                The ONE exception to the chip rule. Everywhere else the aging chip is the
                aging signal; here days-waiting is the primary figure — the pool is about
                how long things have queued, not how often they were refused — and the chip
                only appears to mark a document that has additionally been HELD 3+ times.
              */}
              {/*
                Days waiting is ALWAYS shown and the chip is an ADDITIONAL marker at 3+ —
                not either/or. The design source read `runCount >= 3 ? chip : days`, which
                drops the primary figure on precisely the rows that have waited longest; the
                mock and the audit rule both show the two together ("held 4×  9 d"). The
                pool is about queue TIME, so the days must never be the thing that
                disappears.
              */}
              <span className="ml-auto flex shrink-0 items-center gap-2 text-[11px] tabular-nums whitespace-nowrap text-bp-muted">
                <AgeChip count={e.runCount >= 3 ? e.runCount : 0} />
                <span>{e.agedDays} d</span>
              </span>
            </div>
          ))}
        </div>

        <div className="mt-3 border-t border-bp-line-2 pt-3 text-[11.5px] text-bp-muted">
          Showing {rows.length} of {pool.total} ·{' '}
          <button
            type="button"
            aria-expanded={open}
            className={cn(linkish, 'no-underline')}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Show fewer' : 'View all'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────

export function RunBatch({
  preview,
  pool,
  running = null,
  refusal = null,
  result = null,
  voidTarget = null,
  staleAfterMinutes,
  onRun,
  onRefresh,
  onCheckNow,
  onOpenQueue,
  onOpenBatch,
  onVoid,
  onConfirmVoid,
  onCancelVoid,
  onRelease,
  onBackToPreview,
  onCopy,
  onOpenHistory,
  className,
}: RunBatchProps) {

  // ── 5d · void confirmation ─────────────────────────────────────────────────
  // The shared dialog, not a local copy: it is offered from here AND from batch detail, and
  // two copies of a consequence statement drift silently.
  const voidDialog = voidTarget ? (
    <VoidBatchDialog
      emitted={voidTarget.emitted}
      fileCount={voidTarget.fileCount}
      onConfirm={(reason) => onConfirmVoid?.(reason)}
      onCancel={() => onCancelVoid?.()}
    />
  ) : null;

  // ── 3 · running ────────────────────────────────────────────────────────────
  // No cancel. A cancel button would imply a rollback that does not exist — the run is a
  // sequence of committed writes, so the honest offer is information, not a brake.
  if (running) {
    return (
      <div className={className}>
        <div className={bpCard}>
          <div className="flex items-center gap-[15px] px-6 py-[26px]">
            <div
              className="h-8 w-8 shrink-0 animate-spin rounded-full border-[3px] border-bp-brand-soft border-t-bp-brand"
              role="status"
              aria-label="Building batch"
            />
            <div className="flex-1">
              <div className="text-[15px] font-bold text-bp-ink">
                Building batch — {plural(preview?.willExport ?? 0, 'document', 'documents')}
              </div>
              <div className="mt-[3px] text-[12.5px] text-bp-muted">
                Emitting AP and AR rows. This takes a few seconds; leaving the page won’t stop it.
              </div>
            </div>
          </div>
          <div className={cn(bpCardPad, 'pt-0')}>
            <Banner tone="info">
              Claims audited from <b>{time(running.startedAt)}</b> onward are outside this run’s
              cut-off and will be picked up by the next batch. If a run makes no progress it is
              voided and released automatically after {staleAfterMinutes} minutes.
            </Banner>
          </div>
        </div>
        {voidDialog}
      </div>
    );
  }

  // ── 4 · refused ────────────────────────────────────────────────────────────
  // Not queued, and not an error: this is the concurrency guard working. Amber with a
  // clock rather than red, and the disabled Run keeps its document count and play icon so
  // it reads as the same control the operator just pressed, temporarily unavailable.
  if (refusal) {
    return (
      <div className={className}>
        <div className={bpCard}>
          <div className={bpCardPad}>
            <Banner tone="warn" icon={<IcClock s={17} />} className="[&_b]:font-bold">
              <div role="alert">
                <b>A batch is already running — this one was not queued.</b>
                <br />
                Started <b>{time(refusal.runningStartedAt)}</b>. Only one run may be in progress
                at a time — nothing you did was recorded. If a run makes no progress it is voided
                and released automatically after {refusal.staleAfterMinutes} minutes. This page
                updates itself when the run finishes.
              </div>
            </Banner>
            <div className={runRow}>
              <button type="button" className={bpBtnPrimary} disabled aria-describedby="runNote4">
                <IcPlay /> Run batch — {plural(preview?.willExport ?? 0, 'document', 'documents')}
              </button>
              {/*
                "Check now", not "Refresh". Refresh re-reads THIS screen's own preview;
                Check now polls a different process the screen is waiting on. Two names for
                two jobs, so an operator learns which one moves the thing they care about.
              */}
              <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onCheckNow}>
                <IcRefresh /> Check now
              </button>
              <span className={runNote} id="runNote4">
                Re-enables when the current run finishes.
              </span>
            </div>
          </div>
        </div>
        {voidDialog}
      </div>
    );
  }

  // ── 5 / 5b / 5c / 5e / 5f · terminal cards ─────────────────────────────────
  if (result) {
    const r = result;
    const failed = r.status === 'FAILED';
    const voided = r.status === 'VOIDED';
    // ABORTED is a UI LABEL, never a status value. And it is derived from the ORIGIN:
    // three different things land on VOIDED and they give opposite advice — an operator
    // void is fixed by re-running, a reaper release may well succeed on a re-run, and an
    // abort will be refused again every time.
    const aborted = r.voidOrigin === 'SYSTEM_ABORT' || (failed && r.systemAborted);
    const reaped  = r.voidOrigin === 'REAPER';
    const label   = aborted ? 'ABORTED' : r.status;
    const exported = r.status === 'PARTIAL' || r.status === 'COMPLETED';
    const files = r.files ?? [];
    const fileCount = r.files?.length ?? r.fileCount ?? 0;

    let sub: string;
    if (aborted) {
      sub = `${r.durationLabel} · ${r.trigger} · a safety check refused the run · no documents emitted`;
    } else if (failed) {
      sub = `${r.durationLabel} · ${r.trigger} · run did not complete`;
    } else if (voided) {
      sub = `${r.trigger} · voided ${r.voidedAt ? time(r.voidedAt) : ''} · ${plural(r.emitted, 'document', 'documents')} returned to the pool`;
    } else {
      // Conditional on purpose: "N of N" invites someone to check the arithmetic and
      // wonder what they missed. When nothing was held back, say so plainly.
      const counts = r.heldCount > 0
        ? `${r.emitted} of ${r.considered} documents emitted`
        : `all ${plural(r.emitted, 'document', 'documents')} emitted`;
      sub = `${r.durationLabel} · ${r.trigger} · ${counts}${r.uploaded ? '' : ' · not yet uploaded'}`;
    }

    return (
      <div className={className}>
        <div className={bpCard}>
          <div className={bpCardHead}>
            <div>
              {/* Identified by START TIME — there is no human batch number and no actor. */}
              <h3 className={bpCardTitle}>
                Batch · {dayTime(r.startedAt)}
                <span
                  className={cn(pillBase, PILL[label] ?? PILL.VOIDED)}
                  title={
                    r.status === 'PARTIAL' && r.heldCount > 0
                      ? `The run finished; ${plural(r.heldCount, 'document', 'documents')} ${r.heldCount === 1 ? 'was' : 'were'} held back and will go out in a later run.`
                      : undefined
                  }
                >
                  {label}
                  {/*
                    PARTIAL never stands alone. On its own it reads like a failure; the
                    gloss says which part. The enum stays intact for history and API
                    parity, and the tooltip is gated on the same condition as the gloss so
                    the two cannot disagree.
                  */}
                  {r.status === 'PARTIAL' && r.heldCount > 0 && (
                    <span className="font-semibold"> · {r.heldCount} held back</span>
                  )}
                </span>
              </h3>
              <p className={bpCardSub}>{sub}</p>
            </div>

            <div className={bpCardAct}>
              {(failed || aborted) && (
                <>
                  <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onBackToPreview}>
                    Back to preview
                  </button>
                  {/* An abort will not resolve itself, so polling it would be a lie. */}
                  {!aborted && (
                    <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onCheckNow}>
                      <IcRefresh /> Check now
                    </button>
                  )}
                  <CopyDetails batch={r} onCopy={onCopy} />
                </>
              )}
              {exported && (
                <>
                  {/* Void is REMOVED once uploaded, never disabled — a greyed control that
                      errors on click teaches people to click through warnings. */}
                  {!r.uploaded && (
                    <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onVoid}>
                      Void batch…
                    </button>
                  )}
                  <button type="button" className={cn(bpBtnPrimary, bpBtnSm)} onClick={onOpenBatch}>
                    <IcDownload /> Open batch &amp; download
                  </button>
                </>
              )}
              {voided && !aborted && (
                <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onBackToPreview}>
                  Back to preview
                </button>
              )}
            </div>
          </div>

          <div className={bpCardPad}>
            {exported && (
              <Banner tone={r.status === 'COMPLETED' ? 'ok' : 'info'}>
                {r.status === 'COMPLETED' ? (
                  <>
                    <b>All {plural(r.emitted, 'document', 'documents')} emitted across {plural(files.length, 'file', 'files')}.</b>{' '}
                    Nothing was held back. Anything audited from {time(r.startedAt)} onward is
                    already waiting for the next run.
                  </>
                ) : (
                  <>
                    <b>{plural(r.emitted, 'document', 'documents')} emitted across {plural(files.length, 'file', 'files')}.</b>{' '}
                    The {r.heldCount} held-back documents returned to the pool and will be retried
                    in the next run — nothing was lost.{' '}
                    <button type="button" className={linkish} onClick={() => onOpenQueue?.('#excluded')}>
                      See why they were held →
                    </button>
                  </>
                )}
              </Banner>
            )}

            {failed && !aborted && (
              <>
                <Banner tone="danger">
                  <span>
                    {/*
                      NOT "nothing was exported": persistFiles runs before completeRun, so a
                      thrown run may well have written its files. What is guaranteed is that
                      none of it reached BC365 — which is the fact the operator needs.
                    */}
                    <b>The run failed part-way through.</b> Nothing reached BC365 and nothing is
                    final — whatever this run got as far as writing is discarded.
                    {r.failureReason && <code className={machine}>{r.failureReason}</code>}
                  </span>
                </Banner>
                <div className="mt-3">
                  <Banner tone="info">
                    The batch is voided and released automatically after {staleAfterMinutes} minutes,
                    and its {plural(r.considered, 'document', 'documents')} return to the pending
                    pool. The batch ends up in history marked VOIDED either way.
                  </Banner>
                </div>
                <div className={runRow}>
                  {/* There is no release endpoint — this is a void with an auto-supplied
                      reason. Skipping the wait is the only thing it buys. */}
                  <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onRelease}>
                    Release documents now
                  </button>
                  <span className={runNote}>
                    Releasing skips the wait. Either way the batch ends up in history marked
                    VOIDED — nothing reached BC365, so there is nothing to undo.
                  </span>
                </div>
              </>
            )}

            {aborted && (
              <>
                <Banner tone="danger">
                  <span>
                    <b>A safety check refused this run before anything was emitted.</b> No file was
                    written and no document was posted.
                    {r.failureReason && <code className={machine}>{r.failureReason}</code>}
                  </span>
                </Banner>
                {/* Futility, not irreversibility — but still amber, because the operator
                    must act on it rather than simply be reassured. */}
                <div className={revNote}>
                  <IcNoEntry className="mt-px shrink-0 text-bp-warn" />
                  <div>
                    <b>Running again will not fix this.</b> All{' '}
                    <b>{plural(r.considered, 'document', 'documents')}</b> are back in the pending
                    pool, but the check that refused them will refuse them again — a failed
                    invariant means a calculation is wrong, not the data. Send the details to
                    engineering.
                  </div>
                </div>
                <div className={previewMeta}>
                  <IcArchive className="shrink-0 text-bp-muted-2" />
                  <span>
                    The batch stays in history marked VOIDED with the machine reason recorded.{' '}
                    <button type="button" className={linkish} onClick={onOpenHistory}>
                      Open batch history →
                    </button>
                  </span>
                </div>
              </>
            )}

            {voided && !aborted && (
              <>
                <Banner tone="info" icon={<IcArchive s={17} />}>
                  <span>
                    {/* The FUTURE tense is deliberate: at void time nothing has re-exported
                        yet, and saying it has would describe an event that has not happened. */}
                    <b>{reaped ? 'This run stalled and was released automatically.' : 'This batch was voided.'}</b>{' '}
                    All {plural(r.emitted, 'document', 'documents')} are back in the pending pool
                    and will be re-exported by the next run. The{' '}
                    {plural(fileCount, 'file', 'files')} {fileCount === 1 ? 'was' : 'were'}{' '}
                    nullified; nothing was deleted.
                    {reaped && ' Nothing is wrong with the data — a re-run may well succeed.'}
                    {r.voidReason && (
                      <>
                        <br />
                        <span className="text-bp-muted">Reason recorded: “{r.voidReason}”</span>
                      </>
                    )}
                  </span>
                </Banner>
                <div className={previewMeta}>
                  <IcArchive className="shrink-0 text-bp-muted-2" />
                  <span>
                    It remains in history marked VOIDED with the reason.{' '}
                    <button type="button" className={linkish} onClick={onOpenHistory}>
                      Open batch history →
                    </button>
                  </span>
                </div>
              </>
            )}

            {exported && (
              <>
                <WarnLine count={r.warnCount} of={r.emitted} onOpenQueue={onOpenQueue} />
                {!r.uploaded && (
                  <div className={revNote}>
                    <IcWarn s={15} className="mt-px shrink-0 text-bp-warn" />
                    <div><RevNote /></div>
                  </div>
                )}
                {/*
                  AP and AR row counts being EQUAL is normal, not a bug: only two part
                  codes are AP-only and two AR-only, so the sides differ by exactly two
                  rows per fee-lopsided claim and match otherwise. Never enforce either.
                */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {files.map((f) => (
                    <div className={fileTile} key={f.name}>
                      <div className="font-bp-mono text-[12px] font-bold tracking-[.02em] text-bp-ink">
                        {f.name}
                      </div>
                      <div className="mt-[5px] flex items-center gap-[7px] text-[11.5px] text-bp-muted">
                        {f.rows.toLocaleString('en-US')} {f.rows === 1 ? 'row' : 'rows'}
                        <span className={dot} />
                        control total{' '}
                        <span
                          className={cn(
                            'font-bold tabular-nums',
                            f.controlTotal < 0 ? 'text-bp-danger' : 'text-bp-ink-2',
                          )}
                        >
                          {signedMoney(f.controlTotal)}
                        </span>
                      </div>
                      <div className="mt-[3px] flex items-center gap-[7px] text-[11.5px] break-all text-bp-muted">
                        sha256 <code className="font-bp-mono">{f.checksum}</code>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        {voidDialog}
      </div>
    );
  }

  // ── 6 · empty ──────────────────────────────────────────────────────────────
  // This screen goes empty when nothing is PENDING. "No batch has ever run" is a
  // different fact and belongs to history — collapsing them would tell a brand-new
  // installation that its audit pipeline is idle when it has simply never been used.
  if (!preview || preview.readyCount === 0) {
    return (
      <div className={className}>
        <div className={bpCard}>
          <div className={bpEmpty}>
            <div className={bpEmptyIcon}><IcTray /></div>
            <div className={bpEmptyTitle}>Nothing is waiting to export</div>
            <div className={bpEmptySub}>
              Claims collect here as they’re audited. Running twice a week is the normal rhythm.
            </div>
            <button type="button" className={cn(bpBtnPrimary, 'mx-auto')} onClick={onRefresh}>
              <IcRefresh /> Refresh
            </button>
          </div>
        </div>
        {voidDialog}
      </div>
    );
  }

  // ── 1 / 1b / 2 · preview ───────────────────────────────────────────────────
  const allHeld  = preview.willExport === 0 && preview.heldCount > 0;
  const allClear = preview.heldCount === 0;
  // State 2 collapses to a single banner only when ONE cause explains everything —
  // otherwise the operator needs the list to see which fix buys the most.
  const single = allHeld && preview.causes.length === 1 ? preview.causes[0] : null;

  const previewCard = (
    <div className={bpCard}>
      <div className={bpCardHead}>
        <div>
          <h3 className={bpCardTitle}>Next batch — preview</h3>
          <p className={bpCardSub}>Nothing is written until you run.</p>
        </div>
        <div className={bpCardAct}>
          {/*
            The list of past batches, reachable from the screen you land on.

            It was linked ONLY from the two voided-result states, so the way to reach the
            list of batched invoices was to run a batch and then void it. Everywhere else
            it was unreachable without typing the URL — and when Finance collapsed to a
            single nav row, unreachable full stop.

            This is legacy's "Batched Invoice" list: No. / Total / Date Created / Exported.
            Same thing under a different name, which is why it reads "Batched invoices"
            here rather than "history" — that is the word the people using it use.
          */}
          <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onOpenHistory}>
            <IcArchive /> Batched invoices
          </button>
          <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onRefresh}>
            <IcRefresh /> Refresh
          </button>
        </div>
      </div>

      <div className={bpCardPad}>
        <p className={sentence}>
          <span className={seg}>
            {/* The number keeps its own styling, so the noun is pluralised beside it rather
                than through plural(), which would swallow the span. */}
            <span className={sentenceN}>{preview.readyCount}</span>{' '}
            claim{preview.readyCount === 1 ? '' : 's'} ready
          </span>
          {/*
            The preview is capped and the run is not, so when the pool is bigger than the cap the
            figures on this card describe a SUBSET of what pressing Run will post. Stated inline
            next to the count it qualifies rather than as a footnote, because it changes what
            every other number on the card means.
          */}
          {preview.previewedOf !== undefined && (
            <>
              <span className={sentenceSep}>·</span>
              <span className={cn(seg, 'text-bp-warn-text')}>
                previewed {preview.readyCount} of <b>{preview.previewedOf}</b> waiting — the run
                posts all of them
              </span>
            </>
          )}
          <span className={sentenceSep}>·</span>
          <span className={seg}>
            <span className={allClear ? cn(sentenceN, 'text-bp-ok-text') : sentenceN}>
              {preview.willExport}
            </span>{' '}
            will export
          </span>
          <span className={sentenceSep}>·</span>
          {allClear ? (
            <span className={noneSeg}>
              <span className="tabular-nums font-bold">0</span> held back
            </span>
          ) : (
            <span className={heldSeg}>
              <span className="tabular-nums font-bold">{preview.heldCount}</span> held back
            </span>
          )}
        </p>

        <div className={previewMeta}>
          <IcClock className="shrink-0 text-bp-muted-2" /> Previewed {time(preview.previewedAt)}
          <span className={dot} />
          {preview.lastRunAt
            ? `Last run ${new Date(preview.lastRunAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(preview.lastRunAt)}`
            : 'No previous runs'}
          {preview.fileScope && (<><span className={dot} />{preview.fileScope}</>)}
        </div>

        <WarnLine count={preview.warnCount} onOpenQueue={onOpenQueue} />

        {single ? (
          <div className="mt-[18px]">
            <Banner tone="warn">
              <span>
                <b>{single.message}.</b>
                <br />
                All <b>{single.count}</b> documents are held by{' '}
                <code className="font-bp-mono text-[11.5px]">{single.code}</code>. Nothing was lost
                and nothing is broken — once it’s fixed, those claims flow into the very next run
                automatically.
                <span className="mt-3 block">
                  <button
                    type="button"
                    className={cn(bpBtnPrimary, bpBtnSm)}
                    onClick={() => onOpenQueue?.('#excluded')}
                  >
                    Open exception queue
                  </button>
                </span>
              </span>
            </Banner>
          </div>
        ) : preview.heldCount > 0 ? (
          <div className={heldList}>
            <div className={heldHead}>
              <IcWarn className="text-bp-warn" /> Held back by cause
              <span className="ml-auto text-[12px] font-semibold">
                {plural(preview.heldCount, 'document', 'documents')} · {plural(preview.causes.length, 'cause', 'causes')}
              </span>
            </div>
            {preview.causes.map((c) => (
              <div className={heldRow} key={c.code}>
                <span className="font-semibold text-bp-ink">{c.message}</span>
                <span className={heldCode}>{c.code}</span>
                <AgeChip count={c.maxRunCount} />
                <span className="ml-auto font-bold tabular-nums text-bp-ink-2">{c.count}</span>
              </div>
            ))}
            <div className={heldFoot}>
              <IcInfo className="shrink-0 text-bp-muted-2" />
              <span>
                Held documents return to the pool for the next run.{' '}
                <button type="button" className={linkish} onClick={() => onOpenQueue?.('#excluded')}>
                  Open exception queue →
                </button>
              </span>
            </div>
          </div>
        ) : null}

        <div className={runRow}>
          <button
            type="button"
            className={bpBtnPrimary}
            disabled={preview.willExport === 0}
            aria-describedby="runNote"
            onClick={onRun}
          >
            <IcPlay /> Run batch — {plural(preview.willExport, 'document', 'documents')}
          </button>
          <span className={runNote} id="runNote">
            {preview.willExport === 0
              ? 'Nothing to export yet.'
              : <>Claims audited <b>during</b> the run fall into the next batch.</>}
          </span>
        </div>
      </div>
    </div>
  );

  if (!pool) {
    return <div className={className}>{previewCard}{voidDialog}</div>;
  }

  return (
    <div className={className}>
      <div className={grid2}>
        {previewCard}
        <PoolPanel pool={pool} />
      </div>
      {voidDialog}
    </div>
  );
}
