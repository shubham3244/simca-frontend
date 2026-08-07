import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type { ApiErrorResponse } from '../../../types/api.types';
import { batchPostingApi } from '../api/batchPosting.api';
import {
  RunBatch,
  type PendingPoolView,
  type RunPreview,
  type RunResult,
} from '../components/RunBatch';
import { findingCopy, UNREACHABLE_FINDING_CODES } from '../findingCopy';
import type { DigestGroup, RunSummary } from '../types';
import { bpErrorText, bpLoadingText, useBatchData } from '../useBatchData';

/**
 * Run a batch — the live screen.
 *
 * Owns everything the component deliberately does not: fetching, the poll, the mutations
 * and the routing. The component renders from props so that all twelve of its states stay
 * reachable in the dev gallery without an API.
 */

/** How often to re-read while waiting on something the server will finish on its own. */
const POLL_MS = 4000;

/**
 * Held/warned causes for the preview list.
 *
 * The digest carries the machine code; the human sentence is the FRONTEND's, from
 * FINDING_COPY. Unreachable codes are dropped rather than rendered: MISSING_SHOP_ACCOUNT,
 * ALREADY_POSTED and heldOnDeletedShop cannot occur, so a row for one would send an
 * operator hunting for a record that is not broken.
 */
function toCauses(digest: DigestGroup[]) {
  return digest
    .filter((g) => g.severity === 'EXCLUDE' && !UNREACHABLE_FINDING_CODES.has(g.code))
    .map((g) => ({
      code:        g.code,
      message:     findingCopy(g.code).title,
      count:       g.count,
      maxRunCount: g.maxRunCount,
    }))
    // Aging first, then volume: three documents stuck four runs outrank sixty held once.
    .sort((a, b) => b.maxRunCount - a.maxRunCount || b.count - a.count);
}

export function warnCountOf(digest: DigestGroup[]): number {
  /*
   * Documents that EXPORTED carrying a warning.
   *
   * Three qualifications, each of which was wrong in a visible way:
   *
   * 1. Documents, not causes — one document can carry two warnings and would
   *    otherwise be counted twice in a figure the operator reads as "how many
   *    documents".
   * 2. Not the held-back ones. A document can be EXCLUDED by one finding and
   *    WARNed by another — PLACEHOLDER_ACCOUNT warns on almost everything at the
   *    moment — so counting every WARN document produced "3 of the 1 exported
   *    documents carry a warning", and on the current pool would claim two
   *    documents "export anyway" out of a run that exports nothing. The sentence
   *    this feeds promises no action is needed, which is true only of a document
   *    that actually went out; a held one needs the exact opposite.
   * 3. Derived from the digest alone, with no new field from the server: severity
   *    is 'EXCLUDE' | 'WARN', so the held set is exactly the union of the EXCLUDE
   *    groups' documentNos.
   */
  const held = new Set<string>();
  for (const g of digest) {
    if (g.severity !== 'EXCLUDE') continue;
    for (const no of g.documentNos) held.add(no);
  }
  const warned = new Set<string>();
  for (const g of digest) {
    if (g.severity !== 'WARN') continue;
    for (const no of g.documentNos) if (!held.has(no)) warned.add(no);
  }
  return warned.size;
}

function toPreview(s: RunSummary, previewedAt: string, lastRunAt: string | null): RunPreview {
  return {
    readyCount:  s.considered,
    // Only when the server says it could not see the whole pool — undefined keeps the note off.
    previewedOf: s.truncated ? s.pendingTotal : undefined,
    willExport:  s.included,
    heldCount:   s.excluded,
    warnCount:   warnCountOf(s.digest),
    previewedAt,
    lastRunAt,
    // Only worth saying when it is a real restriction. "Canada only" tells the operator
    // why there are two files rather than four.
    fileScope: s.files.length > 0
      ? `${[...new Set(s.files.map((f) => f.fileType.slice(0, 2)))].join(' + ')} only — ${s.files.length === 1 ? '1 file' : `${s.files.length} files`}`
      : undefined,
    causes: toCauses(s.digest),
  };
}

function toResult(s: RunSummary, startedAt: string): RunResult {
  const aborted = Boolean(s.aborted);
  return {
    id:            s.batchId ?? '',
    // A run that aborted is VOIDED in the data; the component derives the ABORTED label
    // from voidOrigin, so it has to be told which of the three happened.
    status:        aborted ? 'VOIDED' : s.excluded > 0 ? 'PARTIAL' : 'COMPLETED',
    startedAt,
    durationLabel: aborted ? 'Stopped' : 'Took a few seconds',
    trigger:       s.trigger,
    emitted:       s.included,
    considered:    s.considered,
    heldCount:     s.excluded,
    warnCount:     warnCountOf(s.digest),
    uploaded:      false,
    voidOrigin:    aborted ? 'SYSTEM_ABORT' : null,
    systemAborted: aborted,
    failureReason: s.aborted ?? null,
    voidReason:    null,
    voidedAt:      null,
    files: s.files.map((f) => ({
      // A preview/run summary carries no filename — only history and detail do — so the
      // file type stands in until the operator opens the batch.
      name:         f.fileType,
      rows:         f.rowCount,
      controlTotal: f.controlTotal,
      checksum:     f.checksum,
    })),
    fileCount: s.files.length,
  };
}

/** Whole days between two ISO instants. Pure — the baseline is passed in, never read. */
function daysBetween(from: string, to: string): number {
  const ms = new Date(to).getTime() - new Date(from).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : 0;
}

export function RunBatchPage() {
  const navigate = useNavigate();

  const [result, setResult]   = useState<RunSummary | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [running, setRunning] = useState<{ startedAt: string } | null>(null);
  const [refusal, setRefusal] = useState<{ runningStartedAt: string; staleAfterMinutes: number } | null>(null);
  const [voidTarget, setVoidTarget] = useState<{ id: string; emitted: number; fileCount: number } | null>(null);

  // Poll only while WAITING on the server: a run in flight, or a refusal that clears when
  // the other run finishes. A terminal card has nothing to wait for, so polling it would
  // burn requests and imply the screen might change on its own.
  const pollMs = running || refusal ? POLL_MS : 0;

  const preview = useBatchData(() => batchPostingApi.preview(), [], { pollMs });
  const pool    = useBatchData(() => batchPostingApi.pending(), []);

  // The moment the data arrived, not the moment React re-rendered.
  const previewedAt = preview.fetchedAt ?? preview.data?.cutoffAt ?? '';

  // Straight from the server. The one number on this screen that must never be a literal:
  // it is quoted back to the operator as a promise about what happens to their documents.
  const staleMinutes = preview.data?.staleAfterMinutes ?? 30;
  const blocking = preview.data?.runningBatch ?? null;

  // Captured before the ternary: narrowing a field of an object does not survive into the
  // map callback below, and the aging baseline must be a definite instant.
  const poolAt = pool.fetchedAt;
  const poolView: PendingPoolView | null = pool.data && poolAt
    ? {
        total:      pool.data.total,
        willExport: preview.data?.included ?? 0,
        heldCount:  preview.data?.excluded ?? 0,
        entries: pool.data.items.slice(0, 50).map((e) => ({
          controlNo: e.controlNo ?? '—',
          shopName:  [e.shopName, e.shopProvince].filter(Boolean).join(' — ') || null,
          agedDays:  daysBetween(e.createdAt, poolAt),
          runCount:  e.excludedRunCount,
        })),
      }
    : null;

  const onRun = useCallback(async () => {
    // Single-use, and generated here so a double-click cannot submit two runs under one
    // key and have the second silently replay the first.
    const key = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const at = new Date().toISOString();
    setRunning({ startedAt: at });
    setRefusal(null);
    try {
      const summary = await batchPostingApi.run(key);
      setStartedAt(at);
      setResult(summary);
      setRunning(null);
      preview.reload();
      pool.reload();
    } catch (err) {
      setRunning(null);
      const e = err as ApiErrorResponse | undefined;
      // 409 is a REFUSAL, not an error — the concurrency guard working. It gets its own
      // state rather than a toast, because the screen has something specific to say.
      //
      // The details do NOT come from the error: the server sets runningBatchId and
      // staleAfterMinutes on the ConflictException, but the platform filter keeps only
      // `message` and rebuilds the envelope, so they never arrive. Re-reading the preview
      // is what learns which run is blocking and what the real timeout is.
      if (e?.statusCode === 409) {
        setRefusal({ runningStartedAt: at, staleAfterMinutes: staleMinutes });
        preview.reload();
        return;
      }
      toast.error(e?.message ?? 'The run could not be started.');
    }
  }, [preview, pool, staleMinutes]);

  const doVoid = useCallback(async (batchId: string, reason: string) => {
    try {
      const { released } = await batchPostingApi.void(batchId, reason);
      // Name the consequence. "Voided" alone leaves the operator wondering what happened
      // to the documents.
      toast.success(`Voided — ${released} document${released === 1 ? '' : 's'} returned to the pending pool.`);
      setVoidTarget(null);
      setResult(null);
      preview.reload();
      pool.reload();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The batch could not be voided.');
    }
  }, [preview, pool]);

  if (preview.loading && !preview.data) {
    return <div className={bpLoadingText}>Loading the next batch…</div>;
  }
  if (preview.error && !preview.data) {
    return <div className={bpErrorText}>{preview.error}</div>;
  }

  return (
    <RunBatch
      preview={preview.data ? toPreview(preview.data, previewedAt, null) : null}
      pool={poolView}
      running={running}
      refusal={
        refusal
          ? {
              // Prefer the server's own start time for the blocking run over the moment
              // this browser was refused — they differ, and the operator is being told
              // when the OTHER run began.
              runningStartedAt:  blocking?.startedAt ?? refusal.runningStartedAt,
              staleAfterMinutes: staleMinutes,
            }
          : null
      }
      result={result && startedAt ? toResult(result, startedAt) : null}
      voidTarget={voidTarget}
      // Read from the server, never hardcoded — the copy quotes it as a promise.
      staleAfterMinutes={staleMinutes}
      onRun={onRun}
      onRefresh={() => { preview.reload(); pool.reload(); }}
      onCheckNow={() => { preview.reload(); setRefusal(null); }}
      onOpenQueue={(hash) => navigate(`/call-center/batch-posting/exceptions${hash ?? ''}`)}
      onOpenBatch={() => result?.batchId && navigate(`/call-center/batch-posting/history/${result.batchId}`)}
      onOpenHistory={() => navigate('/call-center/batch-posting/history')}
      onVoid={() => result?.batchId && setVoidTarget({
        id: result.batchId, emitted: result.included, fileCount: result.files.length,
      })}
      onConfirmVoid={(reason) => voidTarget && doVoid(voidTarget.id, reason)}
      onCancelVoid={() => setVoidTarget(null)}
      // There is no release endpoint — releasing is a void with a reason supplied for the
      // operator, since they did not choose this outcome and should not have to justify it.
      onRelease={() => result?.batchId && doVoid(result.batchId, 'released after a failed run — documents returned to the pool')}
      onBackToPreview={() => { setResult(null); setRefusal(null); preview.reload(); }}
      onCopy={(payload) => {
        void navigator.clipboard?.writeText(payload);
        toast.success('Details copied — paste them to engineering.');
      }}
    />
  );
}
