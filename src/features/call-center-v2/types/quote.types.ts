/**
 * v2 Quote domain types.
 *
 * Schema sourced from docs/handoff/call-center-v2/README.md §State Management.
 * Backend Quote entity does not exist yet (Sprint 2 work). Frontend uses these
 * types against mock data until POST /quotes/* lands on simca-core.
 */

export type QuoteSource = 'csr' | 'workshop' | 'customer';

export type QuoteStatus =
  | 'draft'
  | 'pending_csr_review' // workshop submitted, awaiting CSR approval (Mode 2)
  | 'pending_csr_validation' // customer self-serve, awaiting CSR NAGS+pricing+policy (Mode 3)
  | 'with_insurer'
  | 'authorised'
  | 'with_customer'
  | 'accepted'
  | 'declined'
  | 'expired';

export type StuckOnActor =
  | 'csr_action_required' // blue — CSR can act now (Draft, Authorised needs Send to customer)
  | 'awaiting_insurer' // amber — chase external insurer
  | 'awaiting_customer' // violet — chase customer
  | 'awaiting_workshop' // green — chase workshop (Pending CSR review)
  | 'ready_to_convert' // green — Accepted, click Convert to claim
  | 'closed'; // grey — terminal state

export interface QuoteSummary {
  id: string; // Q-YYYY-NNN
  source: QuoteSource;
  status: QuoteStatus;
  customerName: string;
  customerPhone: string;
  vehicleLabel: string; // e.g. "2024 Toyota Camry"
  vehicleVinTail: string; // last 7 of VIN
  vehiclePlate: string;
  damageBrief: string; // e.g. "Windshield + ADAS calibration"
  insurer: string;
  policyNumber: string;
  stuckOn: StuckOnActor;
  stuckOnAgeMinutes: number; // age in current state
  stuckOnNextAction: string; // human label e.g. "Chase insurer", "Send to customer"
  valueCAD: number;
  createdAt: string; // ISO
  expiresAt?: string; // ISO — for With customer / Authorised states
  assignedCsrId: string | null;
}

export interface QuotePipelineStats {
  allOpen: { count: number; valueCAD: number };
  draft: { count: number; valueCAD: number; conversionPct: number };
  withInsurer: { count: number; valueCAD: number; conversionPct: number };
  withCustomer: { count: number; valueCAD: number; conversionPct: number };
  acceptedToday: { count: number; valueCAD: number; conversionPct: number };
}

export interface CsrDashboardStats {
  myOpenClaims: number;
  myOpenClaimsDueToday: number;
  mySlaPct: number;
  mySlaWowDelta: number; // week-over-week
  myAvgResponseH: number;
  myAvgResponseDeltaH: number; // negative = faster
  closedToday: number;
  closedTodayDeltaVsAvg: number;
  pendingQuotesValueCAD: number;
  pendingQuotesAwaitingInsurer: number;
  pendingQuotesAwaitingCustomer: number;
}

export type QueueTab =
  | 'at_risk'
  | 'open_quotes'
  | 'awaiting_insurer'
  | 'awaiting_customer'
  | 'awaiting_workshop'
  | 'recently_updated';
