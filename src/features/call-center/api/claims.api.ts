import { apiClient } from '../../../api/apiClient';
import { env } from '../../../config/env';
import type { ClaimSummary } from '../types/claim.types';
import type { ClaimDetail } from '../types/claim-detail.types';
import type { AuditLogRow } from '../types/audit-log.types';

/**
 * Backend response envelope (simca-core's ResponseInterceptor wraps every
 * non-@RawResponse endpoint in { data, meta }). We unwrap here so callers
 * see plain payloads.
 */
interface PaginatedClaims {
  items: ClaimSummary[];
  total: number;
  page:  number;
  limit: number;
}

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface ListClaimsParams {
  page?:      number;
  limit?:     number;
  status?:    string;
  q?:         string;
  // Existing Client Search filters — bound to the search modal's filter row.
  controlNo?: string;
  firstName?: string;
  lastName?:  string;
  phone?:     string;
}

export interface CreateClaimInput {
  customerId:          string;
  /** Fulfilment shop the claim is assigned to — CSR picks it from the
   *  workshop dropdown on create. The BE CreateClaimDto accepts it; for
   *  shop-scoped callers the tenant extension overrides it anyway. */
  shopId?:             string;
  /** Locator assignment snapshot: straight-line km customer→shop at the moment
   *  the CSR assigned it via the nearest-first picker. Omitted for manual /
   *  full-list assignments (no distance ran). Create-only, like shopId. */
  shopDistanceKm?:     number;
  /** IN_NETWORK / OUT_OF_NETWORK / PREFERRED — phase 2 (no network data yet). */
  shopNetworkStatus?:  string;
  carrier:             string;
  source?:             'CSR' | 'CUSTOMER' | 'WORKSHOP' | 'API';
  claimNumber?:        string;
  policyNumber?:       string;
  effectiveDate?:      string;
  expiryDate?:         string;
  lossDate?:           string;
  deductible?:         number;
  replacementCost?:    boolean;
  windshieldOnPolicy?: boolean;
  causeOfClaim?:       string;
  description?:        string;
  vehicleYear?:        number;
  vehicleMake?:        string;
  vehicleModel?:       string;
  vehicleBodyStyle?:   string;
  vehicleVin?:         string;
  vehicleLicensePlate?: string;
  vehicleOdometerKm?:  number;
  externalNote?:       string;
  internalNotes?:      string;
}

/**
 * Fields PATCHable on an existing claim beyond the create shape.
 * `pendingCsrAudit: false` is the CSR's audit-approval action — the BE's
 * UpdateClaimDto accepts it and writes a dedicated `claim.csr_audit_approved`
 * audit row on the true→false transition.
 */
export type UpdateClaimInput = Partial<CreateClaimInput> & {
  pendingCsrAudit?: boolean;
  /** Manual status override (CSR). PATCHes claim.status; the BE writes a
   *  `claim.status_changed` audit row. */
  status?: ClaimDetail['status'];
};

function buildQuery(params: ListClaimsParams): string {
  const usp = new URLSearchParams();
  if (params.page      != null) usp.set('page',      String(params.page));
  if (params.limit     != null) usp.set('limit',     String(params.limit));
  if (params.status)            usp.set('status',    params.status);
  if (params.q)                 usp.set('q',         params.q);
  if (params.controlNo)         usp.set('controlNo', params.controlNo);
  if (params.firstName)         usp.set('firstName', params.firstName);
  if (params.lastName)          usp.set('lastName',  params.lastName);
  if (params.phone)             usp.set('phone',     params.phone);
  const s = usp.toString();
  return s ? `?${s}` : '';
}

/**
 * Shape returned by simca-core's GET /claims/:idOrRef (claims.mappers.ts →
 * toClaimDetail). Field names differ slightly from the FE's ClaimDetail type
 * (BE flat vehicle/notes; FE nested) so we adapt below.
 */
interface BeClaimDetail {
  id:                    string;
  shopId:                string;
  /** Joined Shop.name — set on every findById response (Sprint 3). May be
   *  empty string on legacy rows that didn't include the relation. */
  workshopName:          string;
  /** Locator snapshot: km at assignment (Decimal serialised). Null for
   *  legacy/manual assignments. */
  shopDistanceKm:        string | number | null;
  controlNo:             string;
  status:                string;
  source:                string;
  carrier:               string;
  claimNumber:           string | null;
  policyNumber:          string | null;
  effectiveDate:         string | null;
  expiryDate:            string | null;
  lossDate:              string | null;
  deductible:            string; // Decimal serialised
  replacementCost:       boolean;
  windshieldOnPolicy:    boolean;
  causeOfClaim:          string | null;
  description:           string | null;
  customer: {
    id:            string;
    firstName:     string;
    lastName:      string;
    email:         string | null;
    phone:         string | null;
    streetAddress: string | null;
    city:          string | null;
    provinceState: string | null;
    postalCode:    string | null;
    country:       string | null;
  };
  vehicleYear:           number | null;
  vehicleMake:           string | null;
  vehicleModel:          string | null;
  vehicleBodyStyle:      string | null;
  vehicleVin:            string | null;
  vehicleLicensePlate:   string | null;
  vehicleOdometerKm:     number | null;
  externalNote:          string | null;
  internalNotes:         string | null;
  confidenceScore:       number | null;
  confidenceDescription: string | null;
  pendingCsrAudit:       boolean;
  workOrderSentByEmail:  boolean;
  workOrderSentByFax:    boolean;
  workOrderSentAt:       string | null;
  workOrderSentToEmail:  string | null;
  workOrderFaxMarkedAt:  string | null;
  /** ISO timestamp of the CSR's sign-off, or null. Non-null means the claim's
   *  MONEY is frozen server-side: parts, labour, carrier and deductible are
   *  refused with a 409, so the UI must padlock rather than let the CSR find
   *  out by clicking. */
  auditedAt:             string | null;
  /** Who signed off, for the "Audited by x@y : date" footer. Null on audits
   *  that predate the column — those render as the date alone rather than
   *  attributing the sign-off to someone who may not have made it. */
  auditedByEmail:        string | null;
  parts: Array<{
    id: string; partNumber: string; description: string | null;
    quantity: number; taxable: boolean;
    listPrice: string; shopPrice: string; carrierPrice: string;
    nagsPartId: string | null;
    /** GLASS | ADHESIVE | MOULDING | HARDWARE | CALIBRATION | REPAIR | ...
     *  The BE always projects this on the claim-detail wire shape; the FE
     *  Documents checklist reads it to decide if a calibration report is
     *  required (a non-CAL-NONE CALIBRATION line present on the claim). */
    lineType: string | null;
  }>;
  labour: Array<{ id: string; label: string; amount: string; linkedToPartId: string | null }>;
  recommendedParts: Array<{
    id: string; partNumber: string; name: string;
    matchConfidencePercent: number;
    status: 'recommended' | 'alternative';
  }>;
  totalEstimate: string;
  invoice: unknown;
}

function emptyInvoice(): ClaimDetail['invoice'] {
  return {
    invoiceNumber: '',
    invoiceDate:   null,
    shopAmount:    0,
    preTaxAmount:  0,
    taxPercent:    0,
    taxAmount:     0,
    shopAdminFee:  0,
    shopAdminTax:  0,
    deductible:    0,
    totalSum:      0,
    variance:      0,
  };
}

function adaptClaimDetail(be: BeClaimDetail): ClaimDetail {
  return {
    id:           be.id,
    shopId:       be.shopId,
    controlNo:    be.controlNo,
    status:       be.status as ClaimDetail['status'],
    source:       (be.source as ClaimDetail['source']) ?? 'CSR',
    carrier:      be.carrier,
    workshopName: be.workshopName ?? '',
    shopDistanceKm: be.shopDistanceKm == null ? null : Number(be.shopDistanceKm),
    claimNumber:  be.claimNumber  ?? '',
    policyNumber: be.policyNumber ?? '',
    effectiveDate: be.effectiveDate ?? '',
    expiryDate:    be.expiryDate    ?? '',
    lossDate:      be.lossDate      ?? '',
    deductible:        Number(be.deductible),
    replacementCost:   be.replacementCost,
    windshieldOnPolicy: be.windshieldOnPolicy,
    causeOfClaim: be.causeOfClaim ?? '',
    description:  be.description  ?? '',
    customer: {
      id:            be.customer.id,
      firstName:     be.customer.firstName,
      lastName:      be.customer.lastName,
      address:       be.customer.streetAddress ?? '',
      city:          be.customer.city          ?? '',
      provinceState: be.customer.provinceState ?? '',
      postalCode:    be.customer.postalCode    ?? '',
      email:         be.customer.email ?? '',
      phone:         be.customer.phone ?? '',
      country:       be.customer.country ?? '',
    },
    vehicle: {
      year:       be.vehicleYear  ?? 0,
      make:       be.vehicleMake  ?? '',
      model:      be.vehicleModel ?? '',
      bodyStyle:  be.vehicleBodyStyle ?? '',
      vin:        be.vehicleVin    ?? '',
      licensePlate: be.vehicleLicensePlate ?? '',
      odometerKm: be.vehicleOdometerKm ?? 0,
    },
    workOrderNotes: {
      externalNote:  be.externalNote  ?? '',
      internalNotes: be.internalNotes ?? '',
    },
    confidenceScore: {
      percent:     be.confidenceScore       ?? 0,
      description: be.confidenceDescription ?? '',
    },
    recommendedParts: (be.recommendedParts ?? []).map((p) => ({
      partNumber: p.partNumber,
      name:       p.name,
      matchConfidencePercent: p.matchConfidencePercent,
      status:     p.status,
    })),
    pendingCsrAudit: be.pendingCsrAudit,
    parts: (be.parts ?? []).map((p) => ({
      id:           p.id,
      partNumber:   p.partNumber,
      description:  p.description ?? '',
      quantity:     p.quantity,
      taxable:      p.taxable,
      listPrice:    Number(p.listPrice),
      shopPrice:    Number(p.shopPrice),
      carrierPrice: Number(p.carrierPrice),
      nagsPartId:   p.nagsPartId,
      lineType:     p.lineType ?? undefined,
    })),
    labour: (be.labour ?? []).map((l) => ({
      id:             l.id,
      label:          l.label,
      amount:         Number(l.amount),
      linkedToPartId: l.linkedToPartId ?? null,
    })),
    totalEstimate: Number(be.totalEstimate),
    invoice: (be.invoice as ClaimDetail['invoice']) ?? emptyInvoice(),
    workOrder: {
      sentByEmail: be.workOrderSentByEmail,
      sentByFax:   be.workOrderSentByFax,
      sentAt:      be.workOrderSentAt,
      sentToEmail: be.workOrderSentToEmail,
      faxMarkedAt: be.workOrderFaxMarkedAt,
    },
    // Collapsed to one nullable object so callers branch on presence rather than
    // on a timestamp that is meaningless when null.
    audited: be.auditedAt ? { at: be.auditedAt, by: be.auditedByEmail ?? null } : null,
  };
}

/** A carrier the claim form may offer — the Insurer table's own name and key. */
export interface SelectableCarrier {
  code: string;
  name: string;
}

export const claimsApi = {
  /**
   * The carriers a CSR may pick, from the Insurer table rather than a hardcoded list.
   *
   * The list used to be eleven names in the component, four of which (State Farm,
   * Geico, Progressive, Liberty Mutual) matched no Insurer row. Picking one produced
   * a claim with no insurerId: it priced off the shop's own rule instead of the
   * carrier's, and was then held out of every finance batch with
   * MISSING_CARRIER_ACCOUNT — which nobody sees until the batch runs, days later.
   * Sourcing the options from the table makes that unreachable.
   *
   * Only `code` and `name` come back. The Insurer row also holds
   * financeCustomerNumber and the billing contacts, which is why this is its own
   * endpoint rather than the ADMIN list with the guard relaxed.
   */
  async selectableCarriers(): Promise<SelectableCarrier[]> {
    const env = await apiClient.get<Envelope<{ items: SelectableCarrier[] }>>('/insurers/selectable');
    return env.data.items;
  },

  async list(params: ListClaimsParams = {}): Promise<PaginatedClaims> {
    const env = await apiClient.get<Envelope<PaginatedClaims>>(
      `/claims${buildQuery(params)}`,
    );
    return env.data;
  },

  /** BE accepts UUID or controlNo; FE routes use controlNo. */
  async findOne(idOrControlNo: string): Promise<ClaimDetail> {
    const env = await apiClient.get<Envelope<BeClaimDetail>>(`/claims/${idOrControlNo}`);
    return adaptClaimDetail(env.data);
  },

  async create(input: CreateClaimInput): Promise<ClaimDetail> {
    const env = await apiClient.post<Envelope<BeClaimDetail>>('/claims', input);
    return adaptClaimDetail(env.data);
  },

  async update(idOrControlNo: string, input: UpdateClaimInput): Promise<ClaimDetail> {
    const env = await apiClient.patch<Envelope<BeClaimDetail>>(`/claims/${idOrControlNo}`, input);
    return adaptClaimDetail(env.data);
  },

  /**
   * Per-claim audit log. Pass `before` (ISO timestamp) + `beforeId` (UUID)
   * to walk backwards through history — the BE returns the 200 rows
   * immediately older than that (createdAt, id) pair. No cursor returns
   * the newest 200.
   *
   * Keyset pagination (vs offset) avoids the "row inserted between
   * fetches shifts the offset" race that page-numbered pagination has
   * on an append-only timeline. The id tie-breaker is required —
   * timestamp-only cursors silently skip rows that share an exact
   * createdAt (which happens for same-request audit.write calls, e.g.
   * claim.glass_added + claim.labour_added inside addPart).
   */
  async getAuditLog(
    idOrControlNo: string,
    before?:       string,
    beforeId?:     string,
  ): Promise<AuditLogRow[]> {
    const params = new URLSearchParams();
    if (before)   params.set('before', before);
    if (beforeId) params.set('beforeId', beforeId);
    const qs   = params.toString();
    const path = qs
      ? `/claims/${idOrControlNo}/audit-log?${qs}`
      : `/claims/${idOrControlNo}/audit-log`;
    const env = await apiClient.get<Envelope<{ items: AuditLogRow[] }>>(path);
    return env.data.items;
  },

  /**
   * Writes a single audit row on the TARGET claim recording which blocks
   * were copied from a SOURCE claim via Existing Client Search. The
   * source can be referenced by UUID or controlNo. Returns 204; nothing
   * useful to unwrap.
   */
  async recordBlockCopyAudit(
    targetIdOrControlNo: string,
    body: { sourceClaimIdOrRef: string; blocks: BlockCopyKey[] },
  ): Promise<void> {
    await apiClient.post<void>(
      `/claims/${targetIdOrControlNo}/block-copy-audit`,
      body,
    );
  },

  /**
   * Aborts (soft-deletes) a claim with a required status note. The note
   * lands on the audit row's `changes.note` field so it's visible in the
   * View Logs of any reporting/recovery flow.
   */
  async abort(
    idOrControlNo: string,
    body: { note: string },
  ): Promise<void> {
    await apiClient.post<void>(`/claims/${idOrControlNo}/abort`, body);
  },

  /** Emails the Work Order PDF to the supplied address. */
  async sendWorkOrder(
    idOrControlNo: string,
    body: { email: string },
  ): Promise<void> {
    await apiClient.post<void>(`/claims/${idOrControlNo}/send-work-order`, body);
  },

  /** Marks the Work Order as sent via fax (no automation; just an audit timestamp). */
  async markWorkOrderFaxed(idOrControlNo: string): Promise<void> {
    await apiClient.post<void>(`/claims/${idOrControlNo}/mark-work-order-faxed`, {});
  },

  /**
   * Downloads the Work Order PDF. apiClient can't return binary (it
   * JSON-parses), so this uses raw fetch with credentials:'include' and
   * triggers a browser download via an anchor click.
   */
  async downloadWorkOrderPdf(idOrControlNo: string): Promise<void> {
    const base = (import.meta.env as { VITE_API_BASE_URL?: string }).VITE_API_BASE_URL ?? '/api/v1';
    const url = `${base}/claims/${idOrControlNo}/work-order-pdf`;
    const res = await fetch(url, {
      credentials: 'include',
      headers:     { 'ngrok-skip-browser-warning': 'true' },
    });
    if (!res.ok) {
      throw new Error(`Failed to download work order PDF: ${res.status} ${res.statusText}`);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href     = objectUrl;
    a.download = `work-order-${idOrControlNo}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  },

  /**
   * Opens the Work Order PDF in a new tab to view/print (Akash: the "Print
   * Claim" button should show the same PDF that's emailed / downloaded). The
   * tab is opened synchronously within the click gesture so popup blockers
   * don't kill it after the await; falls back to a download if it's blocked.
   */
  async printWorkOrderPdf(idOrControlNo: string): Promise<void> {
    const win = window.open('', '_blank');
    const base = (import.meta.env as { VITE_API_BASE_URL?: string }).VITE_API_BASE_URL ?? '/api/v1';
    const url = `${base}/claims/${idOrControlNo}/work-order-pdf`;
    try {
      const res = await fetch(url, {
        credentials: 'include',
        headers:     { 'ngrok-skip-browser-warning': 'true' },
      });
      if (!res.ok) {
        throw new Error(`Failed to open work order PDF: ${res.status} ${res.statusText}`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      if (win) {
        win.location.href = objectUrl;
      } else {
        // Popup blocked — fall back to a download so the action still works.
        const a = document.createElement('a');
        a.href     = objectUrl;
        a.download = `work-order-${idOrControlNo}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      // Revoke after the tab has had time to load the PDF.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      if (win) win.close();
      throw err;
    }
  },

  // ── Sprint 3 — NAGS parts + pricing-preview ────────────────────────────

  /** NAGS prefix codes available for this claim's vehicle. The FE
   *  AddNagsModal uses this to build dynamic tabs — Honda gets F_ prefixes,
   *  Ford gets D_ prefixes, special vehicles can have a mix. */
  async getNagsPrefixes(idOrControlNo: string): Promise<NagsPrefix[]> {
    const env = await apiClient.get<Envelope<NagsPrefix[]>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/nags/prefixes`,
    );
    return env.data;
  },

  /** Priced NAGS glass parts for a claim's vehicle (single Shop $ column;
   *  multi-supplier PGW/Pilkington/Carlite ingest deferred to Sprint 4). */
  async getNagsParts(
    idOrControlNo: string,
    category:      string,
  ): Promise<NagsPartRow[]> {
    const env = await apiClient.get<Envelope<NagsPartRow[]>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/nags/parts?category=${encodeURIComponent(category)}`,
    );
    return env.data;
  },

  /** Priced OEM glass parts (separate OEM catalog, not a filter on NAGS).
   *  Same columns as NAGS plus a manufacturer, no OEM-cross. listPrice is
   *  frequently null — NAGS doesn't carry OEM dealer prices — in which case
   *  the CSR enters the price on add. Powers the OEM source tab. */
  async getOemParts(
    idOrControlNo: string,
    category:      string,
  ): Promise<OemPartRow[]> {
    const env = await apiClient.get<Envelope<OemPartRow[]>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/nags/oem-parts?category=${encodeURIComponent(category)}`,
    );
    return env.data;
  },

  /** NAGS accessories for a chosen glass row, split by adhesive/moulding/hardware.
   *  glassId is the NAGS_GLASS_ID string from /nags/parts (NVarChar(7)). */
  async getNagsAccessories(
    idOrControlNo: string,
    glassId:       string,
    kind:          'ADHESIVE' | 'MOULDING' | 'HARDWARE',
  ): Promise<NagsAccessoryRow[]> {
    const env = await apiClient.get<Envelope<NagsAccessoryRow[]>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/nags/accessories?glassId=${encodeURIComponent(glassId)}&kind=${kind}`,
    );
    return env.data;
  },

  /** Add a part line. Sprint 3 — accepts lineType/glassCategory/linkedToPartId etc.
   *  Routes through adaptClaimDetail so the returned shape matches what
   *  findOne/create/update emit (flat fields, Decimal → number, parts[].id
   *  present so AccessoryWizard can attach via linkedToPartId). */
  async addPart(idOrControlNo: string, dto: AddPartInput): Promise<ClaimDetail> {
    const env = await apiClient.post<Envelope<BeClaimDetail>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/parts`,
      dto,
    );
    return adaptClaimDetail(env.data);
  },

  /** Add a labour line (Sprint 3 charges row — AU "Add Labour" button).
   *  Flows into the Labour subtotal on the pricing preview. */
  async addLabour(
    idOrControlNo: string,
    dto: { label: string; amount: number },
  ): Promise<ClaimDetail> {
    const env = await apiClient.post<Envelope<BeClaimDetail>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/labour`,
      dto,
    );
    return adaptClaimDetail(env.data);
  },

  /** Remove a part line. Removing a GLASS line cascades on the BE to its linked
   *  accessories + labour (a standalone claim-level calibration is kept). */
  async removePart(idOrControlNo: string, partId: string): Promise<void> {
    await apiClient.delete(
      `/claims/${encodeURIComponent(idOrControlNo)}/parts/${encodeURIComponent(partId)}`,
    );
  },

  /** Remove a labour line — used for manual/legacy labour not tied to a live
   *  glass (glass-linked auto-labour is removed by removing its glass). */
  async removeLabour(idOrControlNo: string, labourId: string): Promise<void> {
    await apiClient.delete(
      `/claims/${encodeURIComponent(idOrControlNo)}/labour/${encodeURIComponent(labourId)}`,
    );
  },

  /** Read-only pricing preview — subtotals by lineType + tax breakdown + total. */
  async getPricingPreview(idOrControlNo: string): Promise<PricingPreview> {
    const env = await apiClient.get<Envelope<PricingPreview>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/pricing-preview`,
    );
    return env.data;
  },

  /**
   * Generate (or regenerate) the claim's invoice. One invoice per claim —
   * re-POSTing recalculates totals from the current parts + labour while
   * preserving the invoice number. All body fields optional:
   *   - omit taxPercent → BE auto-resolves tax from the SHOP's region
   *     (tax follows the shop's location, not the customer's — same
   *     source as the pricing preview)
   *   - omit deductible → falls back to the claim's stored deductible
   *   - omit invoiceNumber → BE auto-generates INV-YYYY-XXXX
   * Side effect: flips claim status OPEN/IN_PROCESS → INVOICED.
   */
  async generateInvoice(
    idOrControlNo: string,
    input: GenerateInvoiceInput = {},
  ): Promise<GeneratedInvoice> {
    const env = await apiClient.post<Envelope<GeneratedInvoice>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/invoice`,
      input,
    );
    return env.data;
  },

  /**
   * Record the SHOP's actual billed invoice + the variance vs the system total
   * (short-pay / audit reconciliation — the Totals panel's right side). One
   * active record per claim; re-POSTing updates it. When `overTolerance` is
   * true the BE requires `reason` + `proofDocumentId` (upload the proof via
   * uploadDocument(kind='SHOP_INVOICE_PROOF') first, then pass its id here).
   */
  async recordShopInvoice(
    idOrControlNo: string,
    input:         RecordShopInvoiceInput,
  ): Promise<ShopInvoiceRecord> {
    const env = await apiClient.post<Envelope<ShopInvoiceRecord>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/shop-invoice`,
      input,
    );
    return env.data;
  },

  /**
   * AUDIT the invoice — the CSR's explicit sign-off, and the moment the claim's
   * money freezes server-side.
   *
   * Every precondition is enforced by the backend, not here: an invoice must
   * exist, the shop's figures must be recorded, a copy of the shop's invoice
   * must be uploaded, an over-tolerance variance must still carry its reason and
   * proof, and the invoice total must still match the figure that was recorded.
   * The UI mirrors those rules so the button is honest about when it will work,
   * but the server is what actually decides — a stale tab must not be able to
   * sign off on figures that have moved.
   *
   * 409 = already audited (or someone else just audited it). 400 = a
   * precondition is unmet, and the message says which.
   */
  async auditInvoice(idOrControlNo: string): Promise<AuditResult> {
    const env = await apiClient.post<Envelope<AuditResult>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/audit`,
      {},
    );
    return env.data;
  },

  /**
   * Reverse an audit so the claim can be corrected — MANAGER/ADMIN only, and
   * only while the finance entry is still PENDING. Refused with a 409 once a
   * batch run has claimed or posted it, because from that point the amounts are
   * in BC365 and the correction is a finance credit.
   */
  async unauditInvoice(idOrControlNo: string): Promise<AuditResult> {
    const env = await apiClient.post<Envelope<AuditResult>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/unaudit`,
      {},
    );
    return env.data;
  },

  // ── Sprint 3.12 — claim documents (Azure Blob) ─────────────────────────────

  /** List the (non-deleted) documents attached to a claim. */
  async listDocuments(idOrControlNo: string): Promise<ClaimDocument[]> {
    const res = await apiClient.get<Envelope<ClaimDocument[]>>(
      `/claims/${encodeURIComponent(idOrControlNo)}/documents`,
    );
    return res.data;
  },

  /**
   * Upload ONE document (multipart `file` + `kind`). The BE accepts one file
   * per request — callers loop for multi-file. Uses XMLHttpRequest (not the
   * JSON-only apiClient) so the browser sets the multipart boundary AND we get
   * real upload progress for the "Uploading… N%" UI. Cookies travel via
   * withCredentials; the ngrok header mirrors apiClient.
   */
  uploadDocument(
    idOrControlNo: string,
    file:          File,
    kind:          ClaimDocumentKind,
    onProgress?:   (percent: number) => void,
    signal?:       AbortSignal,
  ): Promise<ClaimDocument> {
    return new Promise<ClaimDocument>((resolve, reject) => {
      const url = `${env.API_BASE_URL}/claims/${encodeURIComponent(idOrControlNo)}/documents`;
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.withCredentials = true;
      xhr.setRequestHeader('ngrok-skip-browser-warning', 'true');
      // Deliberately NOT setting Content-Type — the browser must set the
      // multipart/form-data boundary itself.

      xhr.upload.onprogress = (e) => {
        if (onProgress && e.lengthComputable) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const env = JSON.parse(xhr.responseText) as Envelope<ClaimDocument>;
            resolve(env.data);
          } catch {
            reject(new Error('Upload succeeded but the response was unreadable'));
          }
        } else {
          let message = `Upload failed (${xhr.status})`;
          try {
            const body = JSON.parse(xhr.responseText) as { message?: string | string[] };
            if (body.message) {
              message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
            }
          } catch { /* keep the status-code fallback */ }
          reject(new Error(message));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload'));
      // Bound a silently stalled connection (flaky workshop/ngrok links) — the
      // staged row's catch flips it back to 'error', which re-enables Retry.
      xhr.timeout = 60_000;
      xhr.ontimeout = () => reject(new Error('Upload timed out — check your connection and retry'));
      // Cancel support — the uploading row's ✕ aborts the in-flight request.
      // Rejects with an AbortError the caller can ignore silently (no toast).
      xhr.onabort = () => {
        const err = new Error('Upload canceled');
        err.name = 'AbortError';
        reject(err);
      };

      const form = new FormData();
      form.append('file', file);
      form.append('kind', kind);
      if (signal) signal.addEventListener('abort', () => xhr.abort(), { once: true });
      xhr.send(form);
      if (signal?.aborted) xhr.abort();
    });
  },

  /** Soft-delete a document (CSR). */
  async deleteDocument(idOrControlNo: string, docId: string): Promise<void> {
    await apiClient.delete(
      `/claims/${encodeURIComponent(idOrControlNo)}/documents/${encodeURIComponent(docId)}`,
    );
  },

  /**
   * Download a document. The BE serves it @RawResponse (binary, inline
   * disposition) so the JSON apiClient can't be used — mirror
   * downloadWorkOrderPdf: fetch the blob with credentials, then trigger a
   * save via an anchor click.
   */
  async downloadDocument(idOrControlNo: string, docId: string, filename: string): Promise<void> {
    const url = `${env.API_BASE_URL}/claims/${encodeURIComponent(idOrControlNo)}/documents/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      credentials: 'include',
      headers:     { 'ngrok-skip-browser-warning': 'true' },
    });
    if (!res.ok) {
      throw new Error(`Failed to download ${filename}: ${res.status} ${res.statusText}`);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href     = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  },
};

// ── Claim document types (Sprint 3.12) ──────────────────────────────────────

export const CLAIM_DOCUMENT_KINDS = [
  'CALIBRATION_REPORT',
  // The SHOP'S OWN INVOICE — historical name. The Documents checklist labels this
  // "Shop invoice", marks it required, and it is what satisfies the audit gate.
  'INVOICE_ANNEXURE',
  // Over-tolerance proof for a shop-invoice reconciliation (short-pay/audit).
  'SHOP_INVOICE_PROOF',
  'PHOTO',
  'OTHER',
] as const;
export type ClaimDocumentKind = (typeof CLAIM_DOCUMENT_KINDS)[number];

export interface ClaimDocument {
  id:         string;
  name:       string;
  /** One of CLAIM_DOCUMENT_KINDS; widened to string for forward-compat with
   *  any future kinds the BE might add (renders as "Other"). */
  kind:       ClaimDocumentKind | string;
  mimeType:   string | null;
  sizeBytes:  number;
  uploadedAt: string;
  /** Staff member who uploaded it (CSR/workshop). Null for legacy customer-
   *  portal uploads with no actor. Display name only — no PII. */
  uploadedBy: { id: string; name: string } | null;
}

export interface GenerateInvoiceInput {
  /** Manual single-rate override. Omit for automatic customer-province
   *  resolution (HST/GST/QST etc.). */
  taxPercent?:   number;
  shopAdminFee?: number;
  /** Override the claim's stored deductible. */
  deductible?:   number;
  invoiceNumber?: string;
  /** ISO date string; defaults to now on the BE. */
  invoiceDate?:  string;
}

export interface GeneratedInvoice {
  id:            string;
  invoiceNumber: string;
  invoiceDate:   string | null;
  shopAmount:    number;
  preTaxAmount:  number;
  /** Effective combined rate (e.g. 13 for ON, 14.975 for QC). */
  taxPercent:    number;
  taxAmount:     number;
  shopAdminFee:  number;
  shopAdminTax:  number;
  deductible:    number;
  totalSum:      number;
  variance:      number;
  taxBreakdown:  ComputedTaxComponent[];
  batchNo:       string | null;
  exportedAt:    string | null;
}

/** Payload for recordShopInvoice — mirrors the BE RecordShopInvoiceDto.
 *  adminFee/adminFeeTax/deductible are SIGNED (deductions carry a negative);
 *  variance = shopTotal − systemTotal (can be negative = short pay). */
export interface RecordShopInvoiceInput {
  shopInvoiceNumber?: string;
  shopInvoiceDate?:   string;
  shopAmount:         number;
  /** One tax % per system tax component, in the panel's display order. */
  taxPcts:            number[];
  adminFee:           number;
  adminFeeTax:        number;
  deductible:         number;
  shopTotal:          number;
  systemTotal:        number;
  variance:           number;
  overTolerance:      boolean;
  reason?:            string;
  note?:              string;
  proofDocumentId?:   string;
}

export interface ShopInvoiceRecord {
  id:              string;
  claimId:         string;
  shopTotal:       number;
  systemTotal:     number;
  variance:        number;
  overTolerance:   boolean;
  reason:          string | null;
  proofDocumentId: string | null;
}

/** What auditInvoice / unauditInvoice return. `auditedAt` is null after an
 *  un-audit, which is what lets the caller update state from the response
 *  rather than guessing the new value from which endpoint it called. */
export interface AuditResult {
  claimId:         string;
  controlNo:       string;
  auditedAt:       string | null;
  auditedByEmail?: string | null;
  /**
   * The invoice the audit ISSUED. Optional because unauditInvoice returns the same
   * shape without one — and because a client on an older build must not break.
   * Present on audit since 2026-08-08, when the manual Generate button was removed
   * and the invoice became the audit's output rather than its precondition.
   */
  invoiceId?:      string;
  invoiceNumber?:  string;
  invoiceTotal?:   number;
}

// ── Sprint 3 types ─────────────────────────────────────────────────────────

/** @deprecated Use NagsPrefix[] from getNagsPrefixes — categories are vehicle-specific, not a fixed enum. */
export type NagsCategoryCode = 'FB' | 'FD' | 'FQ' | 'FW';

/** A NAGS prefix code + human label for one tab in AddNagsModal. */
export interface NagsPrefix {
  /** 2-char code, e.g. "FW" (Foreign Windshield) or "DW" (Domestic Windshield-grouped). */
  code:  string;
  /** Human-readable description from NAGS_PREFIX.DSC. */
  label: string;
}
export type AccessoryKind    = 'ADHESIVE' | 'MOULDING' | 'HARDWARE';
export type GlassCategory    =
  | 'DOMESTIC_WINDSHIELD'
  | 'FOREIGN_WINDSHIELD'
  | 'DOMESTIC_TEMPERED'
  | 'FOREIGN_TEMPERED'
  | 'NONE';

export interface NagsPartRow {
  /** NAGS_GLASS_ID is NVarChar(7) — e.g. "FW04260". Not numeric. */
  nagsGlassId:   string | null;
  partNumber:    string | null;
  prefixCd:      string | null;
  description:   string | null;
  glassColor:    string | null;
  /** Comma-separated OEM SKUs from NAGS_OEM_GLASS_XREF (e.g.
   *  "73111-TBA-A01") — rendered as the OEM Cross column for CSR↔insurer
   *  communication. Null when the catalog has no cross-reference. */
  oemCross:      string | null;
  labourHours:   number | null;
  listPrice:     number | null;
  shopPrice:     number | null;
  carrierPrice:  number | null;
  glassCategory: GlassCategory;
}

/** A priced OEM glass row (separate OEM catalog). Mirrors NagsPartRow's
 *  columns so the OEM source tab can reuse the same table, plus a
 *  `manufacturer` column (OEM-only) and `oemGlassId`. No `oemCross` — the
 *  part itself IS the OEM part. `listPrice` is often null (no OEM dealer
 *  price in NAGS); the CSR enters the price on add when so. */
export interface OemPartRow {
  oemGlassId:    string | null;
  nagsGlassId:   string | null;
  partNumber:    string | null;
  manufacturer:  string | null;
  prefixCd:      string | null;
  description:   string | null;
  glassColor:    string | null;
  labourHours:   number | null;
  listPrice:     number | null;
  shopPrice:     number | null;
  carrierPrice:  number | null;
  glassCategory: GlassCategory;
}

export interface NagsAccessoryRow {
  /** NAGS_HW_ID — NVarChar(9) string like "HAH000004" / "GGG DW2194 BTM".
   *  Surfaces as the Part Number column in AccessoryWizard. Was incorrectly
   *  typed as `number | null` in Sprint 3.5 even though the wire shape is a
   *  string — fixed in Sprint 3.6. */
  nagsHwId:        string | null;
  /** Composed server-side as "(HW_TYPE.DSC) QUAL_TEXT" — e.g.
   *  "(Adhesive) Urethane, Dam, Primer" / "(Moulding) Side, Kit". Falls
   *  back to "(HW_TYPE.DSC)" when the part has no qualifier rows. */
  description:     string | null;
  hwTypeCd:        string | null;
  defaultQuantity: number;
  placementSeq:    number | null;
  callout:         string | null;
  /** Comma-separated manufacturer names from NAGS_MF_HW_XREF (Sprint 3.5).
   *  Adhesives often null when catalog has no MF xref. */
  manufacturer:    string | null;
  /** True when this hardware has linked notes; FE shows "See notes" link
   *  that lazy-loads via /hardware/notes on click. */
  hasNotes:        boolean;
  /** Suggested per-unit price from the NAGS catalog (NAGS_HW_PRC). The wizard
   *  pre-fills it for moulding/hardware so the CSR isn't asked to price parts
   *  they don't handle (still overridable). Null when the catalog has no price
   *  for the part → CSR keys it in. Adhesive ignores this (rule-priced). */
  price:           number | null;
}

export interface AddPartInput {
  /** Required for every line type EXCEPT REPAIR — for repairs the backend
   *  defaults it to the computed WR/CR code, so the picker omits it. */
  partNumber?:     string;
  description?:    string;
  quantity?:       number;
  taxable?:        boolean;
  listPrice?:      number;
  shopPrice?:      number;
  carrierPrice?:   number;
  nagsPartId?:     string;
  lineType?:       'GLASS' | 'ADHESIVE' | 'MOULDING' | 'HARDWARE' | 'RAIN_SENSOR' | 'GEL_PAD' | 'RAIN_PAD' | 'CLIP' | 'CALIBRATION' | 'REPAIR' | 'BUY_BACK' | 'REBATE' | 'OTHER';
  linkedToPartId?: string;
  glassCategory?:  GlassCategory;
  prefixCd?:       string;
  /** True for OEM glass — backend prices it from the rule OEM bucket
   *  (NAGS list / list±5% per carrier) instead of the aftermarket discounts.
   *  Set by the OEM picker tab; aftermarket NAGS glass omits it (false). */
  isOem?:          boolean;
  labourHours?:    number;
  kitSize?:        number;
  // ── Repair line (lineType='REPAIR') ──────────────────────────────────────
  // One POST per chip/crack. Price is server-driven: chips by SEQUENCE
  // (WR-1/2/3, computed backend-side), cracks by LENGTH band (repairTier →
  // CR-1/2/3). Send NO price and NO partNumber for repairs.
  repairType?:     'CHIP' | 'CRACK';
  /** CRACK only: crack length band 1/2/3 → CR-1/2/3. Ignored for chips. */
  repairTier?:     number;
  /** Recorded label only (chip type e.g. "Bullseye", or crack length label). */
  repairSizeCode?: string;
  /** Recorded only — does NOT gate repair vs replace. */
  lineOfVision?:   boolean;
  /** Recorded windshield location point(s), e.g. ["CENTER_TOP"]. Does not price. */
  damageZones?:    string[];
}

export interface PricingPreviewLine {
  id:             string;
  partNumber:     string;
  description:    string | null;
  lineType:       string;
  quantity:       number;
  linkedToPartId: string | null;
  glassCategory:  string;
  listPrice:      number;
  shopPrice:      number;
  carrierPrice:   number;
  taxable:        boolean;
}

export interface PricingPreviewLabour {
  id:     string;
  label:  string;
  amount: number;
}

export interface PricingPreviewSubtotals {
  glass:       number;
  adhesive:    number;
  moulding:    number;
  hardware:    number;
  calibration: number;
  labour:      number;
  repair:      number;
  credit:      number;
  materials:   number;
  labor:       number;
}

export interface ComputedTaxComponent {
  name:   string;
  rate:   number;
  base:   'PRE_TAX' | 'PRE_TAX_PLUS_GST';
  amount: number;
}

export interface PricingPreview {
  rule: {
    id:                string;
    version:           number;
    name:              string;
    /** Live calibration flats — AddCalibrationModal reads these instead of
     *  hardcoding §10 fixture values. Different per shop. */
    calibration:       { static: number; dynamic: number; double: number };
    glassLaborRate:    number;
    defaultHourlyRate: number;
    /** Kit-flat lookup table — AccessoryWizard's adhesive kit-size Select
     *  populates from these keys. */
    kitFlatByHours:    Record<string, number>;
  };
  lines:        PricingPreviewLine[];
  labour:       PricingPreviewLabour[];
  subtotals:    PricingPreviewSubtotals;
  preTaxAmount: number;
  /** Claim-level admin fee resolved from the pricing rule. Already folded INTO
   *  preTaxAmount (so the buckets + this = Subtotal). 0 when the rule has none.
   *  Surfaced so the UI can label it instead of hiding it inside the subtotal. */
  adminFee:     number;
  adminFeeKind: 'REPLACE' | 'REPAIR' | 'NONE';
  /** Tax on the admin fee — GST only (5%), a separate line from `tax` (which is
   *  the province tax on parts/labour). Mirrors the prod invoice's "Shop Admin
   *  Fee Tax". May be absent from an older backend → treat as 0. */
  adminFeeTax?: number;
  tax:          { components: ComputedTaxComponent[]; total: number };
  total:        number;
  deductible:   number;
  /** Deductible actually applied — capped at the total. When the deductible
   *  exceeds the repair cost the excess is ignored (Julie 2026-07-10); this is
   *  what the "Less deductible" line shows so it reconciles with totalDue. */
  appliedDeductible:     number;
  /** True when the deductible exceeds the repair cost → the claim does not
   *  proceed through insurance (customer pays out of pocket, no credit). The UI
   *  floors amount due to $0 and shows a warning. */
  deductibleExceedsCost: boolean;
  totalDue:     number;
}

/** Block keys accepted by `recordBlockCopyAudit`. Mirrors the BE enum. */
export const BLOCK_COPY_KEYS = ['insurer', 'shop', 'customer', 'vehicle', 'notes'] as const;
export type BlockCopyKey = (typeof BLOCK_COPY_KEYS)[number];
