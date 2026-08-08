import { apiClient } from '../../../api/apiClient';
import { env } from '../../../config/env';
import type {
  BatchDetail,
  BatchHistoryPage,
  BatchHistoryQuery,
  InsurerRepairList,
  PendingPool,
  PostingFileType,
  RunSummary,
  ShopRepairList,
} from '../types';

/**
 * Batch posting API — the BC365 AP/AR journal export.
 *
 * Two things about paths, both easy to get wrong:
 *
 * 1. Endpoints are passed as `/batch-posting/...` and NOT `/api/v1/batch-posting/...`.
 *    `VITE_API_BASE_URL` is already `/api/v1` and apiClient prepends it. simca-core's
 *    Swagger and any curl example show the full path, so copying one in produces
 *    `/api/v1/api/v1/...` — which in dev hits the Vite SPA fallback and returns a
 *    cheerful 200 of index.html instead of failing.
 *
 * 2. Every JSON response is wrapped `{ data, meta }` by the platform's
 *    ResponseInterceptor. The design handoff's JSDoc contracts describe the UNWRAPPED
 *    shape, so each call unwraps here and components never see the envelope.
 *
 * The one exception is the file download: that route uses `@Res()` + `res.send(csv)`, so
 * it returns raw CSV with no envelope and must bypass apiClient entirely.
 *
 * apiClient rejects with the parsed `ApiErrorResponse` OBJECT, not an Error — call sites
 * catch as `(err: ApiErrorResponse | undefined) => err?.message ?? '…'`, the same as
 * every other feature here.
 */

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

const BASE = '/batch-posting';

function query(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s === '' ? '' : `?${s}`;
}


/**
 * Fetch a PDF and open it in a TAB — the shared half of both print actions.
 *
 * A TAB, not a download: printing happens in the browser's own viewer, and legacy's buttons
 * print rather than save a file.
 *
 * THE TAB IS CLAIMED BEFORE THE AWAIT, and that ordering is the whole trick. `window.open`
 * after `await fetch(...)` is blocked by the pop-up blocker — the browser ties window.open to
 * a live user activation and awaiting a round trip spends it. Written the obvious way round,
 * every print silently fell back to downloading a file, which looks like it works and quietly
 * is not printing.
 *
 * Bypasses apiClient because the route replies with raw PDF; apiClient would parse it as JSON.
 */
async function openPdf(path: string, fallbackName: string, emptyMessage: string): Promise<void> {
  const w = window.open('', '_blank');

  const res = await fetch(`${env.API_BASE_URL}${path}`, {
    credentials: 'include',
    headers:     { 'ngrok-skip-browser-warning': 'true' },
  });
  if (!res.ok) {
    w?.close();   // never leave a blank tab behind on a failure
    let message = `Could not print: ${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) message = body.message;
    } catch { /* not JSON — keep the status line */ }
    throw new Error(message);
  }

  // Nothing to print is a legitimate answer, and a 0-page PDF opening silently is worse than
  // being told. The server counts what it actually emitted.
  if (res.headers.get('x-document-count') === '0') {
    w?.close();
    throw new Error(emptyMessage);
  }

  const disposition = res.headers.get('content-disposition') ?? '';
  const served = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  if (w) {
    w.location.href = objectUrl;
  } else {
    // Pop-ups blocked outright — save it, so the click is never a no-op.
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = served ? decodeURIComponent(served) : fallbackName;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }
  // Revoked late: revoking immediately can race the new tab's load.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export const batchPostingApi = {
  // ── Read ──────────────────────────────────────────────────────────────────

  /**
   * Run history, newest first. VOIDED and FAILED runs are included deliberately — a
   * failure is more interesting than a success when reconciling a given day.
   *
   * `uploaded` and `sinceDays` are SERVER-side filters on purpose. Filtering in the
   * browser silently stops working: the export runs twice weekly, so within a year the
   * un-uploaded batch is past the 100-row page and the warning that exists to catch it
   * disappears exactly when it starts to matter.
   */
  async history(q: BatchHistoryQuery = {}): Promise<BatchHistoryPage> {
    const env_ = await apiClient.get<Envelope<BatchHistoryPage>>(
      `${BASE}${query({
        status: q.status, q: q.q, uploaded: q.uploaded,
        sinceDays: q.sinceDays, take: q.take, skip: q.skip,
      })}`,
    );
    return env_.data;
  },

  /** One run opened up: its files and every document it emitted or held back. */
  async detail(batchId: string): Promise<BatchDetail> {
    const env_ = await apiClient.get<Envelope<BatchDetail>>(
      `${BASE}/${encodeURIComponent(batchId)}`,
    );
    return env_.data;
  },

  /**
   * What the next run WOULD do. No side effects — nothing is written until `run()`.
   *
   * Also the source for the exception queue, which is a view over this and not over
   * `exceptions()`: a warned document EXPORTED (it is POSTED), so it can never come back
   * from a query over held entries.
   */
  async preview(): Promise<RunSummary> {
    const env_ = await apiClient.get<Envelope<RunSummary>>(`${BASE}/preview`);
    return env_.data;
  },

  /** Audited claims waiting for the next run, oldest first. */
  async pending(): Promise<PendingPool> {
    const env_ = await apiClient.get<Envelope<PendingPool>>(`${BASE}/pending`);
    return env_.data;
  },

  /** Insurers whose missing BC365 customer number is holding claims back. */
  async insurersMissingAccounts(): Promise<InsurerRepairList> {
    const env_ = await apiClient.get<Envelope<InsurerRepairList>>(
      `${BASE}/insurers-missing-accounts`,
    );
    return env_.data;
  },

  /** Shops whose data is holding claims back, grouped by cause. */
  async shopsBlockingExport(): Promise<ShopRepairList> {
    const env_ = await apiClient.get<Envelope<ShopRepairList>>(`${BASE}/shops-blocking-export`);
    return env_.data;
  },

  // ── Mutations ─────────────────────────────────────────────────────────────

  /**
   * Commit a run. Takes a few seconds and cannot be interrupted — there is no cancel,
   * because cancelling would imply a rollback that does not exist.
   *
   * `idempotencyKey` is required and single-use: a second run while one is in progress is
   * REFUSED with 409 (`RunInProgress`), not queued, and nothing is recorded.
   */
  async run(idempotencyKey: string): Promise<RunSummary> {
    const env_ = await apiClient.post<Envelope<RunSummary>>(`${BASE}/run`, { idempotencyKey });
    return env_.data;
  },

  /**
   * CONFIRM a batch and stop: claim the documents, validate every pair, write the items —
   * and no files.
   *
   * The batch is left CREATED, holding its documents, until someone exports or voids it.
   * This is the step that makes "Contains N documents" answerable BEFORE anything is
   * committed; `run()` above still does both halves in one call for the unattended path.
   *
   * 409 if a batch is already confirmed and waiting — only one may wait at a time.
   */
  async confirm(idempotencyKey: string): Promise<RunSummary> {
    const env_ = await apiClient.post<Envelope<RunSummary>>(`${BASE}/confirm`, { idempotencyKey });
    return env_.data;
  },

  /**
   * EXPORT a confirmed batch: write the files, post the documents, commit.
   *
   * NOT a re-run. The files are rebuilt from the rows CONFIRM stored, so a price rule or GL
   * mapping edited in between cannot change what was approved, and a document held back at
   * confirm stays held back. 409 if the batch is not CREATED — including a second click,
   * which finds it already RUNNING.
   */
  async exportBatch(batchId: string): Promise<RunSummary> {
    const env_ = await apiClient.post<Envelope<RunSummary>>(`${BASE}/${batchId}/export`, {});
    return env_.data;
  },

  /**
   * Void a batch: every document returns to the pending pool and the next run exports
   * them. The batch stays in history marked VOIDED with the reason recorded — nothing is
   * deleted.
   *
   * Refused with 409 once the batch is marked uploaded. Also the endpoint behind
   * "Release documents now" on a FAILED run — there is no separate release route.
   */
  async void(batchId: string, reason: string): Promise<{ released: number }> {
    const env_ = await apiClient.post<Envelope<{ released: number }>>(
      `${BASE}/${encodeURIComponent(batchId)}/void`, { reason },
    );
    return env_.data;
  },

  /**
   * Record that the two files reached BC365.
   *
   * THE ONLY IRREVERSIBLE ACTION IN THE PRODUCT. After it, void is gone and the
   * documents can never be re-exported; the only correction is a credit memo in BC365.
   * The server stamps `uploadedAt` once and a second call cannot move it.
   */
  async markUploaded(batchId: string): Promise<void> {
    await apiClient.post<Envelope<unknown>>(`${BASE}/${encodeURIComponent(batchId)}/uploaded`);
  },


  /**
   * The carriers a batch actually contains, for the One Carrier choice.
   *
   * From the BATCH, not the Insurer table: offering every insurer lets someone pick one
   * this batch has nothing for and get an empty PDF with no explanation.
   */
  async carriersInBatch(batchId: string): Promise<Array<{ carrier: string; count: number }>> {
    const env_ = await apiClient.get<Envelope<Array<{ carrier: string; count: number }>>>(
      `${BASE}/${encodeURIComponent(batchId)}/carriers`,
    );
    return env_.data;
  },

  /**
   * Legacy's Print Carrier Invoices: the batch's carrier invoices as ONE PDF.
   *
   * `carrier` null prints every carrier in the batch. Bypasses apiClient for the same
   * reason downloadFile does — the route replies with raw PDF, and apiClient would try to
   * parse it as JSON.
   */
  async printCarrierInvoices(batchId: string, carrier: string | null): Promise<void> {
    const qs = carrier ? `?carrier=${encodeURIComponent(carrier)}` : '';
    return openPdf(`${BASE}/${encodeURIComponent(batchId)}/print/carrier-invoices${qs}`,
                   'carrier-invoices.pdf', 'This batch has no invoices to print for that carrier.');
  },


  /** The shops a batch contains, for Print Work Orders' One Shop choice. */
  async shopsInBatch(batchId: string): Promise<Array<{ code: string; name: string; count: number }>> {
    const env_ = await apiClient.get<Envelope<Array<{ code: string; name: string; count: number }>>>(
      `${BASE}/${encodeURIComponent(batchId)}/shops`,
    );
    return env_.data;
  },

  /**
   * Legacy's Print Work Orders: the batch's work orders as ONE PDF, grouped by shop.
   *
   * `shopCode` null prints every shop. Legacy has no per-shop option and orders by control
   * number, so a shop's work orders scatter — ours groups them and can print one packet.
   */
  async printWorkOrders(batchId: string, shopCode: string | null): Promise<void> {
    const qs = shopCode ? `?shop=${encodeURIComponent(shopCode)}` : '';
    return openPdf(`${BASE}/${encodeURIComponent(batchId)}/print/work-orders${qs}`,
                   'work-orders.pdf', 'This batch has no work orders to print for that shop.');
  },

  // ── File download ─────────────────────────────────────────────────────────

  /**
   * Download one journal file.
   *
   * Bypasses apiClient because the route replies with raw CSV via `@Res()` — there is no
   * `{ data, meta }` envelope to unwrap and apiClient would try to parse it as JSON.
   * Same shape as `claims.api.ts`'s `downloadWorkOrderPdf`.
   *
   * The server REFUSES anything that is not a valid deliverable — a voided, failed or
   * still-running batch answers 409, because voiding returns every document to the pool
   * and the next run exports them, so importing a stale file would post the same money
   * to BC365 twice. The refusal body carries a reason worth surfacing verbatim rather
   * than replacing with "download failed".
   *
   * `filename` comes from `BatchFileSummary.name` — the server's own name for the file,
   * so what saves to disk matches what the mark-uploaded dialog told the operator to
   * import.
   */
  async downloadFile(batchId: string, fileType: PostingFileType, filename: string): Promise<void> {
    const url = `${env.API_BASE_URL}${BASE}/${encodeURIComponent(batchId)}/files/${encodeURIComponent(fileType)}`;
    const res = await fetch(url, {
      credentials: 'include',
      headers:     { 'ngrok-skip-browser-warning': 'true' },
    });

    if (!res.ok) {
      // The server explains WHY per status, and each one implies a different next step
      // (wait / start a new run / send it to engineering). Losing that text would send
      // an operator looking in the wrong place.
      let message = `Failed to download ${fileType}: ${res.status} ${res.statusText}`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) message = body.message;
      } catch {
        /* not JSON — keep the status line */
      }
      throw new Error(message);
    }

    /*
     * PREFER THE SERVER'S OWN FILENAME.
     *
     * This route defaults to xlsx — legacy's files are .xlsx, one AP and one AR per
     * country — but `filename` here comes from BatchFileSummary.name, which is the CSV
     * name (`CA_AP_20260808_0644.csv`). So every download saved genuine xlsx bytes under
     * a .csv extension: Excel opens it after a warning, and anyone who trusts the
     * extension enough to feed it to a CSV importer gets zip binary.
     *
     * Content-Disposition carries the real one (`APDetailFile_1006_2026-08-08_CAN.xlsx`),
     * which is also the name finance recognises from legacy. The passed `filename`
     * remains the fallback, so a response without the header still saves something.
     */
    const disposition = res.headers.get('content-disposition') ?? '';
    const served = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href     = objectUrl;
    a.download = served ? decodeURIComponent(served) : filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  },
};
