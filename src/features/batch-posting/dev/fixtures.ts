import type { RegionOption } from '../components/RepairPaths';
import type {
  BatchDetail,
  InsurerRepairRow,
  ShopRepairRow,
  BatchDocument,
  BatchFileSummary,
  BatchHistoryRow,
  DigestGroup,
  PostingRow,
} from '../types';
import type { ExceptionCause } from '../components/ExceptionQueue';
import type { PendingPoolView, RunPreview, RunResult } from '../components/RunBatch';

/**
 * Fixtures for the dev states gallery.
 *
 * Typed against the REAL API types on purpose. The point of the gallery is to catch a
 * port that renders wrongly, and a fixture shaped by hand would happily satisfy a
 * component that reads a field the API does not send — so the typecheck on this file is
 * doing as much work as the screenshots are.
 *
 * Numbers are taken from the mocks so a screenshot can be compared to them directly:
 * 183 considered, 176 emitted, 7 held, 31 warned.
 */

const AT = '2026-08-05T12:04:00.000Z';
const FINISHED = '2026-08-05T12:04:04.000Z';

// ── Posting rows ─────────────────────────────────────────────────────────────

function glRow(accountNo: string, amount: string, label: string, over: Partial<PostingRow> = {}): PostingRow {
  return {
    postingDate: '080526', documentType: 'Invoice', documentNo: '2000016',
    accountType: 'G/L Account', accountNo, businessUnit: '050202',
    description: '2000016', amount, dueDate: '080526', documentDate: '080526',
    externalDocumentNo: '000394', regionCode: '002', departmentCode: '14',
    profitCenterCode: '012', label, ...over,
  };
}

/** The mock's ten-line document: six of them post to 40002, which is normal. */
const TEN_LINES: PostingRow[] = [
  glRow('40002', '-758.99', 'Glass — NAGS'),
  glRow('40002', '-512.40', 'Glass — NAGS'),
  glRow('40002', '-96.00',  'Moulding'),
  glRow('40002', '-64.00',  'Adhesive'),
  glRow('40002', '-18.50',  'Clip'),
  glRow('40002', '-234.00', 'Labour'),
  glRow('20402', '-84.20',  'GST sales tax',  { partCode: 'TAX', taxType: 'GST' }),
  glRow('20402', '-117.88', 'PST sales tax',  { partCode: 'TAX', taxType: 'PST' }),
  glRow('13007', '-15.00',  'Shop admin fee', { partCode: 'SHOP_ADMIN_FEE' }),
  glRow('49052', '200.00',  'Deductible',     { partCode: 'DEDUCTIBLE' }),
];

const SIX_LINES: PostingRow[] = [
  glRow('40002', '-758.99', 'Glass — NAGS'),
  glRow('40002', '-234.00', 'Labour'),
  glRow('40002', '-96.00',  'Moulding'),
  glRow('20402', '-84.20',  'GST sales tax', { partCode: 'TAX', taxType: 'GST' }),
  glRow('13007', '-15.00',  'Shop admin fee', { partCode: 'SHOP_ADMIN_FEE' }),
  glRow('49052', '-16.36',  'Deductible',     { partCode: 'DEDUCTIBLE' }),
];

/** A row with NO label — a batch posted before partCode was carried. Must fall back. */
const UNLABELLED: PostingRow[] = [
  { ...glRow('40002', '-500.00', 'x'), label: null },
  { ...glRow('20402', '-65.00',  'x'), label: null },
];

function party(accountNo: string, amount: string, type: 'Vendor' | 'Customer'): PostingRow {
  return { ...glRow(accountNo, amount, 'party'), accountType: type, label: null };
}

// ── Documents ────────────────────────────────────────────────────────────────

function doc(
  id: string, documentNo: string, controlNo: string, shopName: string, province: string,
  insurerName: string, invoiceNumber: string, lines: PostingRow[],
  status: BatchDocument['status'] = 'OK',
  findings: BatchDocument['findings'] = [],
): BatchDocument {
  return {
    id, status, message: findings.map((f) => `${f.severity}:${f.code}`).join('; ') || null,
    findings, workOrderUrl: null, invoiceUrl: null, invoiceId: `inv-${id}`,
    documentNo, country: 'CA', controlNo, invoiceNumber,
    shopName, shopCode: '8095419', shopProvince: province,
    insurerName, insurerCode: 'ALLST',
    ap: [party('8095419', '1700.97', 'Vendor'), ...lines],
    ar: [party('850880', '-1700.97', 'Customer'), ...lines.map((l) => ({
      ...l, amount: String(-Number(l.amount)),
    }))],
  };
}

export const DOCUMENTS: BatchDocument[] = [
  doc('i1', '000394', '2000016', 'Speedy Glass', 'Ontario', 'Allstate Canada', 'INV-2026-A2E2', SIX_LINES),
  doc('i2', '000395', '2000024', 'City Auto Glass', 'Ontario', 'Intact Insurance', 'INV-2026-A2F4', TEN_LINES,
      'WARN', [{ severity: 'WARN', code: 'PRIOR_PERIOD' }]),
  doc('i3', '000396', '2000031', 'Bowness Auto Glass', 'Alberta', 'Desjardins', 'INV-2026-A301', SIX_LINES),
  doc('i4', '000397', '2000037', 'Downtown Glass & Mirrors', 'Ontario', 'Aviva', 'INV-2026-A310', TEN_LINES,
      'WARN', [{ severity: 'WARN', code: 'PRIOR_PERIOD' }]),
  // Proves the null-label fallback and the nameless-shop label in one row.
  doc('i5', '000398', '2000041', 'Shop 8097192', 'British Columbia', 'BCAA', 'INV-2026-A318', UNLABELLED),
  // EXCLUDED — must NOT appear in the documents table at all.
  doc('i6', '000399', '2000094', 'Dev Shop A', 'Ontario', 'Heartland', 'INV-2026-A399', SIX_LINES,
      'EXCLUDED', [{ severity: 'EXCLUDE', code: 'MISSING_CARRIER_ACCOUNT' }]),
];

// ── Files ────────────────────────────────────────────────────────────────────

export const FILES: BatchFileSummary[] = [
  { fileType: 'CA_AP', rowCount: 1048, controlTotal: '-198430.00', checksum: '4f9a…c721', name: 'CA_AP_20260805_1204.csv' },
  { fileType: 'CA_AR', rowCount: 1056, controlTotal: '214905.00',  checksum: 'b30e…19da', name: 'CA_AR_20260805_1204.csv' },
];

// ── Run preview ──────────────────────────────────────────────────────────────

export const PREVIEW: RunPreview = {
  readyCount: 183, willExport: 176, heldCount: 7, warnCount: 31,
  previewedAt: AT, lastRunAt: '2026-08-04T09:02:00.000Z',
  fileScope: 'Canada only — 2 files',
  causes: [
    { code: 'MISSING_CARRIER_ACCOUNT',      message: 'Insurer has no BC365 customer number', count: 4, maxRunCount: 4 },
    { code: 'NO_REGION',                    message: 'Shop has no region',                   count: 2, maxRunCount: 2 },
    { code: 'DEDUCTIBLE_CAP_SHIFTS_SHOP_FEE', message: 'Deductible exceeded repair cost',    count: 1, maxRunCount: 1 },
  ],
};

export const PREVIEW_ALL_CLEAR: RunPreview = {
  ...PREVIEW, willExport: 183, heldCount: 0, causes: [],
};

/** The current real state: every document held on one cause. */
export const PREVIEW_ALL_HELD: RunPreview = {
  ...PREVIEW, willExport: 0, heldCount: 183, warnCount: 0,
  causes: [{ code: 'MISSING_CARRIER_ACCOUNT', message: 'Every document is waiting on BC365 customer numbers', count: 183, maxRunCount: 4 }],
};

export const POOL: PendingPoolView = {
  total: 183, willExport: 176, heldCount: 7,
  entries: [
    { controlNo: '2000016', shopName: 'Speedy Glass — Ontario',   agedDays: 9, runCount: 4 },
    { controlNo: '2000021', shopName: 'Dev Shop A',               agedDays: 2, runCount: 0 },
    { controlNo: '2000024', shopName: 'City Auto Glass',          agedDays: 2, runCount: 0 },
    { controlNo: '2000027', shopName: 'Downtown Glass',           agedDays: 1, runCount: 0 },
    { controlNo: '2000031', shopName: 'Bowness Auto Glass',       agedDays: 1, runCount: 0 },
    { controlNo: '2000037', shopName: 'Apple Auto Glass Barrie',  agedDays: 1, runCount: 0 },
  ],
};

const RESULT_FILES = [
  { name: 'CA_AP_20260805_1204.csv', rows: 1048, controlTotal: -198430, checksum: '4f9a…c721' },
  { name: 'CA_AR_20260805_1204.csv', rows: 1056, controlTotal: 214905,  checksum: 'b30e…19da' },
];

const RESULT_BASE: RunResult = {
  id: 'b1f0c3d2-0000-4000-8000-000000000001',
  status: 'PARTIAL', startedAt: AT, durationLabel: 'Took 4s', trigger: 'MANUAL',
  emitted: 176, considered: 183, heldCount: 7, warnCount: 31, uploaded: false,
  voidOrigin: null, systemAborted: false, failureReason: null,
  voidReason: null, voidedAt: null, files: RESULT_FILES,
};

export const RESULT_PARTIAL   = RESULT_BASE;
export const RESULT_COMPLETED: RunResult = { ...RESULT_BASE, status: 'COMPLETED', emitted: 183, considered: 183, heldCount: 0 };
export const RESULT_FAILED:    RunResult = {
  ...RESULT_BASE, status: 'FAILED', durationLabel: 'Stopped after 2s', emitted: 0,
  heldCount: 0, warnCount: 0, files: [],
  failureReason: 'ECONNRESET: socket hang up while writing CA_AR',
};
export const RESULT_ABORTED: RunResult = {
  ...RESULT_FAILED, voidOrigin: 'SYSTEM_ABORT', systemAborted: true,
  failureReason: 'aborted: run invariant failed — party total −198430.00 vs expected −4400.00',
};
export const RESULT_VOIDED: RunResult = {
  ...RESULT_BASE, status: 'VOIDED', voidOrigin: 'OPERATOR',
  voidReason: 'wrong tax rate — re-running after the rule is corrected',
  voidedAt: '2026-08-05T12:09:00.000Z', files: undefined, fileCount: 2,
};
/** A reaper release must NOT read as an operator void — the bug CD caught. */
export const RESULT_REAPED: RunResult = {
  ...RESULT_VOIDED, voidOrigin: 'REAPER',
  voidReason: 'auto-voided: no progress for 30 minutes',
};

// ── Exception queue ──────────────────────────────────────────────────────────

const cause = (
  code: string, count: number, maxRunCount: number,
  affectedInsurers: number, affectedShops: number,
  severity: DigestGroup['severity'] = 'EXCLUDE',
): ExceptionCause => ({
  code, severity, count, maxRunCount, affectedInsurers, affectedShops,
  documents: Array.from({ length: Math.min(count, 4) }, (_, i) => ({
    controlNo:     String(2000016 + i * 5),
    insurerName:   ['Allstate Canada', 'Progressive', 'Intact Insurance', 'Desjardins'][i % 4],
    shopName:      ['Speedy Glass', 'Dev Shop A', 'City Auto Glass', 'Bowness Auto Glass'][i % 4],
    invoiceNumber: `INV-2026-A2E${i}`,
    heldRunCount:  Math.max(1, maxRunCount - i),
  })),
  documentsTruncated: count > 4,
});

export const CAUSES_MANY: ExceptionCause[] = [
  cause('MISSING_CARRIER_ACCOUNT', 4, 4, 4, 0),
  cause('NO_REGION', 2, 2, 0, 2),
  cause('DEDUCTIBLE_CAP_SHIFTS_SHOP_FEE', 1, 1, 0, 0),
  cause('UNBALANCED', 1, 1, 0, 0),
  cause('PRIOR_PERIOD', 31, 0, 0, 0, 'WARN'),
];

export const CAUSES_ONE: ExceptionCause[] = [cause('MISSING_CARRIER_ACCOUNT', 183, 4, 9, 0)];
export const CAUSES_WARN_ONLY: ExceptionCause[] = [cause('PRIOR_PERIOD', 31, 0, 0, 0, 'WARN')];

// ── History ──────────────────────────────────────────────────────────────────

function row(over: Partial<BatchHistoryRow> = {}): BatchHistoryRow {
  return {
    id: 'h1', batchNo: 1002, trigger: 'MANUAL', status: 'PARTIAL',
    startedAt: AT, finishedAt: FINISHED, cutoffAt: AT,
    itemCount: 176, consideredCount: 183,
    uploadedTo365: false, uploadedAt: null, notes: null, voidOrigin: null,
    systemAborted: false, controlTotals: null, files: FILES, ...over,
  };
}

export const HISTORY: BatchHistoryRow[] = [
  row({ id: 'h1' }),
  row({
    id: 'h2', status: 'COMPLETED', itemCount: 181, consideredCount: 181,
    startedAt: '2026-08-01T09:02:00.000Z', finishedAt: '2026-08-01T09:02:05.000Z',
    uploadedTo365: true, uploadedAt: '2026-08-01T14:31:00.000Z',
  }),
  row({
    id: 'h3', status: 'VOIDED', voidOrigin: 'OPERATOR', itemCount: 174, consideredCount: 174,
    startedAt: '2026-07-29T09:00:00.000Z', finishedAt: '2026-07-29T09:00:03.000Z',
    notes: 'wrong tax rate, re-running', files: [],
  }),
  row({
    id: 'h4', status: 'VOIDED', voidOrigin: 'SYSTEM_ABORT', systemAborted: true,
    itemCount: 0, consideredCount: 174,
    startedAt: '2026-07-29T08:51:00.000Z', finishedAt: '2026-07-29T08:51:02.000Z',
    notes: 'aborted: run invariant failed', files: [],
  }),
  // A reaper release. Must LOOK different from h3 — same status, opposite advice.
  row({
    id: 'h5', status: 'VOIDED', voidOrigin: 'REAPER', itemCount: 0, consideredCount: 168,
    startedAt: '2026-07-27T09:00:00.000Z', finishedAt: '2026-07-27T09:30:00.000Z',
    notes: 'auto-voided: no progress for 30 minutes', files: [],
  }),
  row({
    id: 'h6', status: 'COMPLETED', itemCount: 169, consideredCount: 169,
    startedAt: '2026-07-25T09:03:00.000Z', finishedAt: '2026-07-25T09:03:04.000Z',
    uploadedTo365: true, uploadedAt: '2026-07-25T11:18:00.000Z',
  }),
];

/** Two finished batches nobody imported — the state only history can catch. */
export const HISTORY_BACKLOG: BatchHistoryRow[] = [
  row({ id: 'h1' }),
  row({
    id: 'h6', status: 'COMPLETED', itemCount: 169, consideredCount: 169,
    startedAt: '2026-07-25T09:03:00.000Z', finishedAt: '2026-07-25T09:03:04.000Z',
  }),
];

// ── Detail ───────────────────────────────────────────────────────────────────

function detail(over: Partial<BatchDetail> = {}): BatchDetail {
  return {
    id: 'b1f0c3d2-0000-4000-8000-000000000001',
    batchNo: 1002,
    trigger: 'MANUAL', status: 'PARTIAL',
    startedAt: AT, finishedAt: FINISHED, cutoffAt: AT,
    itemCount: 176, consideredCount: 183,
    uploadedTo365: false, uploadedAt: null, notes: null, voidOrigin: null,
    systemAborted: false, idempotencyKey: 'k1', controlTotals: null,
    staleAfterMinutes: 30, files: FILES, items: DOCUMENTS,
    counts: { OK: 3, WARN: 2, EXCLUDED: 1 },
    ...over,
  };
}

export const DETAIL_NOT_UPLOADED = detail();
export const DETAIL_UPLOADED = detail({
  uploadedTo365: true, uploadedAt: '2026-08-05T14:31:00.000Z',
});
export const DETAIL_COMPLETED = detail({
  status: 'COMPLETED', itemCount: 183, consideredCount: 183,
});
export const DETAIL_VOIDED = detail({
  status: 'VOIDED', voidOrigin: 'OPERATOR', files: [],
  notes: 'wrong tax rate — re-running after the rule is corrected',
});
export const DETAIL_ABORTED = detail({
  status: 'FAILED', voidOrigin: 'SYSTEM_ABORT', systemAborted: true,
  itemCount: 0, files: [], items: [],
  notes: 'aborted: run invariant failed — party total −198430.00 vs expected −4400.00',
});
export const DETAIL_FAILED = detail({
  status: 'FAILED', itemCount: 0, files: [], items: [],
  notes: 'ECONNRESET: socket hang up while writing CA_AR',
});

// ── Repair paths ─────────────────────────────────────────────────────────────

function insurer(over: Partial<InsurerRepairRow> = {}): InsurerRepairRow {
  return {
    insurerId: 'i1', code: 'ALLST', name: 'Allstate Canada', country: 'CA',
    financeCustomerNumber: null, financeCustomerNumberUs: null,
    usNumberIsOverrideOnly: true,
    claimsHeld: 62, maxRunCount: 6, usShopClaimsHeld: 0,
    sampleControlNos: ['2000016'], ...over,
  };
}

export const INSURERS: InsurerRepairRow[] = [
  insurer({ insurerId: 'i1', name: 'Allstate Canada', claimsHeld: 62, maxRunCount: 6 }),
  insurer({ insurerId: 'i2', code: 'PROG', name: 'Progressive', country: 'US', claimsHeld: 41, maxRunCount: 4, usShopClaimsHeld: 41 }),
  // Has a base number AND a genuine US override — proves the override renders as a value.
  insurer({
    insurerId: 'i3', code: 'INTACT', name: 'Intact Insurance', claimsHeld: 18, maxRunCount: 2,
    financeCustomerNumber: '0850880', financeCustomerNumberUs: '2658698',
  }),
  // Base number set, US blank — must render an EM DASH, never "Missing".
  insurer({
    insurerId: 'i4', code: 'DESJ', name: 'Desjardins', claimsHeld: 9, maxRunCount: 1,
    financeCustomerNumber: '850881',
  }),
];

export const INSURER_UNLINKED = { count: 3 };

export const INSURER_BLOCKING = insurer();
export const INSURER_SAVED    = insurer({ financeCustomerNumber: '0850880' });

function shop(over: Partial<ShopRepairRow> = {}): ShopRepairRow {
  return {
    shopId: 's1', code: '8095419', name: 'Speedy Glass of Abbotsford',
    country: null, province: null, parentAccountNumber: null,
    apVendorAccount: '8095419', apVendorAccountFromCode: true,
    regionCode: null, isCorporate: false,
    claimsHeld: 29, maxRunCount: 6, sampleControlNos: ['2000016'], ...over,
  };
}

export const SHOPS: ShopRepairRow[] = [
  shop({ shopId: 's1', claimsHeld: 29, maxRunCount: 6 }),
  // A real parent account — must show the account, NOT "from code".
  shop({
    shopId: 's2', code: '8096395', name: 'City Auto Glass', claimsHeld: 12, maxRunCount: 3,
    parentAccountNumber: '8096000', apVendorAccount: '8096000', apVendorAccountFromCode: false,
  }),
  // The legacy record whose name is literally "-" — API labels it, we italicise it.
  shop({ shopId: 's3', code: '8097192', name: 'Shop 8097192', claimsHeld: 29, maxRunCount: 2 }),
];

export const SHOP_BLOCKING = shop();
export const SHOP_SAVED     = shop({
  country: 'CA', province: 'ON', regionCode: '002',
  parentAccountNumber: '8096395', apVendorAccount: '8096395', apVendorAccountFromCode: false,
});

/** A slice of the 65 resolvable pairs. 'CA' as a PROVINCE is California, not Canada. */
export const REGIONS: RegionOption[] = [
  { country: 'CA', province: 'ON', code: '002', label: 'Ontario' },
  { country: 'CA', province: 'BC', code: '003', label: 'British Columbia' },
  { country: 'CA', province: 'AB', code: '004', label: 'Alberta' },
  { country: 'CA', province: 'QC', code: '005', label: 'Quebec' },
  { country: 'US', province: 'CA', code: '101', label: 'California' },
  { country: 'US', province: 'NY', code: '102', label: 'New York' },
];
