/**
 * Action-string → category metadata for the Claim Logs timeline.
 *
 * The BE emits ~43 distinct action strings across 8 services (Sprint 3.11
 * research). This map sorts them into 6 user-visible categories that
 * drive the filter chips, the per-row action badge, and the icon shown
 * to the left of each entry.
 *
 * Categories are derived empirically from real audit-write call sites in
 * simca-core/src — not aspirational. Adding a new BE action that doesn't
 * match any prefix here lands silently in `other` with the gear icon,
 * which is honest about the gap until someone updates this file.
 */

export type AuditCategory =
  | 'edits'        // claim fields, status, creation, abort, delete, customer fields, blocks-copied
  | 'parts'        // GLASS/ADHESIVE/MOULDING/HARDWARE/CALIBRATION/labour add/update/remove
  | 'invoice'      // invoice + work_order lifecycle
  | 'comms'        // chat messages, work-order sends, document uploads
  | 'insurer'      // insurer review actions
  | 'other';       // user.password_reset, unknown future actions

/** Visual identity for a category. Hex tones map to the existing
 *  Tailwind palette in use across the portal — no new tokens introduced. */
export interface CategoryStyle {
  label:    string;        // user-facing chip text
  tone:     ChipTone;       // background + foreground palette
  iconKey:  CategoryIconKey;
}

export type ChipTone = 'blue' | 'purple' | 'green' | 'indigo' | 'amber' | 'gray';
export type CategoryIconKey =
  | 'pencil'  | 'wrench' | 'receipt' | 'mail' | 'shield' | 'gear';

export const CATEGORY_STYLE: Record<AuditCategory, CategoryStyle> = {
  edits:   { label: 'Claim edits', tone: 'blue',   iconKey: 'pencil'  },
  parts:   { label: 'Parts & labour', tone: 'purple', iconKey: 'wrench'  },
  invoice: { label: 'Invoice & WO', tone: 'green',  iconKey: 'receipt' },
  comms:   { label: 'Communications', tone: 'indigo', iconKey: 'mail'    },
  insurer: { label: 'Insurer', tone: 'amber',  iconKey: 'shield'  },
  other:   { label: 'System', tone: 'gray',   iconKey: 'gear'    },
};

/**
 * Resolve an action string to its category. Order matters — we check
 * the more specific prefixes BEFORE the generic ones (e.g. labour_added
 * before any generic claim.* fallback would catch it). Unknown actions
 * fall through to `other`.
 */
export function categoryOf(action: string | null | undefined): AuditCategory {
  if (!action) return 'other';
  const a = action.toLowerCase();

  // PARTS — every lineType variant + labour (labour rolls under "parts &
  // labour" because workshop sees them as one logical group on the
  // Parts & Invoice tab).
  if (
    a.startsWith('claim.glass_')      ||
    a.startsWith('claim.adhesive_')   ||
    a.startsWith('claim.moulding_')   ||
    a.startsWith('claim.hardware_')   ||
    a.startsWith('claim.rain_sensor_')||
    a.startsWith('claim.gel_pad_')    ||
    a.startsWith('claim.rain_pad_')   ||
    a.startsWith('claim.clip_')       ||
    a.startsWith('claim.calibration_')||
    a.startsWith('claim.repair_')     ||
    a.startsWith('claim.buy_back_')   ||
    a.startsWith('claim.rebate_')     ||
    a.startsWith('claim.part_')       ||
    a === 'claim.parts_repriced'      ||  // carrier-change re-price
    a.startsWith('claim.labour_')
  ) return 'parts';

  // INVOICE & WORK ORDER — invoice.* + work_order.* + the chat-style
  // "work_order_sent_*" actions which are about the WO going out
  // (rendered as Comms below, NOT here, because they document
  // outbound communication rather than WO state).
  if (a.startsWith('invoice.') || a.startsWith('work_order.')) return 'invoice';

  // COMMS — chat, document uploads/removals, outbound work-order sends.
  if (
    a === 'claim.message_sent'        ||
    a === 'claim.document_uploaded'   ||
    a === 'claim.document_removed'    ||
    a.startsWith('claim.work_order_sent_')
  ) return 'comms';

  // INSURER — every insurer.* action.
  if (a.startsWith('insurer.')) return 'insurer';

  // EDITS — claim lifecycle + field updates + customer + block copies.
  if (
    a === 'claim.created'             ||
    a === 'claim.updated'             ||
    a === 'claim.status_changed'      ||
    a === 'claim.carrier_changed_after_wo' || // carrier edited after WO sent
    a === 'claim.csr_audit_requested' ||
    a === 'claim.csr_audit_approved'  ||
    a === 'claim.deleted'             ||
    a === 'claim.aborted'             ||
    a === 'claim.blocks_copied'       ||
    a === 'customer.updated'
  ) return 'edits';

  // Unknown / system-level (user.password_reset and any future actions
  // we forgot to catalog).
  return 'other';
}

/** Convenience accessor — returns category style metadata for an action. */
export function styleOf(action: string | null | undefined): CategoryStyle {
  return CATEGORY_STYLE[categoryOf(action)];
}

/** Ordered list of categories for filter chips. Same order in the FE
 *  matches the order users mentally scan (edits → parts → money → comms
 *  → insurer → system). */
export const CATEGORY_ORDER: ReadonlyArray<AuditCategory> = [
  'edits', 'parts', 'invoice', 'comms', 'insurer', 'other',
];
