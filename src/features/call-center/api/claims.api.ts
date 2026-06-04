import { apiClient } from '../../../api/apiClient';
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
  parts: Array<{
    id: string; partNumber: string; description: string | null;
    quantity: number; taxable: boolean;
    listPrice: string; shopPrice: string; carrierPrice: string;
    nagsPartId: string | null;
  }>;
  labour: Array<{ id: string; label: string; amount: string }>;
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
    workshopName: '',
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
      partNumber:   p.partNumber,
      description:  p.description ?? '',
      taxable:      p.taxable,
      listPrice:    Number(p.listPrice),
      shopPrice:    Number(p.shopPrice),
      carrierPrice: Number(p.carrierPrice),
    })),
    labour: (be.labour ?? []).map((l) => ({
      label:  l.label,
      amount: Number(l.amount),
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
  };
}

export const claimsApi = {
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

  async update(idOrControlNo: string, input: Partial<CreateClaimInput>): Promise<ClaimDetail> {
    const env = await apiClient.patch<Envelope<BeClaimDetail>>(`/claims/${idOrControlNo}`, input);
    return adaptClaimDetail(env.data);
  },

  async getAuditLog(idOrControlNo: string): Promise<AuditLogRow[]> {
    const env = await apiClient.get<Envelope<{ items: AuditLogRow[] }>>(
      `/claims/${idOrControlNo}/audit-log`,
    );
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
};

/** Block keys accepted by `recordBlockCopyAudit`. Mirrors the BE enum. */
export const BLOCK_COPY_KEYS = ['insurer', 'shop', 'customer', 'vehicle', 'notes'] as const;
export type BlockCopyKey = (typeof BLOCK_COPY_KEYS)[number];
