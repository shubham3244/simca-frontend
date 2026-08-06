import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { Modal } from '../../../components/ui/Modal';
import { cn } from '../../../utils/cn';
import type { ApiErrorResponse } from '../../../types/api.types';
import { batchPostingApi } from '../api/batchPosting.api';
import { BatchDetail } from '../components/BatchDetail';
import {
  bpBtnGhost,
  bpBtnPrimary,
  bpHint,
  bpInput,
  bpLabel,
  bpLabelReq,
  IcWarn,
} from '../components/BatchPostingShared';
import { plural } from '../format';
import { bpErrorText, bpLoadingText, useBatchData } from '../useBatchData';

/**
 * One batch, opened up — live.
 *
 * NAMED BatchPostingDetailPage, not BatchDetailPage: this repo already has a
 * `features/call-center/pages/BatchDetailPage.tsx` for INVOICE batching
 * (`/batched-invoices/:batchNo`). Two different domains share the word "batch" and the
 * collision is worth avoiding in the filename, not just in the route.
 */

const REASON_MIN = 10;

export function BatchPostingDetailPage() {
  const { batchId = '' } = useParams<{ batchId: string }>();
  const navigate = useNavigate();

  const detail = useBatchData(() => batchPostingApi.detail(batchId), [batchId]);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason]   = useState('');

  const doVoid = useCallback(async () => {
    try {
      const { released } = await batchPostingApi.void(batchId, reason.trim());
      toast.success(`Voided — ${plural(released, 'document', 'documents')} returned to the pending pool.`);
      setVoiding(false);
      setReason('');
      detail.reload();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The batch could not be voided.');
    }
  }, [batchId, reason, detail]);

  if (detail.loading && !detail.data) {
    return <div className={bpLoadingText}>Loading this batch…</div>;
  }
  if (detail.error && !detail.data) {
    return <div className={bpErrorText}>{detail.error}</div>;
  }
  if (!detail.data) return null;

  const batch = detail.data;

  return (
    <>
      <BatchDetail
        batch={batch}
        onDownload={async (file) => {
          try {
            // The filename comes from the API, so what saves to disk is the same string the
            // mark-uploaded dialog told the operator to import.
            await batchPostingApi.downloadFile(batch.id, file.fileType, file.name);
          } catch (err) {
            // Surfaced verbatim: the server refuses a voided, failed or running batch with a
            // reason, and each implies a different next step (wait / start a new run / send
            // it to engineering). "Download failed" would send them looking in the wrong
            // place — and downloading a stale file would post the same money twice.
            toast.error(err instanceof Error ? err.message : 'The file could not be downloaded.');
          }
        }}
        onVoid={() => setVoiding(true)}
        onMarkUploaded={async () => {
          try {
            await batchPostingApi.markUploaded(batch.id);
            // Name what changed, including what is now impossible.
            toast.success('Marked uploaded. This batch can no longer be voided.');
            detail.reload();
          } catch (err) {
            toast.error((err as ApiErrorResponse | undefined)?.message ?? 'Could not record the upload.');
          }
        }}
        onRelease={async () => {
          // No release endpoint exists — releasing is a void with a reason supplied on the
          // operator's behalf, since they did not choose this outcome.
          try {
            await batchPostingApi.void(batch.id, 'released after a failed run — documents returned to the pool');
            toast.success('Documents released to the pending pool.');
            detail.reload();
          } catch (err) {
            toast.error((err as ApiErrorResponse | undefined)?.message ?? 'Could not release the documents.');
          }
        }}
        onCopyDetails={(b) => {
          void navigator.clipboard?.writeText(JSON.stringify({
            batchId: b.id, startedAt: b.startedAt, status: b.status,
            voidOrigin: b.voidOrigin, systemAborted: b.systemAborted, failure: b.notes,
          }, null, 2));
          toast.success('Details copied — paste them to engineering.');
        }}
        onBack={() => navigate('/call-center/batch-posting')}
        onOpenHistory={() => navigate('/call-center/batch-posting/history')}
      />

      {/*
        The same void confirmation the run screen uses, kept here rather than shared as a
        component only because its figures come from a different shape. The rules are
        identical: the reason is required with a real minLength, and the consequence is
        stated before it happens.
      */}
      {voiding && (
        <Modal isOpen onClose={() => setVoiding(false)} maxWidth="md" ariaLabel="Void this batch?" contentClassName="p-0">
          <div className="flex items-start gap-[13px] px-[22px] pt-5 pb-[14px]">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-bp-warn-soft text-bp-warn">
              <IcWarn s={15} />
            </div>
            <div>
              <h3 className="m-0 text-[16px] font-bold text-bp-navy">Void this batch?</h3>
              <p className="m-0 mt-1 text-[12.5px] leading-[1.55] text-bp-muted">
                All <b>{plural(batch.itemCount, 'document', 'documents')}</b> go back to the pending
                pool and are re-exported by the next run: voiding{' '}
                <b>does not count against them</b>, so their held count does not go up. The{' '}
                {plural(batch.files?.length ?? 0, 'file', 'files')} are nullified. The batch stays
                in history marked VOIDED with your reason recorded.
              </p>
            </div>
          </div>
          <div className="px-[22px] pb-[18px]">
            <label className={bpLabel} htmlFor="detail-void-reason">
              Reason <span className={bpLabelReq}>*</span>
            </label>
            <input
              id="detail-void-reason"
              type="text"
              required
              aria-required="true"
              minLength={REASON_MIN}
              aria-describedby="detail-void-hint"
              placeholder="Why is this batch being voided?"
              className={bpInput}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className={bpHint} id="detail-void-hint">
              Recorded on the batch and shown in history — write what someone reading this in six
              months would need.
            </div>
          </div>
          <div className="flex justify-end gap-2.5 border-t border-bp-line-2 bg-[#FAFBFC] px-[22px] py-[14px]">
            <button type="button" className={bpBtnGhost} onClick={() => setVoiding(false)}>Cancel</button>
            <button
              type="button"
              className={cn(
                bpBtnPrimary,
                'bg-bp-danger hover:bg-[#A82820] disabled:bg-[#E3E7EE] disabled:hover:bg-[#E3E7EE]',
              )}
              disabled={reason.trim().length < REASON_MIN}
              aria-describedby="detail-void-hint"
              onClick={doVoid}
            >
              Void batch
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
