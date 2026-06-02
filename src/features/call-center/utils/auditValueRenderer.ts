import { formatCurrency, formatDate, formatYesNo } from '../../../utils/format';
import type { AuditChanges, FromToPair } from '../types/audit-log.types';

// ─────────────────────────────────────────────────────────────────────────────
// Field metadata
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Explicit label overrides for fields whose camelCase humanisation would look
 * wrong (acronyms, abbreviations, unit suffixes). Add new entries here when a
 * new auditable field is introduced on the BE.
 */
const FIELD_LABELS: Record<string, string> = {
  vehicleVin:          'Vehicle VIN',
  vehicleOdometerKm:   'Vehicle Odometer (km)',
  vehicleLicensePlate: 'Vehicle License Plate',
  windshieldOnPolicy:  'Windshield On Policy',
  controlNo:           'Control Number',
  policyNumber:        'Policy Number',
  claimNumber:         'Claim Number',
  causeOfClaim:        'Cause Of Claim',
  externalNote:        'External Note',
  internalNotes:       'Internal Notes',
  provinceState:       'Province / State',
  driverLicense:       'Driver License',
  streetAddress:       'Street Address',
  postalCode:          'Postal Code',
  replacementCost:     'Replacement Cost',
};

const CURRENCY_FIELDS = new Set([
  'deductible', 'shopAmount', 'preTaxAmount', 'taxAmount',
  'shopAdminFee', 'shopAdminTax', 'totalSum', 'variance',
]);

const DATE_FIELDS = new Set([
  'effectiveDate', 'expiryDate', 'lossDate', 'invoiceDate',
]);

const YES_NO_FIELDS = new Set([
  'replacementCost', 'windshieldOnPolicy', 'taxable',
]);

/** Numbers shown with thousands separators (odometer, large counts). */
const LOCALE_NUMBER_FIELDS = new Set([
  'vehicleOdometerKm',
]);

/** Numbers shown raw without thousands separators (years, percentages). */
const RAW_NUMBER_FIELDS = new Set([
  'vehicleYear', 'taxPercent',
]);

const TRUNCATE_TO        = 60;
const TRUNCATE_FROM_TO   = 40;
const EM_DASH            = '—';

// ─────────────────────────────────────────────────────────────────────────────
// Label humanisation
// ─────────────────────────────────────────────────────────────────────────────

function humanizeCamelCase(s: string): string {
  // 'vehicleBodyStyle' → 'Vehicle Body Style'
  return s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
}

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? humanizeCamelCase(field);
}

// ─────────────────────────────────────────────────────────────────────────────
// Value formatting
// ─────────────────────────────────────────────────────────────────────────────

function isEmpty(v: unknown): boolean {
  // Strict checks — `false` and `0` MUST NOT count as empty.
  return v === null || v === undefined || v === '';
}

function toNumberLike(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Format a single value for display, applying field-specific rules. Returns
 * the em-dash `—` for nulls/empties (this is intentional — the renderer needs
 * SOMETHING to show in the `from` slot when a field was previously unset).
 */
export function formatFieldValue(field: string, value: unknown): string {
  if (isEmpty(value)) return EM_DASH;

  if (YES_NO_FIELDS.has(field)) {
    if (typeof value === 'boolean')               return formatYesNo(value);
    if (value === 'YES' || value === 'true')      return 'Yes';
    if (value === 'NO'  || value === 'false')     return 'No';
    return String(value);
  }

  if (CURRENCY_FIELDS.has(field)) {
    const n = toNumberLike(value);
    return n !== null ? formatCurrency(n) : String(value);
  }

  if (DATE_FIELDS.has(field)) {
    if (typeof value === 'string') return formatDate(value);
    if (value instanceof Date)     return formatDate(value.toISOString());
    return String(value);
  }

  if (LOCALE_NUMBER_FIELDS.has(field)) {
    const n = toNumberLike(value);
    return n !== null ? n.toLocaleString('en-US') : String(value);
  }

  if (RAW_NUMBER_FIELDS.has(field)) {
    const n = toNumberLike(value);
    return n !== null ? String(n) : String(value);
  }

  // Default — coerce to string. Note: email/phone deliberately render raw
  // (no maskEmail/maskPhone) per user direction — audit log is the
  // "ground truth" view; masking would defeat its purpose.
  return String(value);
}

function truncate(s: string, max: number): { display: string; full: string; truncated: boolean } {
  if (s.length <= max) return { display: s, full: s, truncated: false };
  return { display: s.slice(0, max - 1) + '…', full: s, truncated: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Runtime guards (Shape B / Shape C / Shape D discrimination)
// ─────────────────────────────────────────────────────────────────────────────

export function isFromToPair(v: unknown): v is FromToPair {
  return (
    typeof v === 'object' && v !== null &&
    'from' in v && 'to' in v &&
    Object.keys(v as Record<string, unknown>).length === 2
  );
}

export function isPerFieldDiff(v: unknown): v is Record<string, FromToPair> {
  if (typeof v !== 'object' || v === null) return false;
  if (isFromToPair(v)) return false; // Shape B disguised as Shape C
  const values = Object.values(v as Record<string, unknown>);
  if (values.length === 0) return false;
  return values.every(isFromToPair);
}

// ─────────────────────────────────────────────────────────────────────────────
// getChangeLines — the public renderer API
// ─────────────────────────────────────────────────────────────────────────────

export interface ChangeLine {
  /** Raw field name (unique key for React) */
  field:        string;
  /** Humanised label, e.g. 'Vehicle VIN' */
  label:        string;
  /** Truncated formatted "to" value, e.g. '$500.00' */
  toDisplay:    string;
  /** Full untruncated "to" value — used as `title` tooltip when truncated */
  toFull:       string;
  /** True if `toDisplay` was truncated */
  toTruncated:  boolean;
  /** Truncated formatted "from" value; absent for Shape D (no prior state) */
  fromDisplay?: string;
  /** Full untruncated "from" value */
  fromFull?:    string;
  /** True if `fromDisplay` was truncated */
  fromTruncated?: boolean;
}

/**
 * Given an audit row's `action` and `changes`, produce a list of lines to
 * render under the row title. Returns an empty array when nothing should be
 * rendered (Shape A null, or Shape B `*.status_changed` whose title already
 * shows the diff).
 *
 * - Shape A (null/undefined): []
 * - Shape B (`{from, to}` on `*.status_changed`): [] — title carries it
 * - Shape C (per-field diff): one line per field, with both `to` and `from`
 * - Shape D (arbitrary record): one line per key with `to` only
 * - String fallback (malformed JSON from BE): one raw line
 */
export function getChangeLines(action: string, changes: AuditChanges): ChangeLine[] {
  if (changes === null || changes === undefined) return [];

  // Shape B on status-change actions — title already encodes the diff.
  if (action.endsWith('.status_changed')) return [];

  // Raw string fallback (parseAuditChanges hit malformed JSON on BE).
  if (typeof changes === 'string') {
    const truncated = truncate(changes, 200);
    return [{
      field:       '(raw)',
      label:       'Raw',
      toDisplay:   truncated.display,
      toFull:      truncated.full,
      toTruncated: truncated.truncated,
    }];
  }

  if (typeof changes !== 'object') return [];

  // Shape C — per-field diff.
  if (isPerFieldDiff(changes)) {
    return Object.entries(changes).map(([field, pair]) => {
      const toRaw   = formatFieldValue(field, pair.to);
      const fromRaw = formatFieldValue(field, pair.from);
      const to      = truncate(toRaw,   TRUNCATE_TO);
      const from    = truncate(fromRaw, TRUNCATE_FROM_TO);
      return {
        field,
        label:         fieldLabel(field),
        toDisplay:     to.display,
        toFull:        to.full,
        toTruncated:   to.truncated,
        fromDisplay:   from.display,
        fromFull:      from.full,
        fromTruncated: from.truncated,
      };
    });
  }

  // Shape D — arbitrary record. Skip Shape B remnant (`{from, to}` shape on
  // a non-status action would be unusual; render generically).
  if (isFromToPair(changes)) {
    const toRaw = formatFieldValue('(value)', changes.to);
    const to    = truncate(toRaw, TRUNCATE_TO);
    return [{
      field:       '(from-to)',
      label:       'Change',
      toDisplay:   to.display,
      toFull:      to.full,
      toTruncated: to.truncated,
      fromDisplay: (() => truncate(formatFieldValue('(value)', changes.from), TRUNCATE_FROM_TO))().display,
      fromFull:    formatFieldValue('(value)', changes.from),
      fromTruncated: false,
    }];
  }

  return Object.entries(changes).map(([field, value]) => {
    const toRaw = formatFieldValue(field, value);
    const to    = truncate(toRaw, TRUNCATE_TO);
    return {
      field,
      label:       fieldLabel(field),
      toDisplay:   to.display,
      toFull:      to.full,
      toTruncated: to.truncated,
    };
  });
}
