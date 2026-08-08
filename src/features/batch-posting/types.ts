/**
 * Batch posting — the BC365 AP/AR journal export.
 *
 * NOT the same feature as `features/call-center/types/batch.types.ts`, which is
 * *invoice* batching (grouping invoices for carrier billing, `GET /batches/:batchNo`).
 * Both use the word "batch" and they are different domains: this one produces the two
 * CSV journals finance imports into Business Central by hand.
 *
 * Shapes mirror simca-core's `batch-posting` slice exactly. Hand-written because this
 * repo has no codegen and no zod — the same convention as every other `*.api.ts`.
 */

// ── Run status ──────────────────────────────────────────────────────────────

/**
 * What the BACKEND stores. There is deliberately no ABORTED member: an abort is a
 * VOIDED batch with `voidOrigin === 'SYSTEM_ABORT'`, and ABORTED is a UI label derived
 * from that. Adding it here would let a screen compare against a status the API can
 * never return.
 */
/**
 * CREATED = confirmed, not yet exported.
 *
 * Legacy's "Active batch process : 726 — Contains 134 invoices", sitting between Confirm
 * and EXPORT BATCH: the documents are claimed and validated and the files do not exist
 * yet. It is the only status a person can still walk away from for free.
 */
export type BatchStatus = 'CREATED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'VOIDED';

/**
 * Why a VOIDED batch was voided. Three origins land on one status and they give
 * OPPOSITE advice, so every screen showing a voided run must branch on this and not on
 * the status:
 *
 *   OPERATOR      a human decided the export was wrong — re-running is the fix
 *   SYSTEM_ABORT  a safety check refused the run — re-running will NEVER help; a
 *                 calculation is wrong and it must go to engineering
 *   REAPER        the run stalled and the timeout released it — re-running may well
 *                 succeed; nothing is wrong with the data
 *
 * `null` on any batch that was not voided.
 */
export type VoidOrigin = 'OPERATOR' | 'SYSTEM_ABORT' | 'REAPER';

/** How the run was started. AUTO is the scheduled twice-weekly export. */
export type BatchTrigger = 'MANUAL' | 'AUTO' | 'DRY_RUN';

/** Per-document outcome. WARN still EXPORTED; only EXCLUDED was held back. */
export type BatchItemStatus = 'OK' | 'WARN' | 'EXCLUDED';

/** Which journal. AP pays the shop, AR bills the carrier. */
export type PostingFileType = 'CA_AP' | 'CA_AR' | 'US_AP' | 'US_AR';

// ── Rows inside a document ──────────────────────────────────────────────────

/**
 * One emitted journal line, exactly as it appears in the CSV — 14 all-text columns.
 *
 * EVERY value is a string on purpose and must not be parsed for display: leading zeros
 * are significant (`000394`, region `002`), dates are 6-char `MMDDYY`, and amounts come
 * from a Decimal so they arrive as text. `Math.abs(amount)` happens to coerce; SUMMING
 * a column does not — parse explicitly with `parseAmount`.
 */
export interface PostingRow {
  postingDate:        string;
  documentType:       'Invoice' | 'Credit Memo';
  documentNo:         string;
  accountType:        'Vendor' | 'Customer' | 'G/L Account';
  accountNo:          string;
  businessUnit:       string;
  /**
   * The DOCUMENT NUMBER, not a description — that is what the real BC365 files carry
   * and it must stay that way. For something a human can read, use `label`.
   */
  description:        string;
  amount:             string;
  dueDate:            string;
  documentDate:       string;
  externalDocumentNo: string;
  regionCode:         string;
  departmentCode:     string;
  profitCenterCode:   string;

  /**
   * Batch vocabulary that produced this line (`NAGS_GLASS`, `TAX`, `SHOP_ADMIN_FEE`…).
   * G/L rows only — party rows have none. Never emitted to the CSV.
   */
  partCode?: string;
  /**
   * `GST | HST | PST | RST | QST | US_TAX`. Carried separately from `partCode` because
   * EVERY sales-tax line shares the single code `TAX`, so without this a GST row and a
   * QST row are indistinguishable on screen while posting to different accounts
   * (20401 vs 20412).
   */
  taxType?: string | null;
  /**
   * What to show in the DESCRIPTION column — backend-owned, and the vocabulary grows as
   * components are seeded. RENDER THIS, never a hardcoded lookup table. `null` on party
   * rows and on batches posted before the field existed; fall back to `accountNo`
   * rather than inventing a label.
   */
  label: string | null;
}

/**
 * One finding on a document, already parsed by the API from its joined
 * `"EXCLUDE:X; WARN:Y"` message — do not re-split that string.
 *
 * Only the severity and the code come from the server. The human sentence is the
 * FRONTEND's, from the design handoff's copy table — the opposite rule to
 * `PostingRow.label`. See `FINDING_COPY`.
 */
export interface BatchFinding {
  severity: 'EXCLUDE' | 'WARN' | 'UNKNOWN';
  code:     string;
}

// ── Files ───────────────────────────────────────────────────────────────────

export interface BatchFileSummary {
  fileType:     PostingFileType;
  /** Row count as a real number — the API converts it before serialising. */
  rowCount:     number;
  /** Signed, and a STRING (Decimal). AP is negative, AR positive. */
  controlTotal: string;
  checksum:     string;
  /**
   * The filename the download will actually serve, e.g. `CA_AP_20260805_1305.csv`.
   * Served by the API rather than rebuilt here: the mark-uploaded dialog names both
   * files in full, and it is the only irreversible action in the product — a rebuilt
   * name could differ from the file that arrives.
   */
  name:         string;
  blobUri?:     string;
}

// ── History ─────────────────────────────────────────────────────────────────

export interface BatchHistoryRow {
  id:              string;
  /**
   * The number a HUMAN quotes — legacy's "No." column and "Active batch process : 726".
   * A uuid is unquotable over the phone; `id` stays for links.
   */
  batchNo:         number;
  trigger:         BatchTrigger;
  status:          BatchStatus;
  startedAt:       string;
  finishedAt:      string | null;
  cutoffAt:        string | null;
  /** Documents EMITTED. Pairs with `consideredCount` as "N of M". */
  itemCount:       number;
  /**
   * Documents the run LOOKED AT — a real column, NOT `included + excluded` from
   * `controlTotals`, which omits entries the run could not prepare at all.
   */
  consideredCount: number;
  uploadedTo365:   boolean;
  /** When a human confirmed the import. Stamped once and never moved. */
  uploadedAt:      string | null;
  notes:           string | null;
  voidOrigin:      VoidOrigin | null;
  /** Convenience for `voidOrigin === 'SYSTEM_ABORT'`; the origin is the real signal. */
  systemAborted:   boolean;
  controlTotals:   BatchControlTotals | null;
  files:           BatchFileSummary[];
}

export interface BatchControlTotals {
  files?:    Array<{ fileType: PostingFileType; rowCount: number; controlTotal: string }>;
  included?: number;
  excluded?: number;
  feeTotal?: number;
  note?:     string;
}

/**
 * Finished batches nobody marked uploaded, across the WHOLE table.
 *
 * Deliberately not derivable from the returned page. An un-uploaded finished batch
 * strands its documents — they cannot be re-exported until it is uploaded or voided —
 * and history is the only surface that notices. A count taken from the current page
 * would read as authoritative and be wrong under paging or any filter, in the direction
 * that hides the problem.
 */
export interface UploadBacklog {
  count:           number;
  oldestStartedAt: string | null;
  oldestDays:      number;
}

export interface BatchHistoryPage {
  items:   BatchHistoryRow[];
  total:   number;
  backlog: UploadBacklog;
}

export interface BatchHistoryQuery {
  status?:    BatchStatus;
  /** Matches a control number, shop invoice number or document number. */
  q?:         string;
  uploaded?:  'yes' | 'no';
  sinceDays?: number;
  take?:      number;
  skip?:      number;
}

// ── Detail ──────────────────────────────────────────────────────────────────

/**
 * One emitted document, both sides.
 *
 * `ap` and `ar` are both present on every item — the screens show one side at a time,
 * so a flat list has to be pivoted per side rather than read as-is.
 */
export interface BatchDocument {
  id:            string;
  status:        BatchItemStatus;
  /** The raw joined string. Prefer `findings`. */
  message:       string | null;
  findings:      BatchFinding[];
  workOrderUrl:  string | null;
  invoiceUrl:    string | null;
  invoiceId:     string | null;
  documentNo:    string | null;
  country:       string | null;
  controlNo:     string | null;
  /** The SHOP's invoice number — the AP file's External Document No. */
  invoiceNumber: string | null;
  shopName:      string | null;
  shopCode:      string | null;
  shopProvince:  string | null;
  /**
   * From the insurer RELATION, never the claim's free-text `carrier` — that column is
   * typed by hand and can name a record the export did not bill.
   */
  insurerName:   string | null;
  insurerCode:   string | null;
  ap:            PostingRow[];
  ar:            PostingRow[];
}

export interface BatchDetail {
  id:                string;
  /** Legacy's "Active batch process : 726". See BatchHistoryRow.batchNo. */
  batchNo:           number;
  trigger:           BatchTrigger;
  status:            BatchStatus;
  startedAt:         string;
  finishedAt:        string | null;
  cutoffAt:          string | null;
  itemCount:         number;
  consideredCount:   number;
  uploadedTo365:     boolean;
  uploadedAt:        string | null;
  notes:             string | null;
  voidOrigin:        VoidOrigin | null;
  systemAborted:     boolean;
  idempotencyKey:    string;
  controlTotals:     BatchControlTotals | null;
  /**
   * Minutes a stalled run waits before the reaper releases it. Served so the cards can
   * quote the server's real timeout — never hardcode 30.
   */
  staleAfterMinutes: number;
  /**
   * Present whenever the run reached the file-writing step. NOT reliably absent on
   * VOIDED or FAILED (nothing deletes these rows), so "Files no longer valid" must
   * branch on STATUS rather than on this being empty. Genuinely absent on an abort,
   * which voids before writing anything.
   */
  files:             BatchFileSummary[];
  items:             BatchDocument[];
  counts:            Record<string, number>;
}

// ── Preview / run ───────────────────────────────────────────────────────────

/**
 * One held-back or warned CAUSE, with the documents behind it.
 *
 * This is what both the preview screen and the exception queue render: documents are
 * grouped by cause and never listed per claim, because twelve claims failing on one
 * missing account number is ONE fix.
 */
export interface DigestGroup {
  code:        string;
  /** EXCLUDE held the document back; WARN exported anyway. Separate bands, never mixed. */
  severity:    'EXCLUDE' | 'WARN';
  /** Documents affected by this cause. */
  count:       number;
  documentNos: string[];
  /**
   * The validator's own message for the first document in the group — a raw diagnostic,
   * useful for "Copy details". Screen copy still comes from FINDING_COPY: this is one
   * document's wording, not a description of the cause, and `detail()` has no equivalent
   * (BatchItem.message stores only severity:code), so a screen keyed on `example` would
   * render differently on the two surfaces that must agree.
   */
  example:     string;
  /**
   * Worst aging in the group, NOT an average. Held documents return to the pool
   * automatically, so nothing else signals a cause has been failing every run — 1-2 is
   * routine, 3+ means nobody has noticed. Averaging would bury the stuck one.
   */
  maxRunCount: number;
  /**
   * The number of FIXES behind this cause, not the number of documents — twelve claims at
   * one carrier is one phone call. Drives "Fix 4 insurers" / "Fix 2 shops".
   */
  affectedInsurers: number;
  affectedShops:    number;
  /** Capped at 50 by the server; `count` above carries the true scale. */
  documents: Array<{
    controlNo:     string;
    insurerName:   string | null;
    shopName:      string | null;
    invoiceNumber: string | null;
    heldRunCount:  number;
  }>;
  documentsTruncated: boolean;
}

/**
 * The result of a run, or of a preview of one.
 *
 * `dryRun` distinguishes them and `batchId` is null on a preview — nothing was written,
 * so there is nothing to identify.
 */
export interface RunSummary {
  batchId:    string | null;
  trigger:    BatchTrigger;
  dryRun:     boolean;
  cutoffAt:   string;
  /** Documents the run looked at. included + excluded. */
  considered: number;
  included:   number;
  excluded:   number;
  /**
   * TAG's margin on this run — every fee and fee-tax line summed.
   *
   * Do NOT read it as AP total + AR total: those differ by exactly this amount, which is
   * the business. Shown so the confirmation step can state what a batch is worth before
   * anyone approves it.
   */
  feeTotal:   number;
  /**
   * NOTE the shape difference from BatchFileSummary: `controlTotal` here is a NUMBER (it
   * comes from the in-memory file, not from a Decimal column) and there is no `name` —
   * a preview has produced no downloadable file to name.
   */
  files: Array<{
    fileType:     PostingFileType;
    rowCount:     number;
    controlTotal: number;
    checksum:     string;
    blobUri?:     string;
  }>;
  /**
   * The reaper timeout, in minutes. Served on this 200 because the 409 that needs it
   * CANNOT deliver it: the platform's exception filter keeps only `message` and rebuilds
   * the envelope, so every extra field on a ConflictException payload is discarded. Quote
   * this, never a literal 30.
   */
  staleAfterMinutes: number;
  /**
   * The run currently in flight, or null. Same reason — a refused second run has to name
   * the run blocking it, and the 409 cannot carry that either.
   */
  runningBatch: { id: string; startedAt: string; trigger: BatchTrigger } | null;
  digest: DigestGroup[];
  /**
   * The hard cross-check: every emitted party line must sum to exactly the negated fee
   * total. When this does not hold the run ABORTS and exports nothing, because exclusions
   * are atomic — so a mismatch can only be a calculation bug, never a data problem.
   */
  invariant: { holds: boolean; partyTotal: number; expected: number };
  /** Present only when a safety check refused the run. */
  aborted?: string;
  /**
   * PREVIEW ONLY: how many entries are actually waiting, and whether the preview saw all of
   * them.
   *
   * `preview()` prepares at most 500 documents so the screen stays responsive; a real run claims
   * EVERY pending entry before its cutoff. With a larger pool the totals, the digest and the
   * button's document count all described the first 500 and the run then posted the lot — so the
   * screen has to be able to say "previewing 500 of 800" rather than imply it saw everything.
   * Optional because only preview() sends them.
   */
  pendingTotal?: number;
  truncated?: boolean;
}

/** The pending pool panel: audited claims waiting for the next run, oldest first. */
export interface PendingPool {
  items: Array<{
    postingEntryId:   string;
    controlNo:        string | null;
    carrier:          string | null;
    invoiceNumber:    string | null;
    shopName:         string | null;
    shopProvince:     string | null;
    createdAt:        string;
    excludedRunCount: number;
  }>;
  total: number;
}

/**
 * The 409 a second run gets. A refusal, not an error and not a queue — the concurrency
 * guard working. Nothing was recorded.
 */
export interface RunInProgress {
  runningBatchId:    string;
  runningStartedAt:  string;
  runningTrigger:    BatchTrigger;
  staleAfterMinutes: number;
}

// ── Repair worklists ────────────────────────────────────────────────────────

export interface InsurerRepairRow {
  insurerId:               string;
  code:                    string;
  name:                    string;
  country:                 string | null;
  financeCustomerNumber:   string | null;
  financeCustomerNumberUs: string | null;
  /**
   * Always true. The export resolves AR as
   * `country === 'US' ? (usNumber ?? caNumber) : caNumber`, so the CA number is the
   * base for BOTH countries and a blank US field NEVER holds a document. Render it as
   * "US override" with an em dash when unset — never "Missing", never a warning.
   */
  usNumberIsOverrideOnly:  boolean;
  claimsHeld:              number;
  maxRunCount:             number;
  usShopClaimsHeld:        number;
  sampleControlNos:        string[];
}

export interface InsurerRepairList {
  insurers:        InsurerRepairRow[];
  insurerCount:    number;
  claimsHeldTotal: number;
  /** Claims with no insurer link at all — unfixable from this screen. */
  heldWithoutInsurer: number;
  unlinkedClaims: Array<{
    postingEntryId:   string;
    controlNo:        string | null;
    carrier:          string | null;
    excludedRunCount: number;
  }>;
}

export interface ShopRepairRow {
  shopId:                  string;
  code:                    string;
  /** Already labelled — one legacy shop is named "-" and comes back as "Shop 8097192". */
  name:                    string;
  country:                 string | null;
  province:                string | null;
  parentAccountNumber:     string | null;
  /** `parentAccountNumber ?? code` — what the AP file will actually pay. */
  apVendorAccount:         string;
  /** True when the account above is the shop code standing in for a blank parent. */
  apVendorAccountFromCode: boolean;
  regionCode:              string | null;
  isCorporate:             boolean;
  claimsHeld:              number;
  maxRunCount:             number;
  sampleControlNos:        string[];
}

export interface ShopRepairGroup {
  code:        string;
  shopCount:   number;
  claimsHeld:  number;
  maxRunCount: number;
  shops:       ShopRepairRow[];
}

export interface ShopRepairList {
  groups:          ShopRepairGroup[];
  shopCount:       number;
  claimsHeldTotal: number;
  /** Always 0 — the branch is unreachable. Build no UI for it. */
  heldOnDeletedShop: number;
  deletedShopClaims: Array<{
    postingEntryId:   string;
    controlNo:        string | null;
    shopId:           string;
    excludedRunCount: number;
  }>;
}
