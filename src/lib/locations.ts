/**
 * Static lookups for country-aware customer forms. Kept here (not under
 * /features) because multiple portals will eventually consume the same
 * lists. ISO-3166-1 alpha-2 codes (CA / US / AU) match the BE
 * SUPPORTED_COUNTRIES enum exactly.
 */

export type CountryCode = 'CA' | 'US' | 'AU';

export interface CountryEntry {
  code: CountryCode;
  name: string;
}

export const COUNTRIES: ReadonlyArray<CountryEntry> = [
  { code: 'CA', name: 'Canada' },
  { code: 'US', name: 'United States' },
  { code: 'AU', name: 'Australia' },
];

export interface ProvinceStateEntry {
  /** Sub-division code stored in DB (e.g. 'ON', 'CA', 'NSW'). */
  code: string;
  name: string;
}

const CA_PROVINCES: ReadonlyArray<ProvinceStateEntry> = [
  { code: 'AB', name: 'Alberta' },
  { code: 'BC', name: 'British Columbia' },
  { code: 'MB', name: 'Manitoba' },
  { code: 'NB', name: 'New Brunswick' },
  { code: 'NL', name: 'Newfoundland and Labrador' },
  { code: 'NS', name: 'Nova Scotia' },
  { code: 'NT', name: 'Northwest Territories' },
  { code: 'NU', name: 'Nunavut' },
  { code: 'ON', name: 'Ontario' },
  { code: 'PE', name: 'Prince Edward Island' },
  { code: 'QC', name: 'Quebec' },
  { code: 'SK', name: 'Saskatchewan' },
  { code: 'YT', name: 'Yukon' },
];

const US_STATES: ReadonlyArray<ProvinceStateEntry> = [
  { code: 'AL', name: 'Alabama' },          { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },          { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },       { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },      { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' },
  { code: 'FL', name: 'Florida' },          { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },           { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },         { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },             { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },         { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },            { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' },    { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },        { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },         { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },         { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' },    { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },       { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },   { code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },             { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },           { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },     { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },     { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },            { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },          { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },       { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },        { code: 'WY', name: 'Wyoming' },
];

const AU_STATES: ReadonlyArray<ProvinceStateEntry> = [
  { code: 'ACT', name: 'Australian Capital Territory' },
  { code: 'NSW', name: 'New South Wales' },
  { code: 'NT',  name: 'Northern Territory' },
  { code: 'QLD', name: 'Queensland' },
  { code: 'SA',  name: 'South Australia' },
  { code: 'TAS', name: 'Tasmania' },
  { code: 'VIC', name: 'Victoria' },
  { code: 'WA',  name: 'Western Australia' },
];

export const PROVINCES_STATES: Record<CountryCode, ReadonlyArray<ProvinceStateEntry>> = {
  CA: CA_PROVINCES,
  US: US_STATES,
  AU: AU_STATES,
};

/**
 * Per-country postal code regex. Used as a react-hook-form `pattern`
 * validator. The label `postalCodeLabel(country)` mirrors the local term
 * used in that country (Postal Code / ZIP / Postcode).
 */
export const POSTAL_CODE_REGEX: Record<CountryCode, { pattern: RegExp; example: string; label: string }> = {
  // Canada: A1A 1A1 (space optional). The first char is a letter (not D, F,
  // I, O, Q, U, W, Z but we allow them in the regex for simplicity).
  CA: { pattern: /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/, example: 'A1A 1A1', label: 'Postal Code' },
  // US: 5-digit ZIP optionally followed by -4 ZIP+4.
  US: { pattern: /^\d{5}(-\d{4})?$/, example: '90210 or 90210-1234', label: 'ZIP Code' },
  // Australia: 4 digits.
  AU: { pattern: /^\d{4}$/, example: '3000', label: 'Postcode' },
};

export function postalCodeLabel(country: CountryCode | ''): string {
  if (country && POSTAL_CODE_REGEX[country]) return POSTAL_CODE_REGEX[country].label;
  return 'Postal/ZIP Code';
}

/**
 * Resolve a Google-provided province/state value to one of our option codes.
 * Google may return the sub-division code ('QC', 'ON', 'NSW') or a localized
 * full name ('Québec', 'Ontario', 'New South Wales'). We match on either,
 * ignoring case AND diacritics — so Google's French 'Québec' resolves to 'QC'
 * even though our list stores the accent-free 'Quebec'. Returns '' when nothing
 * matches, so the caller leaves the field blank rather than storing an
 * unselectable value.
 */
export function resolveProvinceStateCode(country: CountryCode, raw: string): string {
  const norm = (s: string): string =>
    s.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const want = norm(raw);
  if (!want) return '';
  const match = (PROVINCES_STATES[country] ?? []).find(
    (p) => norm(p.code) === want || norm(p.name) === want,
  );
  return match ? match.code : '';
}

/** ISO-3166-1 alpha-2 country names for display. */
export function countryName(code: CountryCode | ''): string {
  if (!code) return '';
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}
