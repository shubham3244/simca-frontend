import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { batchPostingApi } from '../api/batchPosting.api';
import { BatchHistory } from '../components/BatchHistory';
import type { BatchHistoryQuery } from '../types';
import { bpErrorText, bpLoadingText, useBatchData } from '../useBatchData';

/**
 * Batch history — live.
 *
 * Filtering, search and paging are SERVER-side, which is the whole reason this page exists
 * as more than a list. The export runs twice weekly, so within a year the un-uploaded batch
 * this screen exists to catch has fallen off the first page — and a browser-side filter
 * would quietly stop finding it exactly when it starts to matter.
 */

const PAGE_SIZE = 25;

export function BatchHistoryPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState<BatchHistoryQuery>({ take: PAGE_SIZE, skip: 0 });

  // Re-fetches whenever any facet of the query changes — the deps are the query's own
  // values rather than the object, which is rebuilt on every keystroke.
  const history = useBatchData(
    () => batchPostingApi.history(query),
    [query.status, query.q, query.uploaded, query.sinceDays, query.take, query.skip],
    { loadingOnReload: true },
  );

  if (history.loading && !history.data) {
    return <div className={bpLoadingText}>Loading run history…</div>;
  }
  if (history.error && !history.data) {
    return <div className={bpErrorText}>{history.error}</div>;
  }

  return (
    <BatchHistory
      items={history.data?.items ?? []}
      total={history.data?.total ?? 0}
      // Whole-table, straight from the API. Never recounted from `items`: under any filter
      // or past page 1 a recount reads as authoritative and is wrong in the direction that
      // hides the problem.
      backlog={history.data?.backlog ?? { count: 0, oldestStartedAt: null, oldestDays: 0 }}
      query={query}
      onQueryChange={setQuery}
      pageSize={PAGE_SIZE}
      onOpen={(row) => navigate(`/call-center/batch-posting/history/${row.id}`)}
      onRun={() => navigate('/call-center/batch-posting')}
      onBack={() => navigate('/call-center/batch-posting')}
    />
  );
}
