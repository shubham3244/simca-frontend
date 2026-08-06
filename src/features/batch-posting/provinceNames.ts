/**
 * Province and state NAMES, for the shop editor's cascading selects.
 *
 * `GET /shops/regions` returns the resolvable pairs and their region codes — the facts only
 * the server knows — but no human name: `{ country: 'CA', provinceState: 'ON',
 * regionCode: '002' }`. The mock renders "ON — Ontario", so the name has to come from
 * somewhere.
 *
 * It comes from here, and that is the same distinction that governs G/L labels versus
 * finding copy, applied a third time:
 *
 *   backend-owned   values that GROW or vary by data — a G/L line's label, a region code.
 *                   Render what the API returns; never hardcode.
 *   frontend-owned  a CLOSED, stable vocabulary that is not the server's business — finding
 *                   copy, and these names. Ontario will not be renamed, and a column in
 *                   RegionMap holding "Ontario" would be a second place to keep it correct.
 *
 * An unknown code falls back to the code itself, so a newly seeded pair reads as "NU — NU"
 * rather than "NU — undefined".
 */

const CA: Record<string, string> = {
  AB: 'Alberta',
  BC: 'British Columbia',
  MB: 'Manitoba',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia',
  NT: 'Northwest Territories',
  NU: 'Nunavut',
  ON: 'Ontario',
  PE: 'Prince Edward Island',
  QC: 'Quebec',
  SK: 'Saskatchewan',
  YT: 'Yukon',
};

const US: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

/**
 * The name for a country/province pair.
 *
 * COUNTRY-SCOPED on purpose, and this is the reason the whole thing is a function rather
 * than one flat map: 'CA' is Canada as a country and California as a US state, so a single
 * lookup keyed on the province alone would label a Californian shop "Alberta"-style
 * nonsense in one direction or collapse the two in the other.
 */
export function provinceName(country: string, province: string): string {
  const c = country.trim().toUpperCase();
  const p = province.trim().toUpperCase();
  const table = c === 'CA' ? CA : c === 'US' ? US : null;
  return table?.[p] ?? p;
}
