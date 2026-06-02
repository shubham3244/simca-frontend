/**
 * Shape returned by GET /v1/claims/:idOrRef/audit-log, per
 * simca-core/src/claims/claims.service.ts::auditLog().
 *
 * `title` is already human-readable on the BE (e.g. "Part XYZ added to
 * WC-2026-AB12"); the FE renders it verbatim. `actor.name` is the
 * user-facing label — note the BE does NOT yet join User.email; email
 * surfacing is a planned follow-up.
 */

export interface AuditLogActor {
  kind:   string;                // 'AGENT' | 'WORKSHOP' | 'SYSTEM' | 'CUSTOMER' | 'INSURER'
  userId: string | null;
  name:   string | null;         // Joined from User.name (or explicit override)
  email:  string | null;         // Joined from User.email — unique identifier of the actor
}

/**
 * Two shapes occur in practice:
 *  - Per-field diff: `{ fieldName: { from, to } }` — used by claim.updated /
 *    customer.updated rows.
 *  - Simple diff: `{ from, to }` — used by claim.status_changed (the title
 *    already shows this, so the modal doesn't re-render it).
 *  - Other actions (claim.created, claim.part_added, …) currently have null.
 */
export interface FromToPair {
  from: unknown;
  to:   unknown;
}

export type AuditChanges =
  | Record<string, FromToPair>     // per-field diff
  | FromToPair                     // single from/to (e.g. status_changed)
  | Record<string, unknown>        // arbitrary metadata (e.g. block-copy lists)
  | string                         // raw string fallback if BE returned malformed JSON
  | null
  | undefined;

export interface AuditLogRow {
  id:         string;
  timestamp:  string;      // ISO-8601
  action:     string;      // e.g. 'claim.created', 'claim.status_changed'
  title:      string;      // human-readable change line
  entityType: string;      // 'Claim' | 'Part' | 'LabourLine' | ...
  entityId:   string;
  actor:      AuditLogActor;
  changes:    AuditChanges;
  traceId:    string | null;
}
