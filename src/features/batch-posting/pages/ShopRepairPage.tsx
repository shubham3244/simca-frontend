import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { apiClient } from '../../../api/apiClient';
import type { ApiErrorResponse } from '../../../types/api.types';
import { batchPostingApi } from '../api/batchPosting.api';
import { ShopEditor, ShopWorklist, type RegionOption } from '../components/RepairPaths';
import { plural } from '../format';
import { provinceName } from '../provinceNames';
import type { ShopRepairRow } from '../types';
import { bpErrorText, bpLoadingText, useBatchData } from '../useBatchData';

/**
 * Shops whose data is holding claims back — live.
 *
 * NO_REGION is the only reachable cause today, and the worklist still renders it as a GROUP
 * so a second cause can appear without undoing a special case.
 */

interface Envelope<T> { data: T; meta: { traceId: string; timestamp: string } }

/** What `GET /shops/regions` returns: pairs grouped by country, no human names. */
interface RegionsResponse {
  countries: Array<{ country: string; provinces: Array<{ provinceState: string; regionCode: string }> }>;
  total: number;
}

export function ShopRepairPage() {
  const navigate = useNavigate();

  const list    = useBatchData(() => batchPostingApi.shopsBlockingExport(), []);
  const regions = useBatchData(
    () => apiClient.get<Envelope<RegionsResponse>>('/shops/regions').then((e) => e.data),
    [],
  );

  const [editing, setEditing] = useState<ShopRepairRow | null>(null);
  const [saved, setSaved]     = useState(false);

  /**
   * Flattened into the options the editor wants, with names supplied here.
   *
   * Offering ONLY these pairs is what makes NO_REGION unreachable from the editor — a
   * free-text province would save cleanly and then hold every document a batch later, with
   * nothing on screen connecting the two events.
   */
  const regionOptions: RegionOption[] = useMemo(
    () => (regions.data?.countries ?? []).flatMap((c) =>
      c.provinces.map((p) => ({
        country:  c.country,
        province: p.provinceState,
        code:     p.regionCode,
        label:    provinceName(c.country, p.provinceState),
      }))),
    [regions.data],
  );

  async function save(patch: {
    parentAccountNumber: string | null;
    isCorporate: boolean;
    country: string;
    province: string;
    active: boolean;
    email: string | null;
    priority: number;
  }) {
    if (!editing) return;
    try {
      await apiClient.patch<Envelope<unknown>>(`/shops/${encodeURIComponent(editing.shopId)}`, patch);
      setSaved(true);
      toast.success(
        `Saved — this shop is exportable now. ${plural(editing.claimsHeld, 'held claim', 'held claims')} join the next batch run.`,
      );
      list.reload();
    } catch (err) {
      toast.error((err as ApiErrorResponse | undefined)?.message ?? 'The shop could not be saved.');
    }
  }

  if (list.loading && !list.data) {
    return <div className={bpLoadingText}>Loading shops that are holding claims…</div>;
  }
  if (list.error && !list.data) {
    return <div className={bpErrorText}>{list.error}</div>;
  }

  if (editing) {
    return (
      <>
        {/* The editor is unusable without its options — an empty province select would look
            like a shop that cannot be fixed. Said plainly rather than rendered as a blank. */}
        {regionOptions.length === 0 && !regions.loading && (
          <div className={bpErrorText}>
            The region list could not be loaded, so country and province cannot be set yet.
            {regions.error ? ` ${regions.error}` : ''}
          </div>
        )}
        <ShopEditor
          shop={editing}
          regions={regionOptions}
          saved={saved}
          onSave={save}
          onCancel={() => { setEditing(null); setSaved(false); }}
          onBack={() => { setEditing(null); setSaved(false); }}
          onPreview={() => navigate('/call-center/batch-posting')}
        />
      </>
    );
  }

  // Flattened across causes: today only NO_REGION is reachable, so a shop appears once.
  const shops = (list.data?.groups ?? []).flatMap((g) => g.shops);

  return (
    <ShopWorklist
      shops={shops}
      totalHeld={list.data?.claimsHeldTotal ?? 0}
      onFix={(shop) => { setEditing(shop); setSaved(false); }}
      onShowAll={() => navigate('/call-center/admin/shops')}
      onPreview={() => navigate('/call-center/batch-posting')}
    />
  );
}
