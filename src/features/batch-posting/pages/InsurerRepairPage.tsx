import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { apiClient } from '../../../api/apiClient';
import type { ApiErrorResponse } from '../../../types/api.types';
import { batchPostingApi } from '../api/batchPosting.api';
import { InsurerEditor, InsurerWorklist } from '../components/RepairPaths';
import { plural } from '../format';
import type { InsurerRepairRow } from '../types';
import { bpErrorText, bpLoadingText, useBatchData } from '../useBatchData';

/**
 * Insurers whose missing BC365 customer number is holding claims back — live.
 *
 * Worklist and editor are one page rather than two routes: the editor is only ever reached
 * from a row here, and keeping them together means saving can refresh the queue in place so
 * the operator watches it shrink.
 */

interface Envelope<T> { data: T; meta: { traceId: string; timestamp: string } }

export function InsurerRepairPage() {
  const navigate = useNavigate();
  const list = useBatchData(() => batchPostingApi.insurersMissingAccounts(), []);

  const [editing, setEditing] = useState<InsurerRepairRow | null>(null);
  const [saved, setSaved]     = useState(false);

  async function save(patch: {
    financeCustomerNumber: string;
    financeCustomerNumberUs: string | null;
    salesTaxExempt: boolean;
  }) {
    if (!editing) return;
    try {
      await apiClient.patch<Envelope<unknown>>(`/insurers/${encodeURIComponent(editing.insurerId)}`, {
        // Trimmed but NOT normalised: leading zeros are part of the number and stripping or
        // padding either field would re-point which BC365 customer gets billed.
        financeCustomerNumber:   patch.financeCustomerNumber.trim(),
        financeCustomerNumberUs: patch.financeCustomerNumberUs?.trim() || null,
        salesTaxExempt:          patch.salesTaxExempt,
      });
      setSaved(true);
      // Name the consequence, never a generic "Saved" — and say WHEN, because release is
      // not immediate.
      toast.success(
        `Saved — ${plural(editing.claimsHeld, 'claim', 'claims')} released into the next batch run.`,
      );
      list.reload();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The insurer could not be saved.');
    }
  }

  if (list.loading && !list.data) {
    return <div className={bpLoadingText}>Loading insurers that are holding claims…</div>;
  }
  if (list.error && !list.data) {
    return <div className={bpErrorText}>{list.error}</div>;
  }

  if (editing) {
    return (
      <InsurerEditor
        insurer={editing}
        saved={saved}
        onSave={save}
        onCancel={() => { setEditing(null); setSaved(false); }}
        onBack={() => { setEditing(null); setSaved(false); }}
        onPreview={() => navigate('/call-center/batch-posting')}
      />
    );
  }

  return (
    <InsurerWorklist
      insurers={list.data?.insurers ?? []}
      // Only surfaced when there are any: a "0 not linked" row is noise on a screen whose
      // job is to show what needs doing.
      unlinked={list.data?.heldWithoutInsurer ? { count: list.data.heldWithoutInsurer } : null}
      totalHeld={list.data?.claimsHeldTotal ?? 0}
      onFix={(insurer) => { setEditing(insurer); setSaved(false); }}
      onShowAll={() => navigate('/call-center/admin/insurers')}
      // These claims cannot be repaired from here — the claim itself has no carrier — so the
      // row routes to the claims list filtered to them rather than dead-ending.
      onOpenUnlinked={() => navigate('/call-center/claims')}
      onPreview={() => navigate('/call-center/batch-posting')}
    />
  );
}
