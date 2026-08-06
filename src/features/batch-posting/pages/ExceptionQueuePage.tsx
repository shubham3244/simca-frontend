import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { batchPostingApi } from '../api/batchPosting.api';
import { ExceptionQueue, type ExceptionCause } from '../components/ExceptionQueue';
import { UNREACHABLE_FINDING_CODES } from '../findingCopy';
import type { DigestGroup } from '../types';
import { bpErrorText, bpLoadingText, useBatchData } from '../useBatchData';

/**
 * Exception queue — live.
 *
 * A view over `preview()`, not over `exceptions()`. Following one warned document explains
 * why: it EXPORTED, so its posting entry is POSTED, so a query over held entries can never
 * return it and the WARN band would be silently empty forever. The preview digest is the
 * only source that carries both severities.
 */

/**
 * Unreachable causes are dropped before they can render.
 *
 * MISSING_SHOP_ACCOUNT, ALREADY_POSTED and heldOnDeletedShop cannot occur — each was
 * checked against the code rather than assumed — so a row for one would send an operator
 * hunting for a record that is not broken.
 */
function visibleCauses(digest: DigestGroup[]): ExceptionCause[] {
  return digest.filter((g) => !UNREACHABLE_FINDING_CODES.has(g.code));
}

export function ExceptionQueuePage() {
  const navigate = useNavigate();
  const preview = useBatchData(() => batchPostingApi.preview(), []);

  if (preview.loading && !preview.data) {
    return <div className={bpLoadingText}>Loading held documents…</div>;
  }
  if (preview.error && !preview.data) {
    return <div className={bpErrorText}>{preview.error}</div>;
  }

  const s = preview.data;

  return (
    <ExceptionQueue
      causes={s ? visibleCauses(s.digest) : []}
      willExport={s?.included ?? 0}
      // The run's OWN count, not a sum over the bands: a document failing two checks appears
      // under both causes, so summing over-counts in exactly the direction that makes the
      // queue look worse than it is.
      heldDocumentCount={s?.excluded ?? 0}
      onRefresh={() => preview.reload()}
      onPreview={() => navigate('/call-center/batch-posting')}
      onBack={() => navigate('/call-center/batch-posting')}
      onFix={(cause, target) =>
        navigate(target === 'insurers'
          ? '/call-center/batch-posting/insurers'
          : target === 'shops'
            ? '/call-center/batch-posting/shops'
            // 'claim' routes to the one document behind the cause. Only offered when there
            // IS exactly one — the component gates on that before calling.
            : `/call-center/claims/${cause.documents?.[0]?.controlNo ?? ''}`)
      }
      onCopy={(payload) => {
        void navigator.clipboard?.writeText(payload);
        toast.success('Details copied — paste them to engineering.');
      }}
    />
  );
}
