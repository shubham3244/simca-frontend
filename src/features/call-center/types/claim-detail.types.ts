import type { ClaimStatus } from './claim.types';

export type ClaimSource = 'CSR' | 'CUSTOMER' | 'WORKSHOP' | 'API';

export interface CustomerInfo {
  id?: string;
  firstName: string;
  lastName: string;
  address: string;
  city: string;
  provinceState: string;
  postalCode: string;
  email: string;
  phone: string;
  /** ISO-3166-1 alpha-2 (CA / US / AU). Empty string when not set on legacy rows. */
  country: string;
}

export interface VehicleInfo {
  year: number;
  make: string;
  model: string;
  bodyStyle: string;
  vin: string;
  licensePlate: string;
  odometerKm: number;
}

export interface WorkOrderNotes {
  externalNote: string;
  internalNotes: string;
}

export interface ConfidenceScoreInfo {
  percent: number;
  description: string;
}

export type RecommendedPartStatus = 'recommended' | 'alternative';

export interface RecommendedPart {
  partNumber: string;
  name: string;
  matchConfidencePercent: number;
  status: RecommendedPartStatus;
}

export interface ClaimPart {
  /** Always present from BE — used as React key and as linkedToPartId source
   *  when the AccessoryWizard attaches accessories to a parent glass row. */
  id:           string;
  partNumber:   string;
  description:  string;
  /** From BE; defaults to 1 for non-batched glass adds. */
  quantity:     number;
  taxable:      boolean;
  listPrice:    number;
  shopPrice:    number;
  carrierPrice: number;
  /** Optional NAGS cross-ref (e.g. 'FW04260GTNN'). Null for custom parts. */
  nagsPartId:   string | null;
  /** Part.lineType discriminator (GLASS / ADHESIVE / MOULDING / HARDWARE /
   *  CALIBRATION / OTHER). Sprint 3.10 — the BE always projects this on the
   *  claim-detail wire shape; declared optional here for forward-compat
   *  with payloads served from a pre-Sprint-3.10 cache. Today consumed only
   *  by the workshop portal's calibration banner via WorkOrderDetail; the
   *  CSR side declares the field so future CSR-side calibration UX can
   *  read it without an `as any` escape hatch. */
  lineType?:    string;
  /** Parent GLASS line for a wizard-added accessory/calibration (null for the
   *  glass itself + manual/claim-level lines). Drives the cascade-remove warning
   *  in the parts list. */
  linkedToPartId?: string | null;
}

export interface LabourLine {
  id: string;
  label: string;
  amount: number;
  /** Glass line this labour belongs to (null for manual/legacy labour). Glass-
   *  linked auto-labour is read-only (removed via its glass); null-linked labour
   *  can be removed directly. */
  linkedToPartId?: string | null;
}

export interface ShopInvoice {
  invoiceNumber: string;
  invoiceDate: string | null;
  shopAmount: number;
  preTaxAmount: number;
  taxPercent: number;
  taxAmount: number;
  shopAdminFee: number;
  shopAdminTax: number;
  deductible: number;
  totalSum: number;
  variance: number;
}

/** Work Order send-tracking state surfaced on every ClaimDetail load. */
export interface WorkOrderSendState {
  sentByEmail: boolean;
  sentByFax:   boolean;
  sentAt:      string | null;  // ISO timestamp of last email send
  sentToEmail: string | null;
  faxMarkedAt: string | null;  // ISO timestamp of fax-marked moment
}

/** The documents SIMCA produces itself, as opposed to what a CSR uploads. */
export type SystemDocumentKind =
  | 'WORK_ORDER_PDF'
  | 'CARRIER_INVOICE_PDF'
  | 'SHOP_INVOICE_PDF';

export interface SystemDocument {
  id:        string;
  name:      string;
  /** When THIS version was issued — a re-audit or a re-send writes a new one. */
  createdAt: string;
}

export interface ClaimDetail {
  id?: string;
  shopId?: string;
  controlNo: string;
  status: ClaimStatus;
  source: ClaimSource;
  carrier: string;
  workshopName: string;
  /** Locator snapshot: straight-line km customer→shop at the moment of
   *  assignment. Null for legacy/manual assignments (FE hides the badge). */
  shopDistanceKm: number | null;
  claimNumber: string;
  policyNumber: string;
  effectiveDate: string;
  expiryDate: string;
  lossDate: string;
  deductible: number;
  replacementCost: boolean;
  windshieldOnPolicy: boolean;
  causeOfClaim: string;
  description: string;

  customer: CustomerInfo;
  vehicle: VehicleInfo;
  workOrderNotes: WorkOrderNotes;
  confidenceScore: ConfidenceScoreInfo;
  recommendedParts: RecommendedPart[];
  pendingCsrAudit: boolean;

  parts: ClaimPart[];
  labour: LabourLine[];
  totalEstimate: number;
  invoice: ShopInvoice;
  /** Work Order send-tracking state. Optional for backward compat with any
   *  consumer that doesn't render the Send WO panel; absent for legacy
   *  loads before the migration landed. */
  workOrder?: WorkOrderSendState;
  /** The audit freeze. Non-null once a CSR has signed off the shop's invoice
   *  against the system total: the claim's money is locked SERVER-SIDE (every
   *  parts/labour/carrier write returns 409), so the UI padlocks rather than
   *  letting the CSR find out by clicking. `by` is null on audits that predate
   *  the column — those render as a date with no name rather than attributing
   *  a sign-off to someone who may not have made it. */
  audited?: { at: string; by: string | null } | null;
  /**
   * The CURRENT version of each document this system generated for the claim,
   * keyed by kind — WORK_ORDER_PDF, CARRIER_INVOICE_PDF, SHOP_INVOICE_PDF.
   *
   * Carried on the claim rather than fetched with the Documents card, because
   * the icons live in the header and that card is on the other tab: a claim
   * opened on Claim Info would otherwise show no icons at all until the CSR
   * wandered over to Parts & Invoice and back.
   *
   * A kind is ABSENT when there is no such document. Present-but-null would be
   * ambiguous — "there isn't one" reads the same as "we didn't load it".
   */
  systemDocuments?: Partial<Record<SystemDocumentKind, SystemDocument>>;
}
