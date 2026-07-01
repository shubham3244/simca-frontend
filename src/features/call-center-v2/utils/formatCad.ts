/**
 * v2 formats every dollar value as `CA$1,234` (no decimals for whole dollars,
 * 2 decimals only when needed). Currency label `CAD` is shown in column
 * headers, not on every value — per docs/handoff/call-center-v2/README.md.
 */

export function formatCad(value: number): string {
  const hasFractional = Math.round(value) !== value;
  const fractionDigits = hasFractional ? 2 : 0;
  return (
    'CA$' +
    value.toLocaleString('en-CA', {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    })
  );
}

/** Short form for KPI tiles where space is tight: `CA$24.2k`. */
export function formatCadShort(value: number): string {
  if (Math.abs(value) >= 1000) {
    return 'CA$' + (value / 1000).toFixed(1) + 'k';
  }
  return formatCad(value);
}

/** Human age, used by the queue + activity rail. */
export function formatRelativeMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  if (hours < 24) {
    return remMin ? `${hours}h ${remMin}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

export function formatRelativeFromIso(iso: string): string {
  const past = new Date(iso).getTime();
  const now = Date.now();
  const minutes = Math.max(0, Math.round((now - past) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
