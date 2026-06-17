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

// Sprint 3.11 — bumped truncation thresholds. The old 60/40 chars meant
// even short notes got an ellipsis users had to hover to read. Inline
// expansion ("Show more") handles values past these thresholds, and JSON
// values go to a dedicated viewer instead of inline. These caps are
// "show how much text fits on one line of the row" — not "max value
// length we tolerate".
const TRUNCATE_TO        = 200;
const TRUNCATE_FROM_TO   = 100;
const EM_DASH            = '—';

/**
 * True when the raw field key carries information beyond the humanised
 * label. Avoids the noisy "Carrier `carrier`" / "Loss Date `lossDate`"
 * pairing for the common case where humanising a camelCase field name
 * just lowercases-and-spaces the raw key. Useful chips are kept (units
 * like `vehicleOdometerKm` ↔ "Vehicle Odometer (km)", acronyms like
 * `vehicleVin` ↔ "Vehicle VIN" actually differ when collapsed).
 *
 *   isMeaningfulRawName('carrier',         'Carrier')             → false (chip hidden)
 *   isMeaningfulRawName('lossDate',        'Loss Date')           → false
 *   isMeaningfulRawName('vehicleYear',     'Vehicle Year')        → false
 *   isMeaningfulRawName('vehicleVin',      'Vehicle VIN')         → false  (after collapse: vehiclevin == vehiclevin)
 *   isMeaningfulRawName('vehicleOdometerKm','Vehicle Odometer (km)') → true (parens differ)
 *   isMeaningfulRawName('provinceState',   'Province / State')    → true   (slash differs)
 *   isMeaningfulRawName('HDS_UP_DISP_FLAG','Heads Up Display')    → true   (totally different)
 */
export function isMeaningfulRawName(field: string, label: string): boolean {
  if (!field || field === '(raw)' || field === '(from-to)') return false;
  // Collapse: lowercase, strip all non-alphanumerics (spaces, slashes,
  // parens, underscores, hyphens). Equal under collapse → chip is noise.
  const collapse = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return collapse(field) !== collapse(label);
}

/**
 * "Inline-able" JSON: a small flat object/array that's clearer rendered
 * as inline `key: value, key: value` than via the modal JSON viewer.
 *
 * Rules:
 *   - ≤ 3 own enumerable keys (or array length)
 *   - All values are primitives (string, number, boolean, null) — no
 *     nested objects or arrays
 *   - The would-be inline string is ≤ ~200 chars
 *
 * Reserves the JSON viewer for genuinely complex payloads (price rule
 * blobs, nested insurer envelopes, multi-row arrays of records) where
 * pretty-printing actually helps.
 */
export function isInlineableObject(obj: object): boolean {
  if (Array.isArray(obj)) {
    if (obj.length > 3) return false;
    for (const v of obj) if (!isPrimitive(v)) return false;
    return formatObjectInline(obj).length <= 200;
  }
  const keys = Object.keys(obj);
  if (keys.length === 0 || keys.length > 3) return false;
  for (const k of keys) {
    const v = (obj as Record<string, unknown>)[k];
    if (!isPrimitive(v)) return false;
  }
  return formatObjectInline(obj).length <= 200;
}

function isPrimitive(v: unknown): boolean {
  if (v === null) return true;
  const t = typeof v;
  return t === 'string' || t === 'number' || t === 'boolean';
}

/**
 * Render a small object as "key: value, key: value" (or "[v1, v2, v3]"
 * for arrays). String values are wrapped in quotes only if they contain
 * a comma or colon — otherwise omit quotes to keep the line scannable.
 */
export function formatObjectInline(obj: object): string {
  if (Array.isArray(obj)) {
    return '[' + obj.map(formatPrimitive).join(', ') + ']';
  }
  return Object.entries(obj as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${formatPrimitive(v)}`)
    .join(', ');
}

function formatPrimitive(v: unknown): string {
  if (v === null) return '—';
  if (typeof v === 'string') {
    // Wrap in quotes only when ambiguous (contains a separator we use).
    return /[:,]/.test(v) ? `"${v}"` : v;
  }
  return String(v);
}

/**
 * Detect a JSON-shaped value. Used by the renderer to decide whether a
 * change-line gets the inline "Show more" treatment or the dedicated
 * "View JSON" modal button.
 *
 *   - Already-parsed object/array (not Date) → returned verbatim
 *   - String that parses to an object/array → returned parsed
 *   - Anything else → null (regular truncation applies)
 *
 * Strings that JSON.parse to a primitive (just `42` or `"foo"`) are
 * NOT treated as JSON — they get the normal string formatter. Otherwise
 * a deductible value of "443.43" would render as a JSON modal, which is
 * absurd.
 */
export function detectJson(value: unknown): object | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') {
    if (value instanceof Date) return null;
    // Arrays are objects too.
    return value;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 2) return null;
  // Cheap pre-check before paying JSON.parse cost on every value.
  if (trimmed[0] !== '{' && trimmed[0] !== '[') return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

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
  /** Raw stable field name — used as React key AND surfaced in the UI as a
   *  small monospace badge next to the humanised label so a Manager or
   *  Dev can grep the DB / backend logs with the same key. */
  field:        string;
  /** Humanised label, e.g. 'Vehicle VIN' */
  label:        string;
  /** Truncated formatted "to" value, e.g. '$500.00' */
  toDisplay:    string;
  /** Full untruncated "to" value — used for the inline "Show more" expander */
  toFull:       string;
  /** True if `toDisplay` was truncated */
  toTruncated:  boolean;
  /** When the "to" value is JSON-shaped (object/array, or a string that
   *  parses to one), the parsed object is surfaced here so the renderer
   *  can show a "View JSON" affordance instead of an enormous truncated
   *  string. Null/undefined for normal text values. */
  toJson?:      object | null;
  /** Truncated formatted "from" value; absent for Shape D (no prior state) */
  fromDisplay?: string;
  /** Full untruncated "from" value */
  fromFull?:    string;
  /** True if `fromDisplay` was truncated */
  fromTruncated?: boolean;
  /** When the "from" value is JSON-shaped, the parsed object. */
  fromJson?:    object | null;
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
    return Object.entries(changes).map(([field, pair]) => buildLine(field, pair.to, pair.from));
  }

  // Shape D — arbitrary record. Skip Shape B remnant (`{from, to}` shape on
  // a non-status action would be unusual; render generically).
  if (isFromToPair(changes)) {
    return [buildLine('(from-to)', changes.to, changes.from, 'Change')];
  }

  return Object.entries(changes).map(([field, value]) => buildLine(field, value, undefined));
}

/** Internal helper — builds a ChangeLine with JSON detection on both
 *  sides. JSON detection runs on the RAW value, not the formatted string,
 *  so a stringified blob is recognised by its shape rather than its
 *  printed form. */
function buildLine(
  field:       string,
  toValue:     unknown,
  fromValue:   unknown,
  labelOverride?: string,
): ChangeLine {
  const toJson   = detectJson(toValue);
  const fromJson = fromValue === undefined ? null : detectJson(fromValue);
  const labelKey = field === '(from-to)' ? '(value)' : field;
  const toRaw    = formatFieldValue(labelKey, toValue);
  const to       = truncate(toRaw, TRUNCATE_TO);
  const out: ChangeLine = {
    field,
    label:       labelOverride ?? fieldLabel(field),
    toDisplay:   to.display,
    toFull:      to.full,
    toTruncated: to.truncated,
    toJson,
  };
  if (fromValue !== undefined) {
    const fromRaw = formatFieldValue(labelKey, fromValue);
    const from    = truncate(fromRaw, TRUNCATE_FROM_TO);
    out.fromDisplay   = from.display;
    out.fromFull      = from.full;
    out.fromTruncated = from.truncated;
    out.fromJson      = fromJson;
  }
  return out;
}
