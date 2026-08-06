import { useState } from 'react';

import { cn } from '../../../utils/cn';
import { findingCopy, UNREACHABLE_FINDING_CODES, type FindingAction } from '../findingCopy';
import type { DigestGroup } from '../types';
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
  bpCrumb,
  bpEmpty,
  bpEmptyIcon,
  bpEmptySub,
  bpEmptyTitle,
  bpWlR,
  IcChevron,
  IcInfo,
  IcRefresh,
  IcTray,
  IcWarn,
} from './BatchPostingShared';

/**
 * Exception queue — the front door into both repair paths.
 *
 * A view over `preview()`, NOT over `exceptions()`. That looks like an odd choice until
 * you follow one warned document: it EXPORTED, so its posting entry is POSTED, so a query
 * over held entries can never return it — and the WARN band would silently be empty
 * forever. The preview digest is the only source that carries both severities.
 *
 * Grouped by CAUSE and never by claim, because the cause is the unit of work: twelve
 * claims failing on one missing account number is ONE fix. Every count on a Fix button
 * therefore counts fixes, not documents.
 *
 * Presentational and props-driven — no fetching, no routing. The page wrapper owns the
 * poll, the router pushes and the toast.
 */

// ── Props ────────────────────────────────────────────────────────────────────

/**
 * One document behind a cause. The expanded list is PROOF, not the workspace.
 *
 * Derived from the API type rather than restated, so a change to what `preview()` puts
 * in a digest entry fails the typecheck here instead of rendering `undefined`.
 */
export type ExceptionCauseDocument = DigestGroup['documents'][number];

/**
 * One cause band — an entry of the preview digest.
 *
 * A structural SUBSET of `DigestGroup`: this screen never reads `documentNos` (it shows
 * control numbers, not document numbers) or `example` (that is one document's validator
 * text, whereas the band names the cause — see FINDING_COPY). Picking the fields keeps a
 * real `DigestGroup` assignable while making it impossible to read one this screen has
 * not thought about.
 *
 * `documents` and `documentsTruncated` are relaxed to optional on purpose: they are the
 * only part of the payload the caller may legitimately withhold (an unexpanded queue does
 * not need 50 rows per cause), and a missing list must collapse the expander rather than
 * throw above the whole band.
 */
export type ExceptionCause = Pick<
  DigestGroup,
  'code' | 'severity' | 'count' | 'maxRunCount' | 'affectedInsurers' | 'affectedShops'
> & {
  documents?:          ExceptionCauseDocument[];
  documentsTruncated?: boolean;
};

export interface ExceptionQueueProps {
  causes?: ExceptionCause[];
  /**
   * Documents that WILL export — `RunSummary.included`. Names the number in the clean
   * state's banner, and separates state 4 from state 5: nothing held AND nothing exporting
   * means nothing was audited at all.
   */
  willExport?: number;
  /**
   * `RunSummary.excluded` — the run's own count of held documents. Preferred over summing
   * the bands because a document failing TWO checks appears under both causes, so the sum
   * over-counts documents in exactly the direction that makes the queue look worse than it
   * is. Falls back to the sum when the caller has no run-level figure.
   */
  heldDocumentCount?: number;
  onFix?:     (cause: ExceptionCause, target: Exclude<FindingAction, 'copy'>) => void;
  onCopy?:    (payload: string) => void;
  onRefresh?: () => void;
  onPreview?: () => void;
  onBack?:    () => void;
  className?: string;
}

// ── Component-local classes ──────────────────────────────────────────────────
// Everything the shared file already has is imported above; these are the rules that
// exist only on this screen.

/**
 * The severity band. Deliberately NOT `bpGroup`: that is the repair worklists' cause
 * header (12.5px, mixed case, 11px of padding) and this one is a 12px uppercase divider
 * with a count on the right. Same idea, different type — reusing one for the other would
 * make both wrong.
 */
const band = 'flex items-center gap-[9px] border-t border-b px-6 py-2.5 text-[12px] font-bold tracking-[.05em] uppercase';
/** EXCLUDE: amber. Text is `--bp-warn-text`, never the border tone — 3.64:1 fails as text. */
const bandExclude = 'border-bp-warn-line bg-bp-warn-soft text-bp-warn-text';
/** WARN: grey, and that is the whole point — these exported, so amber would overstate. */
const bandWarn    = 'border-bp-line-2 bg-[#F7F9FC] text-bp-muted';
/** The count escapes the band's uppercase + tracking; it is data, not a label. */
const bandCount   = 'ml-auto text-[11.5px] font-semibold tracking-normal normal-case';

const causeMain = 'grid grid-cols-[26px_1fr_92px_128px] items-center gap-[14px] px-6 py-[15px]';
const twist =
  'flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-[7px] ' +
  'border border-bp-line bg-white p-0 text-bp-muted hover:bg-[#F5F8FC] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bp-brand ' +
  '[&>svg]:transition-transform [&>svg]:duration-150';

/** The code chip. Neutral here — the band already carries the severity colour. */
const causeCode = 'rounded-[5px] bg-[#F2F5FA] px-[7px] py-0.5 font-bp-mono text-[11px] text-bp-muted';

const docsPanel = 'border-t border-bp-line-2 bg-[#FAFBFD] px-6 pt-1 pb-3';
const docGrid   = 'grid grid-cols-[104px_1fr_128px_76px] items-center gap-[14px] py-2 text-[12.5px]';
/** A control number is a lookup key, so it reads as one: mono, brand, semibold. */
const ctrlNo    = 'font-bp-mono font-semibold text-bp-brand';

/** An inline route. Brand-coloured and underlined even inside a toned banner. */
const linkish = 'cursor-pointer text-bp-brand underline hover:text-bp-brand-2';

// ── One cause band ───────────────────────────────────────────────────────────

function CauseRow({
  cause,
  onFix,
  onCopy,
}: {
  cause: ExceptionCause;
  onFix?:  ExceptionQueueProps['onFix'];
  onCopy?: ExceptionQueueProps['onCopy'];
}) {
  const [open, setOpen] = useState(false);

  const copy = findingCopy(cause.code);
  const docs = cause.documents ?? [];
  const truncated = cause.documentsTruncated === true || cause.count > docs.length;

  // How many FIXES, not how many documents — "Fix 4 insurers" is the size of the job.
  const fixCount =
    copy.action === 'insurers' ? cause.affectedInsurers
    : copy.action === 'shops'  ? cause.affectedShops
    : 0;
  const routable = (copy.action === 'insurers' || copy.action === 'shops') && fixCount > 0;

  // "4 insurers" — the phrase both the subline and the button are built from, so the two
  // can never disagree about how big the job is.
  const fixes = routable
    ? copy.action === 'insurers'
      ? plural(fixCount, 'insurer', 'insurers')
      : plural(fixCount, 'shop', 'shops')
    : undefined;
  // The affected-count line replaces the static hint when there is one: it tells the
  // operator the size of the work, which prose cannot.
  const affectedLabel = fixes && `${fixes} affected`;

  return (
    <div className="border-t border-bp-line-2">
      <div className={causeMain}>
        {/* No documents, no twist. An expander that opens onto nothing is the same dead
            control as a Fix button that routes nowhere; the empty 26px cell keeps every
            row's columns aligned with its neighbours. */}
        {docs.length > 0 ? (
          <button
            type="button"
            className={cn(twist, open && '[&>svg]:rotate-90')}
            aria-expanded={open}
            aria-label={open ? 'Hide documents' : 'Show documents'}
            onClick={() => setOpen(!open)}
          >
            <IcChevron />
          </button>
        ) : (
          <span aria-hidden />
        )}

        <div>
          <div className="text-[14.5px] font-bold text-bp-ink">{copy.title}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={causeCode}>{cause.code}</span>
            {/* Warn causes carry no aging — they were never held — and AgeChip renders
                nothing at zero, so no branch is needed here. */}
            <AgeChip count={cause.maxRunCount} />
            {(affectedLabel ?? copy.hint) && (
              <span className="text-[11.5px] text-bp-muted">{affectedLabel ?? copy.hint}</span>
            )}
          </div>
        </div>

        <div className="text-right tabular-nums">
          <div className="text-[18px] font-extrabold text-bp-ink">{cause.count}</div>
          <div className="text-[10.5px] tracking-[.05em] text-bp-muted uppercase">
            {cause.count === 1 ? 'doc' : 'docs'}
          </div>
        </div>

        {/* WARN rows get NO action. They exported; offering a fix invents work that does
            not exist. UNKNOWN is treated as EXCLUDE below, so it lands here too — a
            finding we cannot classify must never be presented as "no action required". */}
        <div className="justify-self-end">
          {cause.severity !== 'WARN' && (
            routable ? (
              <button
                type="button"
                className={cn(bpBtnPrimary, bpBtnSm)}
                onClick={() => onFix?.(cause, copy.action === 'insurers' ? 'insurers' : 'shops')}
              >
                Fix {fixes}
              </button>
            ) : copy.action === 'claim' ? (
              // A route, not a ruling — the claim screen can clear the finding but does not
              // decide which side absorbs the fee.
              <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={() => onFix?.(cause, 'claim')}>
                Open claim
              </button>
            ) : (
              <button
                type="button"
                className={cn(bpBtnGhost, bpBtnSm)}
                onClick={() =>
                  onCopy?.(
                    JSON.stringify(
                      {
                        code:               cause.code,
                        cause:              copy.title,
                        documents:          cause.count,
                        heldRuns:           cause.maxRunCount,
                        controlNos:         docs.map((d) => d.controlNo).filter(Boolean),
                        documentsTruncated: truncated,
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                Copy details
              </button>
            )
          )}
        </div>
      </div>

      {open && docs.length > 0 && (
        <div className={docsPanel}>
          <div
            className={cn(
              docGrid,
              'border-b border-bp-line-2 text-[10.5px] font-bold tracking-[.05em] text-bp-muted uppercase',
            )}
          >
            <span>Control no.</span>
            <span>Insurer / shop</span>
            <span>Invoice</span>
            <span className={bpWlR}>Held</span>
          </div>
          {docs.map((d, i) => (
            <div
              // postingEntryId is not on the digest, so the control number is the key;
              // it is unique per document within a cause.
              key={d.controlNo ?? `row-${i}`}
              className={cn(
                docGrid,
                'border-b border-bp-line-2',
                // The rule the mock spells as `:last-of-type` — but only when nothing
                // follows the rows, since the truncation note supplies its own separation.
                i === docs.length - 1 && !truncated && 'border-b-0',
              )}
            >
              <span className={ctrlNo}>{d.controlNo ?? '—'}</span>
              <span>{[d.insurerName, d.shopName].filter(Boolean).join(' · ') || '—'}</span>
              <span className="font-bp-mono font-semibold text-bp-ink-2">{d.invoiceNumber ?? '—'}</span>
              <span className={bpWlR}>
                <AgeChip count={d.heldRunCount} compact />
              </span>
            </div>
          ))}
          {/* Says what it IS showing. "50 documents" with 183 behind the cause would read
              as the whole list and hide 133 of them. */}
          {truncated && (
            <div className="pt-[9px] pb-0.5 text-[11.5px] text-bp-muted">
              Showing {docs.length} of {cause.count}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────

export function ExceptionQueue({
  causes = [],
  willExport = 0,
  heldDocumentCount,
  onFix,
  onCopy,
  onRefresh,
  onPreview,
  onBack,
  className,
}: ExceptionQueueProps) {
  // Dropped before anything is counted, not just before it is drawn: these branches are
  // unreachable in the engine, so one arriving means the digest is wrong — and a phantom
  // cause inflating the header count is worse than a missing row.
  const visible = causes.filter((c) => !UNREACHABLE_FINDING_CODES.has(c.code));

  // UNKNOWN sides with EXCLUDE. The WARN band promises "no action required" and an
  // unparseable finding cannot make that promise.
  const excludes = visible
    .filter((c) => c.severity !== 'WARN')
    // Aging first, THEN size: a cause stuck 6 runs outranks a bigger one seen once,
    // because the big one is new and the stuck one is being ignored.
    .sort((a, b) => b.maxRunCount - a.maxRunCount || b.count - a.count || a.code.localeCompare(b.code));
  const warns = visible
    .filter((c) => c.severity === 'WARN')
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

  const heldDocs = heldDocumentCount ?? excludes.reduce((n, c) => n + c.count, 0);
  const warnDocs = warns.reduce((n, c) => n + c.count, 0);

  // State 5 ≠ state 4. Nothing held AND nothing exporting is not a success: no claim has
  // been audited since the last run, which may mean the audit pipeline is stalled. It gets
  // the neutral tray, never the green tick.
  if (excludes.length === 0 && warns.length === 0 && willExport === 0) {
    return (
      <div className={cn(bpCard, className)}>
        <div className={bpEmpty}>
          <div className={bpEmptyIcon}><IcTray /></div>
          <div className={bpEmptyTitle}>No documents are waiting to export</div>
          <div className={bpEmptySub}>
            Nothing has been audited since the last run. Documents appear here once they’re
            audited — held back by a cause, or exported with a warning.
          </div>
          <button type="button" className={cn(bpBtnPrimary, 'mx-auto')} onClick={onPreview}>
            Preview next batch
          </button>
        </div>
      </div>
    );
  }

  // One cause holding everything: say it once, in prose, instead of a one-row table. Only
  // when that cause has a countable repair surface — a lone UNBALANCED is not "one fix
  // clears the queue", it is an escalation, and it stays in the band list.
  const only = excludes.length === 1 ? excludes[0] : undefined;
  const onlyAction = only ? findingCopy(only.code).action : undefined;
  const dominantFixes =
    onlyAction === 'insurers' ? only?.affectedInsurers
    : onlyAction === 'shops'  ? only?.affectedShops
    : 0;
  const dominant = only && dominantFixes && dominantFixes > 0 ? only : undefined;
  const dominantFixLabel =
    onlyAction === 'insurers'
      ? plural(dominantFixes ?? 0, 'insurer', 'insurers')
      : plural(dominantFixes ?? 0, 'shop', 'shops');

  return (
    <div className={cn(bpCard, className)}>
      <div className={bpCardHead}>
        <div>
          <div className={bpCrumb}>
            {onBack ? (
              <button type="button" className={cn(linkish, 'font-semibold')} onClick={onBack}>
                Batch posting
              </button>
            ) : (
              <span className="font-semibold">Batch posting</span>
            )}
            <IcChevron className="text-bp-muted-2" />
            Exception queue
          </div>
          <h3 className={bpCardTitle}>
            {heldDocs > 0
              ? `${plural(heldDocs, 'document', 'documents')} held back by ${plural(excludes.length, 'cause', 'causes')}`
              : 'Nothing is being held back'}
          </h3>
          <p className={bpCardSub}>
            {/* Three sublines, because the clean state must not describe held documents at
                all — not even to say there are none. */}
            {dominant
              ? 'One fix clears the whole queue.'
              : heldDocs === 0
                ? 'Every audited document will export. The warnings below are informational.'
                : 'Fixing a cause releases every document behind it into the next run. Nothing here is lost — held documents return to the pending pool automatically.'}
          </p>
        </div>
        {onRefresh && (
          <div className={bpCardAct}>
            {/* "Refresh" because it re-reads THIS screen's preview. "Check now" is reserved
                for polling a different process, on the run cards. */}
            <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onRefresh}>
              <IcRefresh /> Refresh
            </button>
          </div>
        )}
      </div>

      {heldDocs === 0 && (
        <div className={cn(bpCardPad, 'pb-0')}>
          {/* The title already made the statement; the banner carries only the number. */}
          <Banner tone="ok">
            <b>All {plural(willExport, 'document', 'documents')} will export.</b>{' '}
            <button type="button" className={linkish} onClick={onPreview}>
              Preview next batch →
            </button>
          </Banner>
        </div>
      )}

      {dominant ? (
        <div className={bpCardPad}>
          <Banner tone="warn">
            <b>{findingCopy(dominant.code).title}.</b>
            <br />
            <b>{dominantFixLabel}</b> account for all <b>{dominant.count}</b> documents.
            {/* Only past 3 runs. Below that the cause is routine and the sentence would be
                alarming about nothing. */}
            {dominant.maxRunCount >= 3 && (
              <>
                {' '}This has held on each of the last <b>{plural(dominant.maxRunCount, 'run', 'runs')}</b> — nothing is
                broken, but nothing will export until it’s fixed.
              </>
            )}
            <div className="mt-3">
              <button
                type="button"
                className={cn(bpBtnPrimary, bpBtnSm)}
                onClick={() => onFix?.(dominant, onlyAction === 'insurers' ? 'insurers' : 'shops')}
              >
                Fix {dominantFixLabel}
              </button>
            </div>
          </Banner>
        </div>
      ) : (
        excludes.length > 0 && (
          <>
            <div className={cn(band, bandExclude)}>
              <IcWarn />
              Excluded — held out of the next batch
              <span className={bandCount}>
                {plural(heldDocs, 'document', 'documents')} · {plural(excludes.length, 'cause', 'causes')}
              </span>
            </div>
            {excludes.map((c) => (
              <CauseRow key={c.code} cause={c} onFix={onFix} onCopy={onCopy} />
            ))}
          </>
        )
      )}

      {warns.length > 0 && (
        <>
          {/* Separated by BAND, not by colour alone: mixed into one list, 31 informational
              warnings make a clean batch look broken. The gap above appears only in the
              clean state, where the band follows a banner instead of a row. */}
          <div className={cn(band, bandWarn, heldDocs === 0 && 'mt-[18px]')}>
            <IcInfo />
            Warnings — exported anyway, no action required
            <span className={bandCount}>
              {plural(warnDocs, 'document', 'documents')} · {plural(warns.length, 'cause', 'causes')}
            </span>
          </div>
          {/* No onFix / onCopy passed on purpose — see the WARN note in CauseRow. */}
          {warns.map((c) => (
            <CauseRow key={c.code} cause={c} />
          ))}
        </>
      )}
    </div>
  );
}
