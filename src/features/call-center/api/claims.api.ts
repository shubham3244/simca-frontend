import { apiClient } from '../../../api/apiClient';
import type { ClaimSummary } from '../types/claim.types';
import type { ClaimDetail } from '../types/claim-detail.types';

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
  page?:   number;
  limit?:  number;
  status?: string;
  q?:      string;
}

function buildQuery(params: ListClaimsParams): string {
  const usp = new URLSearchParams();
  if (params.page   != null) usp.set('page',   String(params.page));
  if (params.limit  != null) usp.set('limit',  String(params.limit));
  if (params.status)         usp.set('status', params.status);
  if (params.q)              usp.set('q',      params.q);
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
      firstName:     be.customer.firstName,
      lastName:      be.customer.lastName,
      address:       be.customer.streetAddress ?? '',
      city:          be.customer.city          ?? '',
      provinceState: be.customer.provinceState ?? '',
      postalCode:    be.customer.postalCode    ?? '',
      email:         be.customer.email ?? '',
      phone:         be.customer.phone ?? '',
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
};
