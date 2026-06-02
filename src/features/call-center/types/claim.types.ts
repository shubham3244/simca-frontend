export type ClaimStatus =
  | 'OPEN'
  | 'IN_PROCESS'
  | 'INVOICED'
  | 'EXPORTED'
  | 'CANCELLED'
  | 'CREDITED'
  | 'CREDITED_EXPORTED';

export interface ClaimSummary {
  controlNo: string;
  carrier: string;
  shopName: string;
  customerFirstName: string;
  customerLastName: string;
  phone: string;
  status: ClaimStatus;
  unreadMessages?: number;

  // Additive fields used by the Existing Client Search results table.
  // Optional so the existing Claims Management list (which doesn't display
  // them) keeps compiling without changes.
  id?:           string;
  postalCode?:   string;
  vehicleYear?:  number | null;
  vehicleMake?:  string | null;
  vehicleModel?: string | null;
  createdAt?:    string;
}
