import { warnCountOf } from './RunBatchPage';
import type { DigestGroup } from '../types';

/**
 * "3 of the 1 exported documents carry a warning."
 *
 * That sentence appeared on a real run, and the arithmetic is the tell: the warn
 * count came from the digest, which groups findings by CODE, so a document held
 * back by an EXCLUDE finding was counted again under every WARN finding it also
 * carried. PLACEHOLDER_ACCOUNT currently warns on nearly every document, so the
 * over-count is the normal case rather than a rare one.
 *
 * It matters beyond the arithmetic looking silly. The sentence it feeds promises
 * "they export anyway and need no action" — true of a warned document that went
 * out, and the exact opposite of the truth for one that was held back and needs
 * fixing before the next run.
 */
function group(
  code: string,
  severity: DigestGroup['severity'],
  documentNos: string[],
): DigestGroup {
  return {
    code,
    severity,
    count:              documentNos.length,
    maxRunCount:        1,
    documentNos,
    example:            `${severity}:${code}`,
    affectedInsurers:   0,
    affectedShops:      0,
    // Fully typed rather than cast: `documentNos` is the field under test and a
    // cast would have hidden it going missing.
    documents:          documentNos.map((controlNo) => ({
      controlNo, insurerName: null, shopName: null, invoiceNumber: null, heldRunCount: 1,
    })),
    documentsTruncated: false,
  };
}

describe('warnCountOf — warnings on documents that actually exported', () => {
  /* The live preview on 2026-08-07, copied verbatim from the API. Both documents
   * are held; both also carry warnings. The old count said 2 documents "export
   * anyway" for a run that exports nothing at all. */
  const REAL_DIGEST: DigestGroup[] = [
    group('TAX_TYPE_MISMATCH',       'EXCLUDE', ['2000072']),
    group('MISSING_CARRIER_ACCOUNT', 'EXCLUDE', ['2000094']),
    group('PLACEHOLDER_ACCOUNT',     'WARN',    ['2000072', '2000094']),
    group('TAX_DEVIATION',           'WARN',    ['2000072', '2000094']),
    group('ZERO_PARTY_LINE',         'WARN',    ['2000094']),
    group('MAPPING_WARNING',         'WARN',    ['2000094']),
  ];

  it('counts none when every warned document was held back', () => {
    expect(warnCountOf(REAL_DIGEST)).toBe(0);
  });

  it('counts a warned document that exported', () => {
    const digest = [
      ...REAL_DIGEST,
      group('PRIOR_PERIOD', 'WARN', ['2000164']), // not in any EXCLUDE group
    ];
    expect(warnCountOf(digest)).toBe(1);
  });

  it('counts a document once however many warnings it carries', () => {
    // 2000164 appears in three WARN groups; the operator reads this figure as
    // "how many documents", not "how many findings".
    const digest = [
      group('PLACEHOLDER_ACCOUNT', 'WARN', ['2000164']),
      group('TAX_DEVIATION',       'WARN', ['2000164']),
      group('PRIOR_PERIOD',        'WARN', ['2000164']),
    ];
    expect(warnCountOf(digest)).toBe(1);
  });

  it('holds a document out even when only one of its findings excludes it', () => {
    // The mixed case that produced the original wrong number: one document, one
    // EXCLUDE, two WARNs.
    const digest = [
      group('TAX_TYPE_MISMATCH',   'EXCLUDE', ['2000072']),
      group('PLACEHOLDER_ACCOUNT', 'WARN',    ['2000072', '2000164']),
      group('TAX_DEVIATION',       'WARN',    ['2000072']),
    ];
    expect(warnCountOf(digest)).toBe(1); // 2000164 only
  });

  it('is 0 for an empty digest', () => {
    expect(warnCountOf([])).toBe(0);
  });
});
