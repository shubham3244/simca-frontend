/**
 * Code → human copy for posting findings.
 *
 * The API returns only `{ severity, code }` (`BatchFinding`) — it deliberately does NOT
 * ship a sentence, and the joined `message` string it also returns is machine text with
 * amounts and account numbers baked in, meant for Copy-details payloads and not for a
 * cause heading. So the human wording is the FRONTEND's, and it lives here rather than in
 * a screen because two surfaces render it: the exception queue (grouped by cause) and
 * batch detail (per document). Two copies would drift apart the first time a code was
 * renamed, and the two screens would then disagree about what the same code means.
 *
 * This is the OPPOSITE rule to `PostingRow.label`, which is backend-owned and must always
 * be rendered as served — that vocabulary grows as G/L components are seeded, so a table
 * here would go stale silently. Findings are a closed set defined in
 * simca-core's `posting-validation.ts`; labels are not.
 *
 * Titles and hints are verbatim from `Exception Queue - Batch Posting.html` and
 * `Batch_Run_and_Exception_Queue_Handoff.md` wherever those name a code. The codes the
 * mocks never showed are written in the same voice: name the CONDITION, never the
 * remedy — "Deductible exceeded the repair cost", not "Fix the deductible", because which
 * side absorbs the fee is a Finance decision and the copy must not imply the screen
 * settles it.
 */

/**
 * Where a cause can actually be repaired. `'copy'` is not a lesser fix — it is the honest
 * answer for a cause with NO repair surface (a calculation bug, or an editor that is out
 * of v1 scope). A Fix button that leads nowhere is worse than no button.
 */
export type FindingAction = 'insurers' | 'shops' | 'claim' | 'copy';

export interface FindingCopyEntry {
  /** The cause heading. A condition, not an instruction. */
  title: string;
  /**
   * The subline. On the exception queue it is shown only when there is no fix COUNT to
   * show instead (a cause routed at insurers or shops shows "4 insurers affected", which
   * is the size of the job and therefore more useful than prose).
   */
  hint?: string;
  /** Absent on every WARN code — a warned document exported, so there is nothing to fix. */
  action?: FindingAction;
}

/**
 * `MISSING_SHOP_ACCOUNT` and `ALREADY_POSTED` are absent ON PURPOSE, not overlooked.
 *
 * Both branches are unreachable in the shipped engine: the AP vendor account falls back
 * to the shop code so it can never be blank, and the posted-document guard runs before a
 * document is ever assembled. The handoff's instruction is "render none of them" — and
 * the surest way to honour that is to give the renderer no copy to render, so a screen
 * cannot show one by accident. `heldOnDeletedShop` is the same case on the shop worklist.
 */
export const UNREACHABLE_FINDING_CODES: ReadonlySet<string> = new Set([
  'MISSING_SHOP_ACCOUNT',
  'ALREADY_POSTED',
]);

export const FINDING_COPY: Record<string, FindingCopyEntry> = {
  // ── EXCLUDE — the document was held out of the batch ────────────────────────

  MISSING_CARRIER_ACCOUNT: {
    title:  'Insurer has no BC365 customer number',
    action: 'insurers',
  },
  NO_REGION: {
    title:  'Shop has no region',
    hint:   'country or province is blank',
    action: 'shops',
  },
  CORPORATE_VENDOR_LINE: {
    title:  'Corporate shop is set up as a vendor',
    hint:   'the AP side must post to a G/L account, not a vendor line',
    action: 'shops',
  },
  TOTAL_DRIFT: {
    title:  'Invoice total changed after it was audited',
    hint:   're-generate the invoice so the amounts are re-taxed',
    action: 'claim',
  },
  DEDUCTIBLE_CAP_SHIFTS_SHOP_FEE: {
    title:  'Deductible exceeded the repair cost',
    hint:   'needs a Finance ruling on which side absorbs the fee',
    // A route, NOT a ruling: editing the deductible or dropping the shop fee clears the
    // finding, but the claim screen does not decide who absorbs it.
    action: 'claim',
  },
  UNBALANCED: {
    title:  'Totals don’t balance',
    hint:   'no repair surface — a calculation is wrong, not the data',
    action: 'copy',
  },
  INACTIVE_GL: {
    title:  'Posts to an inactive G/L account',
    hint:   'not repairable here — ask finance to activate the account',
    action: 'copy',
  },

  // ── WARN — these EXPORTED. No action, and never a fix button ────────────────

  PRIOR_PERIOD: {
    title: 'Audited in an earlier period',
    // Plural because the queue groups documents. Batch detail speaks about ONE document
    // ("this document still exported…") — if that reads wrong there, add a per-document
    // variant rather than changing this and breaking the grouped heading.
    hint:  'these still export — flagged so the posting date isn’t a surprise in BC365',
  },
  EXCEPTION_LINE: {
    title: 'A line posted to the EXCEPTION account',
    hint:  'the document still balances, but a line did not resolve to a mapping',
  },
  NO_TAX_LINE: {
    title: 'No tax line where the region expects one',
  },
  TAX_TYPE_MISMATCH: {
    title: 'Tax type doesn’t match the region',
    /*
     * The hint said "check the shop's price rule carries the right tax breakdown", which
     * stopped being the repair when pricing began deriving tax from the shop's jurisdiction
     * and letting it win over rule JSON. Editing a rule now changes nothing here.
     *
     * What reaches this finding is a claim priced BEFORE that change, keeping the tax its
     * invoice was issued with — correctly, since an issued invoice must not silently re-tax
     * itself. Re-pricing is what fixes it, and sending someone to a price rule instead is
     * how a stale hint costs an afternoon.
     */
    hint:  're-price and re-audit the claim — a fresh invoice takes tax from the shop’s province',
  },
  TAX_DEVIATION: {
    title: 'Tax differs from the expected amount',
    hint:  'beyond the rounding tolerance — the exact figures are in the finding message',
  },
  ZERO_PARTY_LINE: {
    title: 'Nothing is payable to the shop',
    hint:  'legitimate when a deductible consumes the whole total — flagged so Finance sees it rather than discovers it',
  },
  LARGE_AMOUNT: {
    title: 'Amount is over the review threshold',
  },
  MAPPING_WARNING: {
    title: 'A line mapped with a warning',
  },
};

/**
 * `MISSING_CARRIER_ACCOUNT` → `Missing carrier account`.
 *
 * Only for a code this table has never seen. Deliberately mechanical: a new engine code
 * must not get an invented sentence that misdescribes it, and the exact code stays on
 * screen in its own chip beside this, so the operator can quote it verbatim.
 */
function humanize(code: string): string {
  const words = code.toLowerCase().replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Copy for one finding code, always. Never returns undefined — a screen that has to
 * null-check every finding ends up dropping the one row that mattered.
 *
 * An unrecognised code falls through to `'copy'`: we do not know where it is repaired, so
 * the only honest offer is the escalation payload.
 */
export function findingCopy(code: string): FindingCopyEntry {
  return FINDING_COPY[code] ?? { title: humanize(code), action: 'copy' };
}
