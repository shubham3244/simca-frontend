export interface PhoneCountry {
  code: string;
  name: string;
  dial: string;
}

// Country options for the phone selector. ISO TEXT badges (e.g. "CA"), not flag
// emoji — emoji flags fall back to letters ("CA CA") on Windows.
export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: 'CA', name: 'Canada', dial: '+1' },
  { code: 'US', name: 'United States', dial: '+1' },
  { code: 'GB', name: 'United Kingdom', dial: '+44' },
  { code: 'IN', name: 'India', dial: '+91' },
  { code: 'AU', name: 'Australia', dial: '+61' },
  { code: 'MX', name: 'Mexico', dial: '+52' },
];

export const DEFAULT_PHONE_COUNTRY = PHONE_COUNTRIES[0]; // Canada (+1)

/** Parse a stored E.164 value into its country + the 10 national digits.
 *  Falls back to CA + best-effort digits for empty or legacy free-text. */
export function parsePhone(value: string): { country: PhoneCountry; digits: string } {
  if (!value) return { country: DEFAULT_PHONE_COUNTRY, digits: '' };
  // Match the longest dial code first so +1 doesn't shadow +44/+91/+61/+52.
  const byDialLen = [...PHONE_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);
  const match = byDialLen.find((c) => value.startsWith(c.dial));
  if (match) {
    return { country: match, digits: value.slice(match.dial.length).replace(/\D/g, '').slice(0, 10) };
  }
  // Legacy / free-text: keep the last 10 digits, assume the default country.
  return { country: DEFAULT_PHONE_COUNTRY, digits: value.replace(/\D/g, '').slice(-10) };
}

/** Mask national digits to (xxx) xxx-xxxx as the user types. */
export function formatNanp(input: string): string {
  const d = input.replace(/\D/g, '').slice(0, 10);
  if (d.length === 0) return '';
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Build the E.164 wire value (+<dial><10 digits>); '' when there are no digits. */
export function toE164(country: PhoneCountry, input: string): string {
  const d = input.replace(/\D/g, '').slice(0, 10);
  return d ? `${country.dial}${d}` : '';
}

/** Valid when empty (optional field) or a complete 10-digit number. */
export function isPhoneComplete(value: string): boolean {
  if (!value) return true;
  return parsePhone(value).digits.length === 10;
}
