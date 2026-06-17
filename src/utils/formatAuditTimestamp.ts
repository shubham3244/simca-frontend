/**
 * Forensic-grade timestamp formatting for the Claim Logs modal.
 *
 * Audit timelines need precision the chat timestamp formatter can't give:
 *   - YEAR (a dispute six months later still reads correctly)
 *   - SECONDS (two saves within the same minute must be ordered visibly)
 *   - TIMEZONE LABEL (cross-region disputes must not depend on viewer locale)
 *
 * We render in the viewer's browser timezone with the IANA abbreviation
 * (EDT / PST / AEST / IST / etc.) visible. Sprint 3.11 design call:
 *   - Default: browser-local TZ with explicit abbreviation
 *   - Future Phase B: optional per-user toggle "view in shop's TZ"
 *
 * Relative-time strings ("5 min ago", "2 hours ago", "Yesterday") are
 * separately exposed via {@link formatAuditTimestampRelative} so the UI
 * can show ABSOLUTE as primary and RELATIVE as a tooltip / muted suffix.
 */

const absoluteFormatter = new Intl.DateTimeFormat('en-CA', {
  year:        'numeric',
  month:       '2-digit',
  day:         '2-digit',
  hour:        '2-digit',
  minute:      '2-digit',
  second:      '2-digit',
  hour12:      false,
  timeZoneName: 'short',
});

// NOTE: V8/ICU's `timeZoneName: 'short'` emits true IANA-style
// abbreviations (EDT, PST, IST, AEST/AEDT) for North American + a
// handful of other zones, but falls back to 'GMT+N' for many European
// (Europe/Berlin → GMT+1), East-Asian (Asia/Tokyo → GMT+9), and Pacific
// (Pacific/Auckland → GMT+12) zones. The label is always present —
// "always unambiguous" — but won't always be the alphabetic short name.

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  year:  'numeric',
  month: '2-digit',
  day:   '2-digit',
});

const dayLabelFormatter = new Intl.DateTimeFormat('en-US', {
  year:    'numeric',
  month:   'short',
  day:     'numeric',
  weekday: 'short',
});

/**
 * "2026-06-09 14:23:17 EDT" — ISO-style with TZ abbreviation. Locked to
 * en-CA so the date part is unambiguous year-first; the time follows in
 * 24-hour form. The Intl `timeZoneName: 'short'` emits the abbreviation
 * the user's browser knows for the current zone.
 *
 * Falls back to the raw ISO string if the input is unparseable so the
 * audit trail never silently drops a row.
 */
export function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  // en-CA produces "2026-06-09, 14:23:17 EDT" — strip the comma so we land
  // on "2026-06-09 14:23:17 EDT". Regex (not literal ", ") so a future ICU
  // upgrade that swaps the comma+space for a narrow-no-break-space still
  // produces a clean output.
  return absoluteFormatter.format(date).replace(/,\s/, ' ');
}

/**
 * Relative phrasing for muted secondary text. "Just now" / "X min ago" /
 * "X hr ago" / "Yesterday" / "X days ago" / dated month label (fallback).
 * Tuned for forensic-tool quick-scan, not casual chat — never returns
 * "moments ago" or other fuzz.
 *
 * Sentence-case labels match the day-separator headers ("Today" /
 * "Yesterday") for visual consistency — a forensic UI with both
 * "Yesterday" headers and "yesterday" tooltips reads as careless.
 *
 * The "Yesterday" branch compares CALENDAR DAYS (via dayKeyOf), not
 * elapsed hours — so a row at 23:30 yesterday-viewer-time reads
 * "Yesterday" even if it's only been 14 hours ago, AND a row 23.5h
 * elapsed at 23:30 today reads "X hr ago" (not "yesterday") because
 * it's still TODAY by the calendar. This makes the relative tooltip
 * agree with the day separator above the row.
 */
export function formatAuditTimestampRelative(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const deltaMs = now.getTime() - date.getTime();
  const sec = Math.round(deltaMs / 1000);
  if (sec < 0)    return 'In the future';
  if (sec < 45)   return 'Just now';
  const min = Math.round(sec / 60);
  if (min < 60)   return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr  < 12)   return `${hr} hr ago`;
  // Past 12 hours: switch to calendar-day comparison so this branch
  // agrees with the day-separator label above the row.
  const today = dayKeyFormatter.format(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yKey = dayKeyFormatter.format(yesterday);
  const dKey = dayKeyFormatter.format(date);
  if (dKey === today)     return `${hr} hr ago`;
  if (dKey === yKey)      return 'Yesterday';
  const dayDelta = Math.round((Date.parse(today) - Date.parse(dKey)) / (24 * 60 * 60 * 1000));
  if (dayDelta < 30)      return `${dayDelta} days ago`;
  // Past 30 days: surface the absolute month label instead of a stale
  // "47 days ago" that's harder to reason about.
  return dayLabelFormatter.format(date);
}

/**
 * Stable per-day key suitable for `groupBy` over a list of audit rows.
 * Uses the viewer's local timezone — two rows on either side of a UTC
 * midnight will group correctly for the person looking at the log,
 * which is what the human eye expects.
 */
export function dayKeyOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return dayKeyFormatter.format(date); // YYYY-MM-DD
}

/**
 * Human label for the day separator header. Returns "Today" / "Yesterday"
 * when the row's calendar day matches the viewer's, otherwise the longer
 * "Mon, Jun 9, 2026" form so a quick scroll-through gives the date in
 * one read.
 */
export function dayLabelOf(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const today = dayKeyFormatter.format(now);
  const dKey  = dayKeyFormatter.format(date);
  if (dKey === today) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dKey === dayKeyFormatter.format(yesterday)) return 'Yesterday';
  return dayLabelFormatter.format(date);
}
