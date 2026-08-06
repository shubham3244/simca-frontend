import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import type { ApiErrorResponse } from '../../../types/api.types';
import { batchPostingApi } from '../api/batchPosting.api';
import { BatchDetail } from '../components/BatchDetail';
import { VoidBatchDialog } from '../components/VoidBatchDialog';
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

export function BatchPostingDetailPage() {
  const { batchId = '' } = useParams<{ batchId: string }>();
  const navigate = useNavigate();

  const detail = useBatchData(() => batchPostingApi.detail(batchId), [batchId]);
  const [voiding, setVoiding] = useState(false);

  const doVoid = useCallback(async (reason: string) => {
    try {
      const { released } = await batchPostingApi.void(batchId, reason);
      toast.success(`Voided — ${plural(released, 'document', 'documents')} returned to the pending pool.`);
      setVoiding(false);
      detail.reload();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The batch could not be voided.');
    }
  }, [batchId, detail]);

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

      {voiding && (
        <VoidBatchDialog
          emitted={batch.itemCount}
          fileCount={batch.files?.length ?? 0}
          onConfirm={(reason) => doVoid(reason)}
          onCancel={() => setVoiding(false)}
        />
      )}
    </>
  );
}
