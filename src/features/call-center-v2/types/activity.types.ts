/**
 * v2 dashboard right-rail "Recent activity" event types.
 * Mirrors the activity timeline shown in the Dashboard v2 handoff mock.
 */

export type ActivityKind =
  | 'message_from_workshop'
  | 'message_from_customer'
  | 'sla_approaching'
  | 'sla_breached'
  | 'invoice_received'
  | 'invoice_exported'
  | 'quote_authorised'
  | 'quote_accepted_converted'
  | 'quote_declined';

export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  refId: string; // Q-YYYY-NNN or WC-YYYY-NNN
  message: string; // human label, may contain $ amounts
  occurredAt: string; // ISO timestamp
  amountCAD?: number;
}

export interface WorkshopStat {
  id: string;
  name: string;
  initials: string; // for the colored avatar tile
  slaPct: number;
  yourClaimsCount: number;
  avgResponseHours: number;
}
