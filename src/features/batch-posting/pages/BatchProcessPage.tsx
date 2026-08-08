import { useCallback, useMemo, useState } from 'react';

import { toast } from 'sonner';

import type { ApiErrorResponse } from '../../../types/api.types';
import { batchPostingApi } from '../api/batchPosting.api';
import { FINDING_COPY } from '../findingCopy';
import { useBatchData } from '../useBatchData';
import type { BatchDetail, BatchFileSummary, BatchHistoryRow, PostingFileType } from '../types';

/**
 * BATCH PROCESS — legacy SIMCA's "Batched Invoice" screen.
 *
 * One screen, not two, because that is what it is in legacy: the list of batches on the
 * LEFT and the selected batch on the RIGHT (screen recording 2026-08-06, video 11:04 —
 * "Active batch process : 726 / Contains 134 invoices", the print actions, and the export
 * files grouped by country). We had shipped those halves as separate routes, which is how
 * the nav ended up with two Finance rows for one job.
 *
 * THE WORKFLOW IS LEGACY'S, and it is a three-state machine on the right-hand panel:
 *
 *   nothing active   "There are N invoices available for batch process"        -> Confirm
 *   CREATED          "Active batch process : 1006 / Contains 2 invoices"       -> EXPORT BATCH
 *   exported         "Exported on <date>" + AP/AR files per country            -> Download
 *
 * Those map one-for-one onto the backend: the pending pool, status CREATED, and
 * COMPLETED/PARTIAL. Confirm claims and validates the documents and writes nothing;
 * EXPORT BATCH rebuilds the files from what Confirm stored and commits.
 *
 * WHAT WE KEEP THAT LEGACY HAS NOT. Legacy exports everything in the pool and finds out
 * afterwards. Ours validates each document pair first and HOLDS BACK any that would post
 * wrongly, so the causes are listed INLINE on this panel. Dropping that to match legacy
 * exactly would mean knowingly posting documents we already know are wrong.
 *
 * That list is also what replaces the exception queue, which Akash asked to remove and
 * legacy never had. The queue was a whole page — breadcrumb, heading, refresh, three
 * section banners — to report one held document, and it sat one navigation away from the
 * moment the decision is actually made. The information is load-bearing; the screen was
 * not. Its route still resolves for the repair flows that link into it.
 */

// ── helpers ─────────────────────────────────────────────────────────────────

/** Legacy groups the download links by country, AR before AP. */
const FILE_ORDER: PostingFileType[] = ['CA_AR', 'CA_AP', 'US_AR', 'US_AP'];

const COUNTRY_OF: Record<PostingFileType, string> = {
  CA_AR: 'Canada', CA_AP: 'Canada',
  US_AR: 'United States', US_AP: 'United States',
};

/**
 * Files bucketed by country, in legacy's order.
 *
 * Australia is deliberately absent. The legacy export emits an `_AU.xlsx` alongside CAN
 * and US, so the recording reads as three live countries — but Julie confirmed on the
 * 2026-08-06 call that there are no Australian shops yet and AU can wait for v2. Those
 * buckets are empty, and rendering an empty "Australia" heading would invent a market.
 */
function byCountry(files: readonly BatchFileSummary[]): Array<[string, BatchFileSummary[]]> {
  const out = new Map<string, BatchFileSummary[]>();
  for (const type of FILE_ORDER) {
    const f = files.find((x) => x.fileType === type);
    if (!f) continue;
    const country = COUNTRY_OF[type];
    const list = out.get(country);
    if (list) list.push(f);
    else out.set(country, [f]);
  }
  return [...out];
}

const dateTime = (iso: string | null): string =>
  (iso ? new Date(iso).toLocaleString(undefined, {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }) : '—');

/** Legacy's Exported column is a plain Yes / No, never a status name. */
const exportedLabel = (r: BatchHistoryRow): string =>
  (r.status === 'COMPLETED' || r.status === 'PARTIAL' ? 'Yes' : 'No');

const isFinished = (s: BatchDetail['status']): boolean => s === 'COMPLETED' || s === 'PARTIAL';

/**
 * A batch that will never produce anything.
 *
 * VOIDED returned its documents to the pool; FAILED stopped part-way and the reaper will
 * return them. Either way there is nothing to export, download or print, and the panel has
 * to say so — it previously rendered a dead batch identically to a healthy one, right down
 * to "Contains 2 invoices", which is true of a batch whose invoices are no longer in it.
 */
const isDead = (s: BatchDetail['status']): boolean => s === 'VOIDED' || s === 'FAILED';

// ── styles ──────────────────────────────────────────────────────────────────

const shell   = 'flex flex-col gap-4 p-6 lg:flex-row lg:items-start';
const listCol = 'min-w-0 flex-1 rounded-lg border border-slate-200 bg-white';
const panel   = 'w-full shrink-0 rounded-lg border border-slate-200 bg-white lg:w-[420px]';
const head    = 'border-b border-slate-100 px-5 py-4';
const title   = 'text-[15px] font-semibold text-slate-900';
const sub     = 'mt-0.5 text-[12.5px] text-slate-500';
const pad     = 'px-5 py-4';
const th      = 'px-5 py-2.5 text-left text-[11.5px] font-semibold uppercase tracking-wide text-slate-500';
const td      = 'px-5 py-3 text-[13px] text-slate-700';
const btnMain = 'inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 '
              + 'text-[13.5px] font-semibold text-white transition-colors hover:bg-slate-800 '
              + 'disabled:cursor-not-allowed disabled:opacity-50';
const btnGhost = 'inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 '
               + 'text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 '
               + 'disabled:cursor-not-allowed disabled:opacity-50';
const linkish = 'text-[12.5px] font-medium text-blue-700 underline-offset-2 hover:underline';

// ── page ────────────────────────────────────────────────────────────────────

export function BatchProcessPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'confirm' | 'export' | null>(null);

  // Print panel. `printCarrier === null` means All carriers, which is also the default —
  // the whole batch is the ordinary job and one carrier is the errand.
  const [printOpen, setPrintOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printCarrier, setPrintCarrier] = useState<string | null>(null);
  const [carriers, setCarriers] = useState<Array<{ carrier: string; count: number }>>([]);

  // The shop-side print, mirroring the carrier one. `null` = all shops.
  const [woOpen, setWoOpen] = useState(false);
  const [woShop, setWoShop] = useState<string | null>(null);
  const [shops, setShops] = useState<Array<{ code: string; name: string; count: number }>>([]);

  const history = useBatchData(() => batchPostingApi.history({ take: 50 }), []);
  const preview = useBatchData(() => batchPostingApi.preview(), []);

  const rows = useMemo(() => history.data?.items ?? [], [history.data]);

  /*
   * The ACTIVE batch is the confirmed one, and there is at most one — the database
   * enforces that with a filtered unique index, so `find` is exact rather than a guess.
   */
  const active = useMemo(() => rows.find((r) => r.status === 'CREATED') ?? null, [rows]);

  // Selection follows the active batch until a person picks a row. Legacy opens on
  // whatever is in flight, which is the thing you came to the screen to act on.
  const shownId = selectedId ?? active?.id ?? rows[0]?.id ?? null;
  const detail  = useBatchData(
    () => (shownId ? batchPostingApi.detail(shownId) : Promise.resolve(null)),
    [shownId],
  );

  const reloadAll = useCallback(() => {
    history.reload(); preview.reload(); detail.reload();
  }, [history, preview, detail]);

  const onConfirm = useCallback(async () => {
    // Single-use key, minted per click so a double-click cannot have the second press
    // silently replay the first.
    const key = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setBusy('confirm');
    try {
      const summary = await batchPostingApi.confirm(key);
      setSelectedId(summary.batchId);
      toast.success(
        summary.included > 0
          ? `Batch created — ${summary.included} invoice${summary.included === 1 ? '' : 's'}. Nothing is exported yet.`
          : 'Batch created, but no document could be included. See what was held back.',
      );
      reloadAll();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The batch could not be created.');
    } finally {
      setBusy(null);
    }
  }, [reloadAll]);

  const onExport = useCallback(async (batchId: string) => {
    setBusy('export');
    try {
      const summary = await batchPostingApi.exportBatch(batchId);
      toast.success(`Exported — ${summary.files.length} file${summary.files.length === 1 ? '' : 's'} ready to download.`);
      reloadAll();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The batch could not be exported.');
    } finally {
      setBusy(null);
    }
  }, [reloadAll]);

  /** Loaded when the panel opens, not on every render — it is a per-batch query. */
  const loadCarriers = useCallback(async (batchId: string) => {
    try {
      setCarriers(await batchPostingApi.carriersInBatch(batchId));
    } catch {
      // Non-fatal: All carriers still works without the list, and failing the whole print
      // because a dropdown could not be populated would be the wrong trade.
      setCarriers([]);
    }
  }, []);

  const onPrint = useCallback(async (batchId: string) => {
    setPrinting(true);
    try {
      await batchPostingApi.printCarrierInvoices(batchId, printCarrier);
      setPrintOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The invoices could not be printed.');
    } finally {
      setPrinting(false);
    }
  }, [printCarrier]);

  const loadShops = useCallback(async (batchId: string) => {
    try { setShops(await batchPostingApi.shopsInBatch(batchId)); } catch { setShops([]); }
  }, []);

  const onPrintWorkOrders = useCallback(async (batchId: string) => {
    setPrinting(true);
    try {
      await batchPostingApi.printWorkOrders(batchId, woShop);
      setWoOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The work orders could not be printed.');
    } finally {
      setPrinting(false);
    }
  }, [woShop]);

  const onDownload = useCallback(async (batchId: string, f: BatchFileSummary) => {
    try {
      await batchPostingApi.downloadFile(batchId, f.fileType, f.name);
    } catch (err) {
      // The server explains WHY a file is refused (voided, still running, checksum
      // mismatch) and each implies a different next step, so it is surfaced verbatim.
      toast.error(err instanceof Error ? err.message : 'The file could not be downloaded.');
    }
  }, []);

  const d = detail.data;
  const available = preview.data?.included ?? 0;
  const held      = preview.data?.excluded ?? 0;

  // EXCLUDE only — a warning exports anyway, so putting it in front of someone deciding
  // whether to confirm asks them to act on something that needs no action.
  const heldCauses = (preview.data?.digest ?? []).filter((g) => g.severity === 'EXCLUDE');

  return (
    <div className={shell}>
      {/* ── LEFT: the batch list ──────────────────────────────────────────── */}
      <section className={listCol}>
        <div className={cnHead()}>
          <div>
            <h2 className={title}>Batched Invoice</h2>
            <p className={sub}>Every batch, newest first. Select one to see its files.</p>
          </div>
          <button type="button" className={btnGhost} onClick={reloadAll}>Refresh</button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="border-b border-slate-100 bg-slate-50/60">
              <tr>
                <th className={th}>No.</th>
                <th className={th}>Total</th>
                <th className={th}>Date Created</th>
                <th className={th}>Exported</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td className={`${td} text-slate-500`} colSpan={4}>
                    {history.loading ? 'Loading…' : 'No batches yet. Confirm one to get started.'}
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={
                    'cursor-pointer border-b border-slate-50 transition-colors '
                    + (r.id === shownId ? 'bg-slate-900/[0.06]' : 'hover:bg-slate-50')
                  }
                >
                  <td className={`${td} font-semibold text-slate-900`}>{r.batchNo}</td>
                  <td className={td}>{r.itemCount}</td>
                  <td className={td}>{dateTime(r.startedAt)}</td>
                  {/*
                    "No" alone is true but useless on a voided batch, and it read as the
                    literal string "Novoided" — the margin separated it visually while the
                    text content ran the two words together, which is what a screen reader
                    announces and what any text assertion sees.
                    Parenthesised and spaced, so it reads as one phrase either way.
                  */}
                  <td className={td}>
                    <span>{exportedLabel(r)}</span>
                    {r.status === 'CREATED' && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        awaiting export
                      </span>
                    )}
                    {(r.status === 'VOIDED' || r.status === 'FAILED') && (
                      <span className="ml-2 text-[11.5px] text-slate-400">
                        {' '}({r.status === 'VOIDED' ? 'voided' : 'failed'})
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── RIGHT: the active batch, or the invitation to create one ──────── */}
      <aside className={panel}>
        {/*
          NO ACTIVE BATCH — legacy's "There are N invoices available for batch process /
          There is no active batch process. By pressing confirm you will create a new batch."
        */}
        {!active && (
          <>
            <div className={head}>
              <h2 className={title}>New batch</h2>
              <p className={sub}>There is no active batch process.</p>
            </div>
            <div className={pad}>
              <p className="text-[13.5px] text-slate-700">
                There {available === 1 ? 'is' : 'are'}{' '}
                <strong className="font-semibold text-slate-900">{available}</strong>{' '}
                invoice{available === 1 ? '' : 's'} available for batch process.
              </p>

              {/*
                HELD-BACK DOCUMENTS, INLINE — replacing a whole screen.

                Legacy has no exception queue because legacy has nothing to queue: it exports
                the entire pool and finds out afterwards. Ours validates each AP/AR pair
                first and holds back anything that would post wrong figures, so this
                information cannot simply be dropped along with the screen — a held document
                that nobody is told about silently never exports.

                But it does not need a page. The queue spends a breadcrumb, a heading, a
                refresh control and three section banners to say "one document, one cause",
                and it is a second place to look at the moment you are deciding whether to
                press Confirm. The causes are right here instead, where the decision is.

                EXCLUDE ONLY. The queue gave warnings equal billing under a header reading
                "exported anyway, no action required" — prominence inviting work that by its
                own admission is not needed. Warnings belong on the batch afterwards, not in
                front of the person about to create one.

                AND IT IS ONE QUIET LINE, not an alert box. It was an amber panel with a
                heading, a hint per cause and two lines promising nothing was lost — the
                loudest thing on the screen, for a condition that is routine, blocks
                nothing, and cannot be acted on from here anyway (fixing it means editing a
                price rule elsewhere). Amber says "act now"; this is "here is where the
                other one went". The claim numbers survived because "1 held back" cannot be
                acted on without them.
              */}
              {heldCauses.length > 0 && (
                <p className="mt-1.5 text-[12.5px] text-slate-500">
                  {held} held back —{' '}
                  {heldCauses.map((g, i) => (
                    <span key={g.code}>
                      {i > 0 && '; '}
                      {FINDING_COPY[g.code]?.title ?? g.code}
                      {/* WHICH claim, because "1 held back" cannot be acted on without it.
                          This is the one detail that survived the box. */}
                      {g.documentNos.length > 0 && ` (${g.documentNos.slice(0, 4).join(', ')}${
                        g.documentNos.length > 4 ? `, +${g.documentNos.length - 4}` : ''})`}
                    </span>
                  ))}
                </p>
              )}

              <p className="mt-3 text-[12.5px] text-slate-500">
                Pressing Confirm creates a new batch. Nothing is exported until you press
                Export batch, and a confirmed batch can still be voided.
              </p>

              <button
                type="button"
                className={`${btnMain} mt-4`}
                disabled={busy !== null || available === 0}
                onClick={onConfirm}
              >
                {busy === 'confirm' ? 'Creating…' : 'Confirm'}
              </button>
              {available === 0 && (
                <p className="mt-2 text-center text-[12px] text-slate-500">
                  Nothing to batch — audit an invoice first.
                </p>
              )}
            </div>
          </>
        )}

        {/*
          A BATCH IS SELECTED — legacy's "Active batch process : 726".

          Rendered whenever a row is selected, INDEPENDENT of whether a batch is active:
          with none active you get the Confirm invitation above and can still click back
          through past batches to re-download their files, which is most of what this
          screen is used for between exports.
        */}
        {d && (
          <>
            {!active && <div className="border-t border-slate-100" />}
            <div className={head}>
              <h2 className={title}>
                {d.status === 'CREATED' ? 'Active batch process' : 'Batch'} : {d.batchNo}
              </h2>
              {/*
                "Contains 2 invoices" is FALSE of a voided batch — its invoices went back
                to the pool and will go out in a later one. The panel used to print it
                anyway, so a dead batch read exactly like a healthy one and the only clue
                was the "(voided)" in the list you had clicked from.
              */}
              <p className={sub}>
                {isDead(d.status)
                  ? `Held ${d.itemCount} invoice${d.itemCount === 1 ? '' : 's'} when it was ${
                    d.status === 'VOIDED' ? 'voided' : 'stopped'}`
                  : `Contains ${d.itemCount} invoice${d.itemCount === 1 ? '' : 's'}`}
              </p>
            </div>

            <div className={pad}>
              <dl className="space-y-1.5 text-[12.5px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Created on</dt>
                  <dd className="text-slate-800">{dateTime(d.startedAt)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  {/*
                    Legacy prints "Created by : keviny". We have no createdBy column on
                    Batch, so this states what we actually know rather than inventing a
                    name — MANUAL means a person pressed Confirm, AUTO means the schedule.
                  */}
                  <dt className="text-slate-500">Started by</dt>
                  <dd className="text-slate-800">{d.trigger === 'AUTO' ? 'Schedule' : 'Manual'}</dd>
                </div>
                {/* Not on a dead batch: "held back" describes a decision that was undone
                    when its documents went back to the pool, so it reads as a live problem
                    when it is history. */}
                {!isDead(d.status) && d.consideredCount > d.itemCount && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Held back</dt>
                    <dd className="text-slate-600">{d.consideredCount - d.itemCount}</dd>
                  </div>
                )}
              </dl>

              {/*
                SAY IT PLAINLY. The panel showed a voided batch exactly as it showed a
                healthy one, so the only signal was the "(voided)" in the row you clicked —
                and "Contains 2 invoices" actively contradicted it. Naming the consequence,
                not just the status, because "voided" alone does not tell you where the
                invoices went.
              */}
              {isDead(d.status) && (
                <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600">
                  {d.status === 'VOIDED' ? 'Voided' : 'Stopped before it finished'} — its
                  {' '}invoices went back to the pool and go out in a later batch. There are no
                  {' '}files to download.
                  {d.notes && <span className="mt-1 block text-slate-500">{d.notes}</span>}
                </p>
              )}

              {/* CREATED — the export has not happened yet. */}
              {d.status === 'CREATED' && (
                <>
                  <button
                    type="button"
                    className={`${btnMain} mt-4`}
                    disabled={busy !== null}
                    onClick={() => onExport(d.id)}
                  >
                    {busy === 'export' ? 'Exporting…' : 'Export batch'}
                  </button>
                  <p className="mt-2 text-[12px] text-slate-500">
                    Writes the AP and AR files and posts the documents. The figures are the
                    ones confirmed above — a price rule changed since then will not alter them.
                  </p>
                </>
              )}

              {/* EXPORTED — legacy lists the files grouped by country. */}
              {isFinished(d.status) && (
                <div className="mt-4">
                  <p className="text-[12.5px] font-semibold text-slate-900">
                    Exported on {dateTime(d.finishedAt)}
                  </p>

                  {(d.files ?? []).length === 0 && (
                    <p className="mt-2 text-[12.5px] text-slate-500">This batch produced no files.</p>
                  )}

                  {byCountry(d.files ?? []).map(([country, files]) => (
                    <div key={country} className="mt-3">
                      <p className="rounded bg-slate-100 px-2.5 py-1.5 text-[12px] font-semibold text-slate-700">
                        {country}
                      </p>
                      <ul className="mt-1.5 space-y-1.5">
                        {files.map((f) => (
                          <li key={f.fileType} className="flex items-center justify-between gap-3">
                            <span className="min-w-0 truncate text-[12.5px] text-slate-700">{f.name}</span>
                            <button
                              type="button"
                              className={linkish}
                              onClick={() => onDownload(d.id, f)}
                            >
                              Download
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {/*
                Legacy puts these beside the export on the same panel. Not built yet, and
                shown disabled rather than hidden so the screen matches the workflow people
                know and nobody hunts for a button that is simply not written.

                NOT ON A DEAD BATCH. A voided or failed batch has no documents to print —
                they went back to the pool — so offering the buttons at all, even greyed,
                poses a question with no answer.

                And the reason is written ON the screen. It used to live in a `title`
                tooltip, which is only an explanation for someone who already suspects
                there is one; the first person to see it simply asked why the buttons were
                dead.
              */}
              {!isDead(d.status) && (
              <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  className={btnGhost}
                  disabled={printing}
                  onClick={() => { setPrintOpen((v) => !v); setWoOpen(false); void loadCarriers(d.id); }}
                >
                  {printing ? 'Preparing…' : 'Print Carrier Invoices'}
                </button>
                <button
                  type="button"
                  className={btnGhost}
                  disabled={printing}
                  onClick={() => { setWoOpen((v) => !v); setPrintOpen(false); void loadShops(d.id); }}
                >
                  {printing ? 'Preparing…' : 'Print Work Orders'}
                </button>
              </div>

              {/*
                All shops / One shop — the option legacy does not have, and the one it needs
                most. Legacy prints every work order in control-number order, so in batch 734
                Speedy Glass of Langley's four land on pages 1, 6, 12 and 13 of 43; picking
                one shop's paperwork out of 200 pages is not a task anyone finishes. Ours
                groups by shop even in "all", so the combined print splits by tearing.
              */}
              {woOpen && (
                <div className="mt-3 rounded-md border border-slate-200 bg-slate-50/60 p-3">
                  <label className="flex items-center gap-2 text-[12.5px] text-slate-700">
                    <input
                      type="radio" name="woScope" checked={woShop === null}
                      onChange={() => setWoShop(null)}
                    />
                    All shops
                  </label>
                  <label className="mt-1.5 flex items-center gap-2 text-[12.5px] text-slate-700">
                    <input
                      type="radio" name="woScope" checked={woShop !== null}
                      onChange={() => setWoShop(shops[0]?.code ?? '')}
                      disabled={shops.length === 0}
                    />
                    One shop
                  </label>
                  {woShop !== null && (
                    <select
                      className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-[12.5px]"
                      value={woShop}
                      onChange={(e) => setWoShop(e.target.value)}
                    >
                      {shops.map((sh) => (
                        <option key={sh.code} value={sh.code}>{sh.name} ({sh.count})</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className={`${btnMain} mt-3`}
                    disabled={printing}
                    onClick={() => onPrintWorkOrders(d.id)}
                  >
                    {printing ? 'Preparing…' : 'Print work orders'}
                  </button>
                </div>
              )}

              {/*
                Legacy's "Print carrier invoice panel" — All Carriers / One Carrier and a
                dropdown — inline rather than a modal. It is two choices and a button; a
                modal would dim the batch you are printing FROM, which is the context that
                makes the choice meaningful.
              */}
              {printOpen && (
                <div className="mt-3 rounded-md border border-slate-200 bg-slate-50/60 p-3">
                  <label className="flex items-center gap-2 text-[12.5px] text-slate-700">
                    <input
                      type="radio" name="printScope" checked={printCarrier === null}
                      onChange={() => setPrintCarrier(null)}
                    />
                    All carriers
                  </label>
                  <label className="mt-1.5 flex items-center gap-2 text-[12.5px] text-slate-700">
                    <input
                      type="radio" name="printScope" checked={printCarrier !== null}
                      onChange={() => setPrintCarrier(carriers[0]?.carrier ?? '')}
                      disabled={carriers.length === 0}
                    />
                    One carrier
                  </label>
                  {printCarrier !== null && (
                    <select
                      className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-[12.5px]"
                      value={printCarrier}
                      onChange={(e) => setPrintCarrier(e.target.value)}
                    >
                      {/* Only carriers this batch contains, so every option prints something. */}
                      {carriers.map((c) => (
                        <option key={c.carrier} value={c.carrier}>
                          {c.carrier} ({c.count})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className={`${btnMain} mt-3`}
                    disabled={printing}
                    onClick={() => onPrint(d.id)}
                  >
                    {printing ? 'Preparing…' : 'Print invoices'}
                  </button>
                </div>
              )}
              </div>
              )}

              {/*
                NO LINK TO THE ENGINEERING DETAIL PAGE.

                It said "Open full batch detail →" and led to a screen headed
                "PARTIAL · Took 123s · 2 of 3 documents emitted · not yet uploaded", with
                Void batch and Mark uploaded beside it. Every one of those is OUR
                bookkeeping — a run status, a duration, a count of emitted rows, and a
                human ticking "I imported this into Business Central". None of it is part
                of batching invoices, and legacy has no equivalent for any of it.

                That page still exists and is reachable from history, where someone
                investigating a run is already in the right frame of mind. It should not be
                one click off the screen where the job is simply: confirm, export, download.
              */}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

/** Header row: title on the left, actions on the right. */
function cnHead(): string {
  return `${head} flex items-start justify-between gap-3`;
}
