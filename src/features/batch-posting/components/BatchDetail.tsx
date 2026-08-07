import { useMemo, useState } from 'react';

import { Modal } from '../../../components/ui/Modal';
import { cn } from '../../../utils/cn';
import { findingCopy } from '../findingCopy';
import { parseAmount, plural, sumAmounts } from '../format';
import type {
  BatchDetail as BatchDetailData,
  BatchDocument,
  BatchFileSummary,
  PostingRow,
} from '../types';
import {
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
  bpHint,
  bpInput,
  bpScroll,
  IcArchive,
  IcChevron,
  IcCheck,
  IcCopy,
  IcDownload,
  IcFlag,
  IcInfo,
  IcLock,
  IcNoEntry,
  IcSearch,
  IcTrash,
  IcTray,
  IcWarn,
  RevNote,
} from './BatchPostingShared';

/**
 * Batch detail — where the files are downloaded and where someone declares them uploaded.
 *
 * MARKING UPLOADED IS THE ONLY IRREVERSIBLE ACTION IN THE PRODUCT. SIMCA cannot post to
 * BC365 and cannot un-post it, so after this declaration void is gone and the only
 * correction left is a credit memo. Everything about the dialog is built around that one
 * fact, and afterwards the control is REMOVED rather than disabled.
 *
 * Built as a table, not cards: ~180 documents × ~6 rows is 540–1,100 rows, which is a
 * big-table problem and not a list-of-cards one.
 *
 * Status decides which PART of the page exists. A voided batch keeps its documents as
 * evidence but its files are gone; a failed or aborted run has neither. Both are guarded,
 * because an unguarded read throws ABOVE every branch and the state that most needs to
 * look composed is the one that would render as a blank screen.
 */

const PAGE_SIZE = 50;

/**
 * Stable stand-ins for the optional collections.
 *
 * `batch.items ?? []` looks harmless but mints a NEW array on every render whenever the
 * field is absent, so the pivot memo below it would recompute forever — and on a failed
 * batch, which is exactly the state that has no items, it would do so for nothing.
 */
const NO_ITEMS: BatchDocument[] = [];
const NO_FILES: BatchFileSummary[] = [];

// ── Props ────────────────────────────────────────────────────────────────────

export interface BatchDetailProps {
  batch: BatchDetailData;
  onDownload?:    (file: BatchFileSummary) => void;
  onVoid?:        () => void;
  onMarkUploaded?: () => void;
  onCopyDetails?: (batch: BatchDetailData) => void;
  onRelease?:     () => void;
  onBack?:        () => void;
  onOpenHistory?: () => void;
  className?:     string;
}

/** One side of one document, flattened for display. */
interface SideDoc {
  key:        string;
  documentNo: string;
  controlNo:  string | null;
  /** Composed per SIDE: AP pays the shop, AR bills the carrier. */
  party:      string;
  /** The G/L lines only — the party line is the counterweight, not a line item. */
  lines:      PostingRow[];
  /** Σ lines. Derived so the expanded panel provably adds up to what the row claims. */
  total:      number;
  findings:   BatchDocument['findings'];
}

// ── Local styles ─────────────────────────────────────────────────────────────

const pill = 'ml-1.5 inline-flex translate-y-[2px] items-center gap-[5px] rounded-full px-2.5 py-[3px] align-middle text-[11px] font-bold';
const PILL: Record<string, string> = {
  PARTIAL:   'bg-bp-warn-soft text-bp-warn-text',
  COMPLETED: 'bg-bp-ok-soft text-bp-ok-text',
  RUNNING:   'bg-bp-brand-soft text-bp-brand',
  FAILED:    'bg-bp-danger-soft text-bp-danger',
  ABORTED:   'bg-bp-danger-soft text-bp-danger',
  VOIDED:    'bg-[#EEF2F7] text-bp-muted',
};
/** UPLOADED is its own pill because it JOINS the status rather than replacing it. */
const pillUploaded = 'bg-[#EDE7FB] text-[#5B37B7]';

const machine = 'mt-[9px] block rounded-[7px] border border-bp-danger-line bg-white px-[9px] py-[7px] font-bp-mono text-[11.5px] break-words text-[#8E241E]';

/** A dashed block for something that is deliberately NOT here. */
const gone = 'mt-[14px] flex items-center gap-[9px] rounded-[10px] border border-dashed border-bp-line bg-[#FAFBFD] px-[15px] py-[13px] text-[12.5px] text-bp-muted';
const findline = 'mt-3 flex items-start gap-2 text-[12px] leading-[1.5] text-bp-muted';
const revNote  = 'mt-3 flex items-start gap-2.5 rounded-[10px] border border-bp-warn-line bg-bp-warn-soft px-[14px] py-[11px] text-[12.5px] leading-[1.5] text-[#7A5210]';

const fileTile = 'flex items-center gap-3 rounded-[10px] border border-bp-line bg-[#FAFBFD] px-[14px] py-3';
const sdot     = 'h-1 w-1 shrink-0 rounded-full bg-bp-muted-2';

const tbar = 'flex flex-wrap items-center gap-2.5 border-t border-b border-bp-line-2 bg-[#FAFBFD] px-6 py-[13px]';
const segWrap = 'flex shrink-0 overflow-hidden rounded-[8px] border border-bp-line';
const segBtn  = 'cursor-pointer border-0 bg-white px-[14px] py-[7px] text-[12.5px] font-semibold whitespace-nowrap text-bp-muted aria-pressed:bg-bp-navy aria-pressed:text-white';

/**
 * The scroll container the sticky header resolves against.
 *
 * `position: sticky` needs a scrolling ANCESTOR. Without this max-height the header
 * resolves against the viewport, which looks like sticky simply not working.
 */
const tscroll = cn(bpScroll, 'max-h-[430px]');

const dtGrid  = 'grid grid-cols-[26px_108px_minmax(0,1fr)_104px_118px_118px] items-center gap-3 px-6 py-[11px] text-[13px]';
const dthead  = cn(dtGrid, 'sticky top-0 z-[5] border-b border-bp-line bg-[#F5F8FC] text-[10.5px] font-bold tracking-[.05em] text-bp-muted uppercase');
const dtrow   = cn(dtGrid, 'w-full cursor-pointer border-b border-bp-line-2 text-left hover:bg-[#FAFBFD]');
const r       = 'justify-self-end text-right';
const amt2    = 'tabular-nums font-semibold text-bp-ink-2';

const twist = 'flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] border border-bp-line bg-white p-0 text-bp-muted hover:bg-[#F5F8FC] [&>svg]:transition-transform [&>svg]:duration-150';

const glPanel = 'border-b border-bp-line-2 bg-[#FAFBFD] pt-1.5 pr-6 pb-[14px] pl-[62px]';
const glGrid  = 'grid grid-cols-[96px_minmax(0,1fr)_92px_118px] items-center gap-3 py-[7px] text-[12.5px]';
const glHead  = cn(glGrid, 'border-b border-bp-line-2 text-[10.5px] font-bold tracking-[.05em] text-bp-muted uppercase');
const glRow   = cn(glGrid, 'border-b border-bp-line-2 last-of-type:border-b-0');
const glTotal = 'mt-0.5 grid grid-cols-[96px_minmax(0,1fr)_92px_118px] items-center gap-3 border-t-2 border-bp-line pt-[9px] pb-0.5 text-[12.5px] font-bold text-bp-ink';

const warnChip = 'inline-flex items-center gap-1 rounded-full bg-bp-warn-soft px-[7px] py-0.5 text-[10.5px] font-bold whitespace-nowrap text-bp-warn-text';
const warnRow  = 'mt-2.5 flex items-start gap-[9px] rounded-[9px] border border-bp-warn-line bg-bp-warn-soft px-3 py-[9px] text-[12px] leading-[1.5] text-[#7A5210]';

const tfoot = 'flex flex-wrap items-center gap-2.5 border-t border-bp-line bg-[#FAFBFD] px-6 py-3 text-[12px] text-bp-muted';
const linkish = 'cursor-pointer font-semibold text-bp-brand underline hover:text-bp-brand-2';

// ── Formatting ───────────────────────────────────────────────────────────────

/**
 * A journal amount: signed, no currency glyph, real U+2212 MINUS.
 *
 * No `$` on purpose — the file itself states no currency, and a US_AP row rendered with a
 * dollar sign would be asserting one. Amounts arrive carrying float noise
 * (`2271.9499999999998`), so rounding happens on DISPLAY only: rounding the stored value
 * would change what reconciles against the CSV.
 */
function amt(n: number): string {
  return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

/** A control total is always signed on both sides — the sign IS the reconciliation. */
function signedTotal(value: string): string {
  const v = parseAmount(value);
  return (v < 0 ? '−' : '+') + Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

/** "both" at two files, "all N" otherwise — count-driven so it never reads oddly at one. */
const fileWord = (n: number) => (n === 2 ? 'both' : `all ${n}`);

function durationSeconds(batch: BatchDetailData): number | null {
  if (!batch.finishedAt) return null;
  const ms = new Date(batch.finishedAt).getTime() - new Date(batch.startedAt).getTime();
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 1000) : null;
}

/**
 * Pivot the API's flat `items[]` into one side's document list.
 *
 * Each item carries BOTH `ap` and `ar`, because a document is an AP/AR PAIR — they are
 * emitted and excluded together. The screen shows one side at a time, so the flat list has
 * to be projected rather than read.
 *
 * EXCLUDED items are dropped: they contributed no rows to either file, so listing them
 * here would put documents in a table whose footer counts the rows of a file they are not
 * in.
 */
function toSideDocs(items: BatchDocument[], side: 'AP' | 'AR'): SideDoc[] {
  return items
    .filter((i) => i.status !== 'EXCLUDED')
    .map((i) => {
      const rows = side === 'AP' ? i.ap : i.ar;
      // The party line is the counterweight that makes the document sum to zero; it is not
      // a line item, so it is excluded from the panel and from the total.
      const lines = rows.filter((row) => row.accountType === 'G/L Account');
      return {
        key:        `${i.id}-${side}`,
        documentNo: i.documentNo ?? '—',
        controlNo:  i.controlNo,
        // AP pays the SHOP, AR bills the CARRIER — the party genuinely differs by side,
        // and the insurer comes from the relation, never the claim's free-text carrier.
        party: side === 'AP'
          ? [i.shopName, i.shopProvince].filter(Boolean).join(' — ') || '—'
          : i.insurerName ?? '—',
        lines,
        // Derived by summing, not carried: the expanded panel's job is to explain this
        // figure, and a separately-supplied total could disagree with the rows above it.
        total:    sumAmounts(lines),
        findings: i.findings.filter((f) => f.severity === 'WARN'),
      };
    });
}

// ── One document row ─────────────────────────────────────────────────────────

function DocRow({ doc }: { doc: SideDoc }) {
  const [open, setOpen] = useState(false);

  // How many lines share the commonest account. Six of ten posting to 40002 is normal and
  // looks like a bug, so the panel says so rather than leaving the operator to wonder.
  const repeated = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of doc.lines) counts.set(l.accountNo, (counts.get(l.accountNo) ?? 0) + 1);
    let top: [string, number] | null = null;
    for (const e of counts) if (!top || e[1] > top[1]) top = e;
    return top && top[1] > 1 ? top : null;
  }, [doc.lines]);

  return (
    <>
      <div className={dtrow} role="row">
        <button
          type="button"
          className={cn(twist, open && '[&>svg]:rotate-90')}
          aria-expanded={open}
          aria-label={open ? 'Hide G/L lines' : 'Show G/L lines'}
          onClick={() => setOpen(!open)}
        >
          <IcChevron s={12} />
        </button>
        <span className="font-bp-mono font-semibold text-bp-brand">{doc.documentNo}</span>
        <span className="truncate">
          {doc.party}
          {doc.controlNo && <> · control {doc.controlNo}</>}
        </span>
        <span className={cn(r, amt2)}>{doc.lines.length}</span>
        <span className={cn(r, amt2)}>{amt(doc.total)}</span>
        <span className={r}>
          {doc.findings.length > 0 ? (
            <span className={warnChip}>{plural(doc.findings.length, 'warning', 'warnings')}</span>
          ) : (
            // An em dash, never an empty cell — a blank reads as "not loaded yet".
            <span className="text-bp-muted-2">—</span>
          )}
        </span>
      </div>

      {open && (
        <div className={glPanel}>
          <div className={glHead}>
            <span>G/L account</span>
            <span>Description</span>
            <span className={r}>Region</span>
            <span className={r}>Amount</span>
          </div>

          {/* ONE ROW PER EMITTED LINE. The same account repeats, and grouping by account
              would collapse most of the document — six of these ten rows are 40002. */}
          {doc.lines.map((l, i) => (
            <div className={glRow} key={`${l.accountNo}-${i}`}>
              <span className="font-bp-mono font-semibold tracking-[.02em] text-bp-ink">
                {l.accountNo}
              </span>
              {/*
                Whatever label the API returns — the vocabulary is backend-owned and grows
                as components are seeded. Falls back to the account number rather than
                inventing a name: on a reconciliation surface a wrong label is worse than
                none, because it cannot be told from a right one.
              */}
              <span className="truncate">{l.label ?? l.accountNo}</span>
              <span className={r}>{l.regionCode}</span>
              {/* data-testid, not a class or a text pattern: the browser test that proves this
                  panel adds up has to select exactly these amounts and nothing else. It used to
                  scrape `.tabular-nums`, which also matches the line-count column, so it could
                  not actually sum anything — and it silently did not. */}
              <span data-testid="gl-line-amount" className={cn(r, amt2)}>{amt(parseAmount(l.amount))}</span>
            </div>
          ))}

          {/* The panel proves its own sum. Without this the operator has to add ten numbers
              to check the figure in the row above — which is the whole reason to open it. */}
          <div className={glTotal}>
            <span />
            {/* Named for WHAT it totals. "Document total" alone reads as the document's
                amount, which is the party line — the opposite sign and a different number. */}
            <span>G/L lines total — {plural(doc.lines.length, 'line', 'lines')}</span>
            <span className={r}>{doc.lines[0]?.regionCode}</span>
            <span data-testid="gl-total" className={cn(r, 'tabular-nums font-bold text-bp-ink')}>{amt(doc.total)}</span>
          </div>

          {repeated && (
            <div className="mt-[9px] flex items-start gap-1.5 text-[11.5px] text-bp-muted">
              <IcInfo s={13} className="mt-px shrink-0" />
              <span>
                {repeated[1]} of these {plural(doc.lines.length, 'line', 'lines')} post to{' '}
                <b className="text-bp-ink-2">{repeated[0]}</b>. That is normal and must stay as
                separate rows — one row per part, never rolled up per account.
              </span>
            </div>
          )}

          {doc.findings.map((f) => {
            const copy = findingCopy(f.code);
            return (
              <div className={warnRow} key={f.code}>
                <IcWarn className="mt-px shrink-0 text-bp-warn" />
                <div>
                  <b>{copy.title}</b>{' '}
                  <code className="font-bp-mono text-[11px]">{f.code}</code> — this document
                  still exported; it is flagged so the posting date isn’t a surprise in BC365.
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ── Mark uploaded ────────────────────────────────────────────────────────────

/**
 * The point of no return.
 *
 * Deliberately heavier than a normal confirm: TWO acknowledgements, one that the files
 * really were imported and one that the consequence is understood. The primary is disabled
 * until both are ticked and is NEVER auto-focused — `data-autofocus` sits on the first
 * checkbox instead, which also stops Modal's fallback (first input, then first button)
 * from landing on the commit action.
 */
function MarkUploadedDialog({
  batch,
  onConfirm,
  onCancel,
}: {
  batch: BatchDetailData;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [imported, setImported] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const ready = imported && understood;
  const files = batch.files ?? NO_FILES;

  const ck = 'mb-[9px] flex items-start gap-2.5 rounded-[10px] border px-[13px] py-[11px]';
  const ckIdle = 'border-bp-line bg-bp-field';
  /** A ticked row goes green: the operator can see what they have already answered. */
  const ckDone = 'border-bp-ok-line bg-bp-ok-soft';

  return (
    <Modal isOpen onClose={onCancel} maxWidth="lg" ariaLabel="Mark this batch uploaded to BC365?" contentClassName="p-0">
      <div className="flex items-start gap-[13px] px-[22px] pt-5 pb-[14px]">
        {/* Lock = the state being entered. Caution-tinted rather than violet: the tint says
            stop and read, and the glyph says what happens if you do not. */}
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-bp-warn-soft text-bp-warn">
          <IcLock s={18} />
        </div>
        <div>
          <h3 className="m-0 text-[16px] font-bold text-bp-navy">Mark this batch uploaded to BC365?</h3>
          <p className="m-0 mt-[3px] text-[12.5px] leading-[1.55] text-bp-muted" id="upConseq">
            This records that the files have been imported. <b>It cannot be undone.</b> You will
            no longer be able to void this batch, its{' '}
            <b>{plural(batch.itemCount, 'document', 'documents')}</b> can never be re-exported,
            and any correction after this has to be a credit memo in BC365 — which is out of
            scope for v1.
          </p>
        </div>
      </div>

      <div className="px-[22px] pb-1">
        {/* WHICH batch. With two tabs open "this batch" is not enough to act on. */}
        <div className="mb-[11px] flex items-center gap-2 rounded-[9px] border border-bp-line bg-[#FAFBFD] px-[13px] py-2.5 text-[12.5px] text-bp-ink-2">
          <IcArchive s={14} className="shrink-0 text-bp-muted-2" />
          <span>
            Batch <b className="text-bp-ink">{fmtDateTime(batch.startedAt)}</b> ·{' '}
            {batch.itemCount} of {plural(batch.consideredCount, 'document', 'documents')} · {plural(files.length, 'file', 'files')}
          </span>
        </div>

        <div className={cn(ck, imported ? ckDone : ckIdle)}>
          <input
            type="checkbox"
            id="ck1"
            required
            aria-required="true"
            // The initial-focus anchor. Modal would otherwise fall through to the first
            // button, and focusing the commit action on an irreversible dialog is how an
            // Enter keypress becomes an unrecoverable post.
            data-autofocus
            className="mt-px h-[17px] w-[17px] shrink-0 accent-bp-brand"
            checked={imported}
            onChange={(e) => setImported(e.target.checked)}
          />
          <label htmlFor="ck1" className="cursor-pointer text-[12.5px] leading-[1.5] text-bp-ink-2">
            I have imported <b className="text-bp-ink">{fileWord(files.length)}</b> files into
            BC365 —{' '}
            {files.map((f, i) => (
              <span key={f.name}>
                {i > 0 && (i === files.length - 1 ? ' and ' : ', ')}
                <code className="font-bp-mono text-[11.5px]">{f.name}</code>
              </span>
            ))}
            .
          </label>
        </div>

        <div className={cn(ck, understood ? ckDone : ckIdle)}>
          <input
            type="checkbox"
            id="ck2"
            required
            aria-required="true"
            className="mt-px h-[17px] w-[17px] shrink-0 accent-bp-brand"
            checked={understood}
            onChange={(e) => setUnderstood(e.target.checked)}
          />
          <label htmlFor="ck2" className="cursor-pointer text-[12.5px] leading-[1.5] text-bp-ink-2">
            I understand this <b className="text-bp-ink">can’t be undone</b> and that voiding
            will no longer be possible.
          </label>
        </div>

        {/*
          The hint's ROLE changes once satisfied: a gate while pending, a
          cleared-to-proceed confirmation afterwards. Leaving "both boxes are required" on
          screen after both are ticked reads as an unmet condition and makes the operator
          hunt for a third one.
        */}
        {ready ? (
          <div className="mt-1 flex items-start gap-1.5 text-[11.5px] font-semibold text-bp-ok-text" id="upHint">
            <IcCheck s={13} w={2.6} className="mt-px shrink-0" />
            <span>
              Both acknowledged. Confirming records the upload time and removes void from this
              batch — nothing changes in BC365.
            </span>
          </div>
        ) : (
          <div className={cn(bpHint, 'mt-1')} id="upHint">
            Both boxes are required. Nothing changes in BC365 — this only records that the
            import happened, with the time it was confirmed.
          </div>
        )}
      </div>

      <div className="mt-[14px] flex justify-end gap-2.5 border-t border-bp-line-2 bg-[#FAFBFC] px-[22px] py-4">
        <button type="button" className={bpBtnGhost} onClick={onCancel}>Cancel</button>
        <button
          type="button"
          className={cn(
            'inline-flex cursor-pointer items-center gap-2 rounded-[9px] border border-transparent',
            'bg-[#5B37B7] px-[18px] py-[11px] text-[13.5px] font-semibold text-white hover:bg-[#4A2C96]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bp-brand',
            'disabled:cursor-not-allowed disabled:bg-[#E3E7EE] disabled:text-bp-muted-2 disabled:hover:bg-[#E3E7EE]',
          )}
          disabled={!ready}
          aria-describedby="upHint upConseq"
          onClick={onConfirm}
        >
          Mark uploaded
        </button>
      </div>
    </Modal>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────

export function BatchDetail({
  batch,
  onDownload,
  onVoid,
  onMarkUploaded,
  onCopyDetails,
  onRelease,
  onBack,
  onOpenHistory,
  className,
}: BatchDetailProps) {
  const [side, setSide] = useState<'AP' | 'AR'>('AP');
  const [dialog, setDialog] = useState(false);
  const [page, setPage] = useState(1);
  const [find, setFind] = useState('');

  const uploaded = batch.uploadedTo365;
  const voided   = batch.status === 'VOIDED';
  const failed   = batch.status === 'FAILED';
  // ABORTED is a UI label. An abort is a refused CALCULATION — re-running repeats it —
  // while a thrown run is a transport failure that self-heals and may well succeed.
  const aborted  = batch.voidOrigin === 'SYSTEM_ABORT' || (failed && batch.systemAborted);
  const reaped   = batch.voidOrigin === 'REAPER';
  const statusLabel = aborted ? 'ABORTED' : batch.status;

  /**
   * A run still in progress. It has no files yet, no documents, and — critically — must not be
   * offered either destructive action.
   *
   * `hasFiles` was `!voided && !failed`, which is TRUE for a RUNNING batch, so this screen
   * rendered "Mark uploaded…" for a run that was still building. That is the single worst
   * action available anywhere in the product: `uploadedTo365` is at once the reaper's exclusion
   * filter, the server's refusal condition for voiding, and irreversible. Marking a RUNNING
   * batch meant it could never be reaped, never be voided and never leave RUNNING, so the
   * single-RUNNING index refused every future run with a 409 permanently and its documents
   * stayed CLAIMED forever. Recovery took manual SQL.
   *
   * And it was reachable in two clicks: history renders RUNNING rows, the row is the link, and
   * the page then showed the green "nothing was held back" banner with both buttons enabled.
   *
   * The server refuses this now as well. Both belong: the API must not depend on a screen
   * behaving, and the screen must not offer an action it knows will fail.
   */
  const running = batch.status === 'RUNNING';

  const files = batch.files ?? NO_FILES;
  const items = batch.items ?? NO_ITEMS;
  // A voided batch's files are no longer a deliverable and the server refuses to serve
  // them; a failed run wrote none it can vouch for. Documents survive a void as evidence.
  // A RUNNING run has not written any yet.
  const hasFiles = !voided && !failed && !running;
  const hasDocs  = !failed && items.length > 0;

  /*
   * The two destructive actions have DIFFERENT preconditions, and collapsing them onto one
   * `hasFiles` flag is what put "Mark uploaded…" on a RUNNING batch.
   *
   * Voiding a RUNNING batch is legitimate and necessary — it is the escape hatch the run
   * screen's own refusal card points at ("void it if it is stuck"), and the server permits it.
   * Marking uploaded is only meaningful once a run has FINISHED and produced files someone
   * could actually have imported.
   */
  const canVoid = !uploaded && !voided;
  const canMarkUploaded = !uploaded && (batch.status === 'COMPLETED' || batch.status === 'PARTIAL');

  const held = Math.max(0, batch.consideredCount - batch.itemCount);
  const warnCount = items.filter((i) => i.status === 'WARN').length;
  const secs = durationSeconds(batch);

  const bySide = useMemo(() => ({
    AP: toSideDocs(items, 'AP'),
    AR: toSideDocs(items, 'AR'),
  }), [items]);

  const all = bySide[side];
  const needle = find.trim().toLowerCase();
  const matched = needle === ''
    ? all
    : all.filter((d) =>
        d.documentNo.toLowerCase().includes(needle) ||
        (d.controlNo ?? '').toLowerCase().includes(needle));

  const pageCount = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  // AP and AR can hold different counts, and a filter shrinks the set under a page that is
  // already turned. Clamped once and used for the slice, the label AND both buttons — a
  // clamp applied to only some of them is how a footer ends up reading "Page 4 of 2".
  const safePage = Math.min(Math.max(1, page), pageCount);
  const docs = matched.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const file = files.find((f) => f.fileType.endsWith(side));

  // Conditional on purpose: "N of N" invites someone to check the arithmetic.
  const countPhrase = held === 0
    ? `all ${plural(batch.itemCount, 'document', 'documents')} emitted`
    : `${batch.itemCount} of ${batch.consideredCount} documents emitted`;
  const triggerLabel = batch.trigger === 'MANUAL' ? 'Manual run' : batch.trigger;

  let sub: string;
  if (aborted) {
    sub = `${secs === null ? 'Stopped' : `Stopped after ${secs}s`} · ${triggerLabel} · ${plural(batch.consideredCount, 'document', 'documents')} considered · none emitted`;
  } else if (failed) {
    sub = `${secs === null ? 'Stopped' : `Stopped after ${secs}s`} · ${triggerLabel} · ${plural(batch.consideredCount, 'document', 'documents')} considered · run did not complete`;
  } else if (voided) {
    sub = `${secs === null ? '' : `Took ${secs}s · `}${triggerLabel} · ${countPhrase}${batch.finishedAt ? ` · voided ${fmtDateTime(batch.finishedAt)}` : ''}`;
  } else {
    const upload = uploaded && batch.uploadedAt
      // Dated, not just timed: the confirmation can fall on a later day than the run.
      ? ` · marked uploaded ${fmtDateTime(batch.uploadedAt)}`
      : ' · not yet uploaded';
    sub = `${secs === null ? '' : `Took ${secs}s · `}${triggerLabel} · ${countPhrase}${upload}`;
  }

  return (
    <div className={className}>
      <div className={bpCard}>
        <div className={bpCardHead}>
          <div className="min-w-0">
            <div className={bpCrumb}>
              <button type="button" className={cn(linkish, 'no-underline')} onClick={onBack}>
                Batch posting
              </button>
              <IcChevron className="text-bp-muted-2" />
              <button type="button" className={cn(linkish, 'no-underline')} onClick={onOpenHistory}>
                Batch history
              </button>
              <IcChevron className="text-bp-muted-2" />
              {fmtDateTime(batch.startedAt)}
            </div>

            <h3 className={bpCardTitle}>
              {/* Identified by START TIME — there is no batch number and no actor. */}
              Batch · {fmtDateTime(batch.startedAt)}
              <span
                className={cn(pill, PILL[statusLabel] ?? PILL.VOIDED)}
                title={
                  batch.status === 'PARTIAL' && held > 0
                    ? `The run finished; ${plural(held, 'document', 'documents')} ${held === 1 ? 'was' : 'were'} held back and will go out in a later run.`
                    : undefined
                }
              >
                {statusLabel}
                {/* PARTIAL never stands alone: unglossed it reads as an alarm when it is a
                    normal outcome. The enum stays intact for history and API parity. */}
                {batch.status === 'PARTIAL' && held > 0 && (
                  <span className="font-semibold"> · {held} held back</span>
                )}
              </span>
              {/* UPLOADED JOINS the status, it does not replace it — a batch is PARTIAL
                  *and* uploaded, and losing the run outcome loses why it is partial. */}
              {uploaded && <span className={cn(pill, pillUploaded)}>UPLOADED</span>}
            </h3>
            <p className={bpCardSub}>{sub}</p>
          </div>

          <div className={bpCardAct}>
            {/* After upload these are REMOVED, not disabled. A greyed control that errors
                on click invites the attempt and teaches people to click through warnings. */}
            {canVoid && (
              <button
                type="button"
                className={cn(bpBtnGhost, bpBtnSm, 'border-bp-danger-line text-bp-danger hover:bg-bp-danger-soft')}
                onClick={onVoid}
              >
                Void batch…
              </button>
            )}
            {/* Upload removes two buttons and ADDS none: a header "Download files" would
                duplicate the per-file buttons already on the rows. */}
            {canMarkUploaded && (
              <button type="button" className={cn(bpBtnPrimary, bpBtnSm)} onClick={() => setDialog(true)}>
                <IcLock s={14} /> Mark uploaded…
              </button>
            )}
            {(failed || aborted) && (
              <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={() => onCopyDetails?.(batch)}>
                <IcCopy /> Copy details
              </button>
            )}
          </div>
        </div>

        <div className={bpCardPad}>
          {voided ? (
            <>
              <Banner tone="neutral">
                <span>
                  <b>
                    {reaped
                      ? 'This run stalled and was released automatically — its files are no longer valid.'
                      : 'This batch was voided — its files are no longer valid.'}
                  </b>{' '}
                  {/* Future tense: at void time nothing has re-exported yet. */}
                  All <b>{plural(batch.itemCount, 'document', 'documents')}</b> went back to the
                  pending pool and will be re-exported by the next run. Nothing was deleted; the
                  record is kept for audit.
                  {batch.notes && (
                    <>
                      <br />
                      <span className="text-bp-muted">Reason recorded: “{batch.notes}”</span>
                    </>
                  )}
                </span>
              </Banner>
              {/* Trash, not an empty tray: these files EXISTED and were destroyed. */}
              <div className={gone}>
                <IcTrash s={15} className="shrink-0 text-bp-muted-2" />
                <span>
                  {files.length === 2 ? 'Both files were' : `All ${files.length} files were`}{' '}
                  nullified when this batch was voided, so there is nothing to download. Their row
                  counts and control totals remain in{' '}
                  <button type="button" className={linkish} onClick={onOpenHistory}>batch history</button>{' '}
                  for reconciliation.
                </span>
              </div>
            </>
          ) : failed ? (
            <>
              <Banner tone="danger">
                <span>
                  {aborted ? (
                    <>
                      <b>Send these details to engineering — this is a calculation fault, not a data problem.</b>{' '}
                      A safety check refused the run before anything was emitted.
                    </>
                  ) : (
                    <>
                      {/* NOT "nothing was exported": files are written before the run
                          commits, so a thrown run may well have produced them. What is
                          guaranteed is that none of it reached the ledger. */}
                      <b>The run failed part-way through.</b> Nothing reached BC365 and nothing is
                      final — whatever this run got as far as writing is discarded.
                    </>
                  )}
                  {batch.notes && <code className={machine}>{batch.notes}</code>}
                </span>
              </Banner>

              {aborted ? (
                <>
                  <div className={revNote}>
                    <IcNoEntry className="mt-px shrink-0 text-bp-warn" />
                    <div>
                      <b>Running again will not fix this.</b> All{' '}
                      <b>{plural(batch.consideredCount, 'document', 'documents')}</b> are back in
                      the pending pool, but the check that refused them will refuse them again — a
                      failed invariant means a calculation is wrong, not the data.
                    </div>
                  </div>
                  {/* Empty tray, not trash: nothing was ever written to destroy. */}
                  <div className={gone}>
                    <IcTray s={15} className="shrink-0 text-bp-muted-2" />
                    <span>
                      No files and no documents exist for this batch, so there is nothing to
                      download or reconcile.{' '}
                      <button type="button" className={linkish} onClick={onOpenHistory}>
                        Back to batch history
                      </button>
                    </span>
                  </div>
                  <div className={findline}>
                    <IcArchive s={13} className="mt-0.5 shrink-0 text-bp-muted-2" />
                    <span>
                      The batch stays in history marked <b className="text-bp-ink-2">VOIDED</b>{' '}
                      with this machine reason recorded.
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-3">
                    <Banner tone="info">
                      This batch is voided and released automatically after{' '}
                      <b>{batch.staleAfterMinutes} minutes</b>, and its {batch.consideredCount}{' '}
                      documents return to the pending pool. Unlike an aborted run,{' '}
                      <b>re-running may well succeed</b> — the failure was a transport error, not a
                      refused calculation.
                    </Banner>
                  </div>
                  <div className="mt-[14px] flex flex-wrap items-center gap-[14px] border-t border-bp-line-2 pt-[14px]">
                    {/* There is no release endpoint — this is a void with an auto-supplied
                        reason. All it buys is skipping the wait. */}
                    <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onRelease}>
                      Release documents now
                    </button>
                    <span className="max-w-[56%] min-w-[220px] text-[11.5px] leading-[1.45] text-bp-muted">
                      Releasing skips the wait. Either way the batch ends up in history marked
                      VOIDED — nothing reached BC365, so there is nothing to undo.
                    </span>
                  </div>
                  <div className={gone}>
                    <IcTrash s={15} className="shrink-0 text-bp-muted-2" />
                    <span>
                      No downloadable files exist for this batch.{' '}
                      <button type="button" className={linkish} onClick={onOpenHistory}>
                        Back to batch history
                      </button>
                    </span>
                  </div>
                </>
              )}
            </>
          ) : uploaded ? (
            <Banner tone="locked">
              <span>
                <b>This batch is in BC365 and is now read-only.</b> The{' '}
                <b>{plural(batch.itemCount, 'document', 'documents')} it exported</b> can’t be re-exported and the batch
                can’t be voided. If something is wrong, the correction is a credit memo in BC365 —
                SIMCA can’t un-post it.
                {/* Two different sets, and conflating them would say the held-back
                    documents are locked too when they are back in the pool. */}
                {held > 0 && (
                  <> The <b>{plural(held, 'document', 'documents')} held back</b> {held === 1 ? 'is' : 'are'} unaffected — they returned to the
                  pool and will go out in a later run.</>
                )}{' '}
                Everything below stays available for reconciliation.
              </span>
            </Banner>
          ) : (
            <Banner tone={held === 0 ? 'ok' : 'info'}>
              <span>
                <b>
                  {held === 0 && 'Nothing was held back — d'}
                  {held !== 0 && 'D'}ownload {fileWord(files.length)} files and import them into
                  BC365, then come back and mark this batch uploaded.
                </b>{' '}
                SIMCA doesn’t talk to BC365 — the import is done by hand, and marking uploaded is
                how SIMCA learns it happened.
              </span>
            </Banner>
          )}

          {/* Files PERSIST after upload: that is exactly when someone reconciles SIMCA
              against what landed in BC365. */}
          {hasFiles && files.length > 0 && (
            <div className="mt-[14px] grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {files.map((f) => (
                <div className={fileTile} key={f.name}>
                  <div className="min-w-0 flex-1">
                    <div className="font-bp-mono text-[12px] font-bold tracking-[.02em] text-bp-ink">
                      {f.name}
                    </div>
                    <div className="mt-[5px] flex flex-wrap items-center gap-[7px] text-[11.5px] text-bp-muted">
                      {f.rowCount.toLocaleString('en-US')} {f.rowCount === 1 ? 'row' : 'rows'}
                      <span className={sdot} />
                      control total{' '}
                      <span className={cn('font-bold tabular-nums', parseAmount(f.controlTotal) < 0 ? 'text-bp-danger' : 'text-bp-ink-2')}>
                        {signedTotal(f.controlTotal)}
                      </span>
                      <span className={sdot} />
                      sha256 <code className="font-bp-mono break-all">{f.checksum}</code>
                    </div>
                  </div>
                  <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={() => onDownload?.(f)}>
                    <IcDownload /> Download
                  </button>
                </div>
              ))}
            </div>
          )}

          {/*
            A batch-level findings count. Per-row chips cannot answer "how many?" across
            four pages, and this deliberately survives upload — reconciliation is when it
            matters most. Names its subject because the banner above it talks about a
            different set.
          */}
          {hasFiles && warnCount > 0 && (
            <div className={findline}>
              <IcFlag className="mt-0.5 shrink-0 text-bp-muted-2" />
              <span>
                <b className="text-bp-ink-2">
                  {warnCount} of the {batch.itemCount} exported document{batch.itemCount === 1 ? '' : 's'}
                  {warnCount === 1 ? ' carries' : ' carry'} a warning
                </b>{' '}
                — {warnCount === 1 ? 'it' : 'they'} exported anyway and need
                {warnCount === 1 ? 's' : ''} no action. Each is chipped in the Findings column
                below.
              </span>
            </div>
          )}

          {canMarkUploaded && (
            <div className={revNote}>
              <IcWarn s={15} className="mt-px shrink-0 text-bp-warn" />
              <div><RevNote /></div>
            </div>
          )}
        </div>

        {hasDocs && (
          <>
            <div className={tbar}>
              <div className={segWrap} role="group" aria-label="Which side of the batch to show">
                {(['AP', 'AR'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={side === s}
                    className={segBtn}
                    // Reset the page: AP and AR can differ in length, so keeping page 3
                    // when the other side has two would land on an empty table.
                    onClick={() => { setSide(s); setPage(1); }}
                  >
                    {s} · {bySide[s].length}
                  </button>
                ))}
              </div>

              {/*
                Switching sides flips every sign, so the side and its meaning are stated
                together — a column of negatives with no explanation reads as an error.

                The signs here describe the G/L LINES, which is what this table shows. That is
                the opposite of the party line's sign, and the copy previously stated the party
                line's: "Showing the AP side … so amounts are negative" sat directly above a
                column of positives, with the AR side mirroring the same error. On a screen whose
                footer invites line-by-line reconciliation against the CSV, prose that
                contradicts the visible column makes the reader distrust one or the other.

                Per posting-document.builder: on AP the G/L lines are positive (fees and the
                deductible negative) and the Vendor party line is −Σ(G/L); on AR the G/L lines
                are negative and the Customer party line is positive. The file's control total is
                the PARTY total, which is why CA_AP's is negative while this table adds to a
                positive — and saying so is the only way the two numbers stop looking like a
                contradiction.
              */}
              <span className="min-w-0 text-[11.5px] text-bp-muted">
                {side === 'AP' ? (
                  <>Showing the <b className="text-bp-ink-2">AP</b> side — what TAG pays the shop. These G/L lines are positive and are offset by one negative <b className="text-bp-ink-2">Vendor</b> line per document, which is what the file&rsquo;s negative control total adds up.</>
                ) : (
                  <>Showing the <b className="text-bp-ink-2">AR</b> side — what the carrier is billed. These G/L lines are negative and are offset by one positive <b className="text-bp-ink-2">Customer</b> line per document, which is what the file&rsquo;s positive control total adds up.</>
                )}
              </span>

              <div className="relative ml-auto shrink-0">
                <IcSearch className="pointer-events-none absolute top-1/2 left-[9px] -translate-y-1/2 text-bp-muted-2" />
                <input
                  type="text"
                  className={cn(bpInput, 'w-[210px] rounded-[8px] bg-white py-[7px] pr-[11px] pl-[30px] text-[12.5px]')}
                  placeholder="Jump to control no. or document"
                  aria-label="Jump to control number or document"
                  value={find}
                  onChange={(e) => { setFind(e.target.value); setPage(1); }}
                />
              </div>
            </div>

            <div className={tscroll}>
              <div className={dthead} role="row">
                <span />
                <span>Document</span>
                <span>Party</span>
                <span className={r}>G/L lines</span>
                <span className={r}>G/L lines total</span>
                <span className={r}>Findings</span>
              </div>
              {docs.length === 0 ? (
                <div className="px-6 py-12 text-center text-[13px] text-bp-muted">
                  No document matches “{find}”. Search looks at the control number and the
                  document number.
                </div>
              ) : (
                docs.map((d) => <DocRow key={d.key} doc={d} />)
              )}
            </div>

            <div className={tfoot}>
              <span>
                Page <b className="text-bp-ink-2">{safePage}</b> of {pageCount} · {PAGE_SIZE} per
                page · file order, so the table reconciles line-by-line against the CSV
                {file ? ` · ${file.rowCount.toLocaleString('en-US')} ${file.rowCount === 1 ? 'row' : 'rows'} in this file` : ''}
              </span>
              <span className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  className={cn(bpBtnGhost, bpBtnSm)}
                  disabled={safePage === 1}
                  onClick={() => setPage(safePage - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className={cn(bpBtnGhost, bpBtnSm)}
                  disabled={safePage >= pageCount}
                  onClick={() => setPage(safePage + 1)}
                >
                  Next {PAGE_SIZE}
                </button>
              </span>
            </div>
          </>
        )}
      </div>

      {dialog && (
        <MarkUploadedDialog
          batch={batch}
          onCancel={() => setDialog(false)}
          onConfirm={() => { onMarkUploaded?.(); setDialog(false); }}
        />
      )}
    </div>
  );
}
