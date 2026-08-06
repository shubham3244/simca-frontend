import { useState } from 'react';

import { cn } from '../../../utils/cn';
import { plural } from '../format';
import type { InsurerRepairRow, ShopRepairRow } from '../types';
import {
  AgeChip,
  Banner,
  bpAcct,
  bpAcctFallback,
  bpAcctMiss,
  bpAcctNa,
  bpBtnGhost,
  bpBtnPrimary,
  bpBtnSm,
  bpCard,
  bpCardAct,
  bpCardHead,
  bpCardPad,
  bpCardSub,
  bpCardTitle,
  bpCheck,
  bpCheckInput,
  bpCheckSub,
  bpCheckTitle,
  bpCrumb,
  bpEmpty,
  bpEmptyIconOk,
  bpEmptySub,
  bpEmptyTitle,
  bpF2,
  bpF3,
  bpFooter,
  bpFooterHint,
  bpGroup,
  bpGroupCode,
  bpGroupCount,
  bpHeldN,
  bpHint,
  bpHintOk,
  bpHintWarn,
  bpInput,
  bpInputBlocking,
  bpInputMono,
  bpLabel,
  bpLabelOpt,
  bpLabelReq,
  bpSec,
  bpSecSub,
  bpSecTitle,
  bpWlHead,
  bpWlName,
  bpWlNameUnnamed,
  bpWlR,
  bpWlRow,
  bpWlSub,
  bpWlSubMono,
  IcCard,
  IcCheck,
  IcChevron,
  IcLock,
  IcPin,
  IcWarn,
} from './BatchPostingShared';

/**
 * The two repair paths the exception queue routes into.
 *
 * Both are REPAIR QUEUES, not directories: they list only the records that are holding
 * claims, ordered longest-held first, because three claims stuck for eight runs matter
 * more than sixty held once. "Show all" is the escape to the normal admin list.
 *
 * Both editors end with the same anti-guessing panel — always render the RESOLVED value
 * with its SOURCE. That is the generalised fix for a whole class of bug: an optional field
 * rendered as blank reads as missing, and someone then "fixes" a shop that was already
 * exportable, or panics about a US override that never held anything back.
 */

// ── Props ────────────────────────────────────────────────────────────────────

/** A resolvable country/province pair from `GET /shops/regions`. */
export interface RegionOption {
  country:  string;
  province: string;
  /** The region code the AP file will carry. */
  code:     string;
  /** Human name, e.g. "Ontario". */
  label:    string;
}

export interface InsurerWorklistProps {
  insurers?: InsurerRepairRow[];
  /** Claims whose own carrier is unlinked — unfixable HERE, but routable. */
  unlinked?: { count: number } | null;
  totalHeld?: number;
  onFix?:           (insurer: InsurerRepairRow) => void;
  onShowAll?:       () => void;
  onOpenUnlinked?:  () => void;
  onPreview?:       () => void;
  className?:       string;
}

export interface ShopWorklistProps {
  shops?: ShopRepairRow[];
  totalHeld?: number;
  onFix?:     (shop: ShopRepairRow) => void;
  onShowAll?: () => void;
  onPreview?: () => void;
  className?: string;
}

// ── Local styles ─────────────────────────────────────────────────────────────

/**
 * Header and rows MUST share a template or the headers stop labelling the right column.
 * The action track is a fixed 128px so every button lines up down the page.
 */
const insGrid  = 'grid-cols-[minmax(0,1fr)_132px_132px_96px_128px]';
const shopGrid = 'grid-cols-[minmax(0,1fr)_148px_128px_96px_128px]';

const resolved   = 'mt-4 overflow-hidden rounded-[11px] border border-bp-line';
const resolvedH  = 'border-b border-bp-line-2 bg-[#FAFBFD] px-[14px] py-[9px] text-[11.5px] font-bold tracking-[.05em] text-bp-muted uppercase';
const rr         = 'flex items-baseline gap-3 border-b border-bp-line-2 px-[14px] py-[11px] text-[13px] last:border-b-0';
const rrK        = 'min-w-[158px] text-bp-muted';
const rrV        = 'font-bp-mono font-bold tracking-[.02em] text-bp-ink';
const rrVMiss    = 'font-bold text-bp-warn-text';
const rrSrc      = 'ml-auto text-[11.5px] text-bp-muted';
const linkish    = 'cursor-pointer font-semibold text-bp-brand underline hover:text-bp-brand-2';

/**
 * A value that MUST be supplied before anything can export.
 *
 * Used for the base customer number and for an unresolved region — and deliberately NOT
 * for the US override or a blank parent account, which never hold a document back. That
 * restraint is the whole point: a "Missing" that is not actually blocking teaches the
 * operator to ignore the ones that are.
 */
const Missing = () => (
  <span className={bpAcctMiss}><IcWarn s={12} />Missing</span>
);

// ══════════════════════════════ INSURER ══════════════════════════════════════

export function InsurerWorklist({
  insurers = [],
  unlinked = null,
  totalHeld = 0,
  onFix,
  onShowAll,
  onOpenUnlinked,
  onPreview,
  className,
}: InsurerWorklistProps) {
  if (insurers.length === 0 && !unlinked?.count) {
    return (
      <div className={className}>
        <div className={bpCard}>
          <div className={bpEmpty}>
            <div className={bpEmptyIconOk}><IcCheck s={26} w={1.9} /></div>
            <div className={bpEmptyTitle}>Every insurer has a BC365 customer number</div>
            <div className={bpEmptySub}>
              Nothing is held on a missing carrier account. Any claims that were waiting are
              back in the pending pool.
            </div>
            <button type="button" className={cn(bpBtnPrimary, 'mx-auto')} onClick={onPreview}>
              Preview next batch
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className={bpCard}>
        <div className={bpCardHead}>
          <div className="min-w-0">
            <div className={bpCrumb}>
              <span className="font-semibold">Batch posting</span>
              <IcChevron className="text-bp-muted-2" />
              Insurers missing BC365 accounts
            </div>
            <h3 className={bpCardTitle}>
              {/* The noun was pluralised and the VERB was not — "1 insurer need a number". */}
              {insurers.length} insurer{insurers.length === 1 ? '' : 's'}{' '}
              {insurers.length === 1 ? 'needs' : 'need'} a BC365 customer number
            </h3>
            <p className={bpCardSub}>
              {plural(totalHeld, 'claim', 'claims')} {totalHeld === 1 ? 'is' : 'are'} held behind these. Ordered by <b>longest held first</b> — a
              few claims stuck for six runs matter more than many held once. Adding a number
              releases that insurer’s claims into the next run automatically.
            </p>
          </div>
          <div className={bpCardAct}>
            <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onShowAll}>
              Show all insurers
            </button>
          </div>
        </div>

        <div className={cn(bpWlHead, insGrid)}>
          <span>Insurer</span>
          <span>BC365 customer</span>
          {/* "US override", never "US number" — the header itself has to say it is optional. */}
          <span>US override</span>
          <span className={bpWlR}>Claims held</span>
          <span />
        </div>

        {insurers.map((i) => (
          <div className={cn(bpWlRow, insGrid)} key={i.insurerId}>
            <div className="min-w-0">
              <div className={cn(bpWlName, 'truncate')}>{i.name}</div>
              {/* Raw country only. Insurer has ONE country and its province belongs to the
                  contact mailing address, so there is no coverage data to summarise — a
                  "Canada · 4 provinces" here would be invented. */}
              <div className={bpWlSub}>{i.country ?? '—'}</div>
            </div>

            {/* The base number is the fallback for BOTH countries, so it is the only one
                that can legitimately read "Missing". */}
            {i.financeCustomerNumber
              ? <span className={bpAcct}>{i.financeCustomerNumber}</span>
              : <Missing />}

            {/* An OVERRIDE. The export resolves `country === 'US' ? (us ?? ca) : ca`, so a
                blank US field never holds a document — em dash, never a warning. */}
            <span className={i.financeCustomerNumberUs ? bpAcct : cn(bpAcct, bpAcctNa)}>
              {i.financeCustomerNumberUs || '—'}
            </span>

            <span className={cn(bpWlR, 'flex items-center gap-2')}>
              <span className={bpHeldN}>{i.claimsHeld}</span>
              <AgeChip count={i.maxRunCount} />
            </span>

            <span className={bpWlR}>
              <button type="button" className={cn(bpBtnPrimary, bpBtnSm)} onClick={() => onFix?.(i)}>
                Add number
              </button>
            </span>
          </div>
        ))}

        {/*
          Claims with no insurer link at all. They cannot be repaired from this screen, and
          the row exists precisely so it can still route somewhere: a row that names a
          problem and dead-ends is the failure this whole screen was built to avoid.
        */}
        {unlinked && unlinked.count > 0 && (
          <div className={cn(bpWlRow, insGrid, 'bg-[#FEFBF4]')}>
            <div className="min-w-0">
              <div className={bpWlName}>Not linked to any insurer</div>
              <div className={bpWlSub}>Can’t be fixed here — the claim itself has no carrier</div>
            </div>
            <span className={cn(bpAcct, bpAcctNa)}>—</span>
            <span className={cn(bpAcct, bpAcctNa)}>—</span>
            <span className={bpWlR}><span className={bpHeldN}>{unlinked.count}</span></span>
            <span className={bpWlR}>
              <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onOpenUnlinked}>
                View claims
              </button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export interface InsurerEditorProps {
  insurer: InsurerRepairRow & { salesTaxExempt?: boolean };
  saved?: boolean;
  onSave?: (patch: {
    financeCustomerNumber: string;
    financeCustomerNumberUs: string | null;
    salesTaxExempt: boolean;
  }) => void;
  onCancel?:  () => void;
  onBack?:    () => void;
  onPreview?: () => void;
  className?: string;
}

export function InsurerEditor({
  insurer, saved = false, onSave, onCancel, onBack, onPreview, className,
}: InsurerEditorProps) {
  const [num, setNum]       = useState(insurer.financeCustomerNumber ?? '');
  const [us, setUs]         = useState(insurer.financeCustomerNumberUs ?? '');
  const [exempt, setExempt] = useState(Boolean(insurer.salesTaxExempt));
  const [dirty, setDirty]   = useState(false);
  const clean = saved && !dirty;

  return (
    <div className={className}>
      <div className={bpCard}>
        <div className={bpCardHead}>
          <div className="min-w-0">
            <div className={bpCrumb}>
              <button type="button" className={cn(linkish, 'no-underline')} onClick={onBack}>Insurers</button>
              <IcChevron className="text-bp-muted-2" />
              <span className="truncate">{insurer.name}</span>
            </div>
            <h3 className={bpCardTitle}>{insurer.name}</h3>
            <p className={bpCardSub}>Carrier details, contacts, and finance accounts</p>
          </div>
        </div>

        {/* Arrive WITH context: how many claims are held on this record and for how many
            runs. Without it the editor is a form, not a repair. */}
        <div className={cn(bpCardPad, 'pb-0')}>
          {clean ? (
            <Banner tone="ok">
              <span>
                {/* Name the consequence, never a generic "Saved". */}
                <b>Saved — {plural(insurer.claimsHeld, 'claim', 'claims')} released.</b> They’ll be included in the
                next batch run.{' '}
                <button type="button" className={linkish} onClick={onPreview}>Preview next batch →</button>
              </span>
            </Banner>
          ) : (
            <Banner tone="warn">
              <span>
                <b>{plural(insurer.claimsHeld, 'claim', 'claims')} {insurer.claimsHeld === 1 ? 'is' : 'are'} held waiting on this number.</b> They’ve been
                held back on each of the last {plural(insurer.maxRunCount, 'run', 'runs')}. Saving a customer number
                releases them into the next batch — no manual re-queue needed.
              </span>
            </Banner>
          )}
        </div>

        <div className={cn(bpSec, 'border-t-0 pt-[22px]')}>
          <p className={bpSecTitle}><IcCard /> BC365 finance accounts</p>
          <p className={bpSecSub}>
            The customer number this carrier is billed under in Business Central. Required before
            any of its claims can be exported on the AR side. Entered exactly as it appears in
            BC365 — <b>leading zeros are part of the number</b>.
          </p>

          <div className={bpF2}>
            <div>
              <label className={bpLabel} htmlFor="ins-ca-number">
                BC365 customer number <span className={bpLabelReq}>*</span>
              </label>
              {/*
                type="text", never type="number". Leading zeros are significant
                (0850880 ≠ 850880) and a number input would strip them on the way in, on the
                way out, or both — silently re-pointing which BC365 customer is billed.
              */}
              <input
                id="ins-ca-number"
                type="text"
                autoComplete="off"
                className={cn(bpInput, bpInputMono, !num && bpInputBlocking)}
                value={num}
                onChange={(e) => { setNum(e.target.value); setDirty(true); }}
              />
              {num ? (
                <div className={bpHintOk}><IcCheck s={12} w={2.6} /> Stored as text — leading zeros preserved</div>
              ) : (
                <div className={bpHintWarn}>
                  Required — {plural(insurer.claimsHeld, 'claim', 'claims')} {insurer.claimsHeld === 1 ? 'is' : 'are'} held on this. Used for both CA and US
                  unless overridden.
                </div>
              )}
            </div>

            <div>
              <label className={bpLabel} htmlFor="ins-us-number">
                US override <span className={bpLabelOpt}>— optional</span>
              </label>
              <input
                id="ins-us-number"
                type="text"
                autoComplete="off"
                placeholder="Same as above unless BC365 differs"
                className={cn(bpInput, bpInputMono)}
                value={us}
                onChange={(e) => { setUs(e.target.value); setDirty(true); }}
              />
              <div className={bpHint}>
                Only set this if BC365 bills this carrier under a <b>different</b> number for US
                claims. Blank means US documents use the number on the left — it never holds a
                document back.
              </div>
            </div>
          </div>

          <div className={bpCheck}>
            <input
              id="ste"
              type="checkbox"
              className={bpCheckInput}
              checked={exempt}
              onChange={(e) => { setExempt(e.target.checked); setDirty(true); }}
            />
            <div>
              <label htmlFor="ste" className={cn(bpCheckTitle, 'cursor-pointer')}>Sales-tax exempt</label>
              {/* Framed as consequential, like isCorporate: it changes what is BILLED. */}
              <div className={bpCheckSub}>
                Suppresses the tax G/L lines for this carrier’s documents. Only tick this if
                Finance has confirmed the exemption — it changes what is billed.
              </div>
            </div>
          </div>
        </div>

        <div className={bpFooter}>
          <span className={bpFooterHint}>
            {clean
              ? 'Last saved just now — no unsaved changes.'
              : 'Saved values are text and preserved exactly, including leading zeros. Releasing held claims happens on the next run — nothing is re-posted retroactively.'}
          </span>
          <button type="button" className={bpBtnGhost} onClick={clean ? onBack : onCancel}>
            {clean ? 'Back to worklist' : 'Cancel'}
          </button>
          <button
            type="button"
            className={bpBtnPrimary}
            disabled={clean}
            onClick={() => {
              onSave?.({
                financeCustomerNumber: num,
                financeCustomerNumberUs: us || null,
                salesTaxExempt: exempt,
              });
              setDirty(false);
            }}
          >
            {clean ? 'Saved' : 'Save insurer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════ SHOP ═══════════════════════════════════════
//
// NO_REGION is the ONLY reachable cause, and two states that look obviously needed are
// deliberately absent:
//
//   "missing vendor account"  unreachable. apVendorAccount is `parentAccountNumber ?? code`
//                             and code is unique NOT NULL across all 2,054 rows, so it can
//                             never resolve empty.
//   heldOnDeletedShop         unreachable. The soft-delete extension filters only top-level
//                             reads, never nested include/select, so a deleted shop still
//                             resolves and still exports. It stays in the payload as a guard.

export function ShopWorklist({
  shops = [], totalHeld = 0, onFix, onShowAll, onPreview, className,
}: ShopWorklistProps) {
  if (shops.length === 0) {
    return (
      <div className={className}>
        <div className={bpCard}>
          <div className={bpEmpty}>
            <div className={bpEmptyIconOk}><IcCheck s={26} w={1.9} /></div>
            <div className={bpEmptyTitle}>Every shop resolves to a vendor account and a region</div>
            <div className={bpEmptySub}>
              Nothing is held on a shop record. Any claims that were waiting are back in the
              pending pool.
            </div>
            <button type="button" className={cn(bpBtnPrimary, 'mx-auto')} onClick={onPreview}>
              Preview next batch
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className={bpCard}>
        <div className={bpCardHead}>
          <div className="min-w-0">
            <div className={bpCrumb}>
              <span className="font-semibold">Batch posting</span>
              <IcChevron className="text-bp-muted-2" />
              Shops blocking export
            </div>
            <h3 className={bpCardTitle}>
              {shops.length} shop{shops.length === 1 ? '' : 's'} {shops.length === 1 ? 'is' : 'are'}{' '}
              holding {plural(totalHeld, 'claim', 'claims')}
            </h3>
            <p className={bpCardSub}>
              Grouped by cause — one fix can release many claims. Ordered by{' '}
              <b>longest held first</b>.
            </p>
          </div>
          <div className={bpCardAct}>
            <button type="button" className={cn(bpBtnGhost, bpBtnSm)} onClick={onShowAll}>
              Show all shops
            </button>
          </div>
        </div>

        {/* Still rendered as a GROUP even though only one cause is reachable: more may
            appear, and a one-off layout would have to be undone to add the second. */}
        <div className={bpGroup}>
          <IcWarn className="text-bp-warn" /> No region — country or province is blank
          <span className={bpGroupCode}>NO_REGION</span>
          <span className={bpGroupCount}>{plural(shops.length, 'shop', 'shops')} · {plural(totalHeld, 'claim', 'claims')}</span>
        </div>

        <div className={cn(bpWlHead, shopGrid)}>
          <span>Shop</span>
          <span>AP vendor account</span>
          <span>Region</span>
          <span className={bpWlR}>Claims held</span>
          <span />
        </div>

        {shops.map((s) => {
          // The API already labels a nameless shop "Shop 8097192". Detecting it here rather
          // than trusting a blank: one legacy record's name is literally "-", it has 29 real
          // claims, and italics say "this is a stand-in label" without implying a stub row.
          const unnamed = s.name === `Shop ${s.code}`;
          return (
            <div className={cn(bpWlRow, shopGrid)} key={s.shopId}>
              <div className="min-w-0">
                <div className={cn(unnamed ? bpWlNameUnnamed : bpWlName, 'truncate')}>{s.name}</div>
                <div className={bpWlSubMono}>
                  {s.code}{unnamed && ' · legacy record, no name'}
                </div>
              </div>

              {/* The RESOLVED value with its source — never "missing". A blank parent falls
                  back to the code, and the shop is still perfectly exportable. */}
              {s.apVendorAccountFromCode
                ? <span className={bpAcctFallback}>from code <b>{s.code}</b></span>
                : <span className={bpAcct}>{s.apVendorAccount}</span>}

              {/* The one thing on this row that genuinely blocks the export. */}
              {s.regionCode ? <span className={bpAcct}>{s.regionCode}</span> : <Missing />}

              <span className={cn(bpWlR, 'flex items-center gap-2')}>
                <span className={bpHeldN}>{s.claimsHeld}</span>
                <AgeChip count={s.maxRunCount} />
              </span>

              <span className={bpWlR}>
                <button type="button" className={cn(bpBtnPrimary, bpBtnSm)} onClick={() => onFix?.(s)}>
                  Set region
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface ShopEditorProps {
  shop: ShopRepairRow & { email?: string | null; priority?: number; active?: boolean };
  /**
   * From `GET /shops/regions` — the 65 RESOLVABLE pairs (CA 15, US 50).
   *
   * Offering only these is what makes NO_REGION unreachable from this editor. A free-text
   * province would save cleanly and then fail a batch run days later, with nothing on
   * screen connecting the two events.
   */
  regions?: RegionOption[];
  saved?: boolean;
  onSave?: (patch: {
    parentAccountNumber: string | null;
    isCorporate: boolean;
    country: string;
    province: string;
    active: boolean;
    email: string | null;
    priority: number;
  }) => void;
  onCancel?:  () => void;
  onBack?:    () => void;
  onPreview?: () => void;
  className?: string;
}

export function ShopEditor({
  shop, regions = [], saved = false, onSave, onCancel, onBack, onPreview, className,
}: ShopEditorProps) {
  const [country, setCountry]   = useState(shop.country ?? '');
  const [province, setProvince] = useState(shop.province ?? '');
  const [parent, setParent]     = useState(shop.parentAccountNumber ?? '');
  const [corp, setCorp]         = useState(shop.isCorporate);
  const [email, setEmail]       = useState(shop.email ?? '');
  const [priority, setPriority] = useState(String(shop.priority ?? 0));
  const [active, setActive]     = useState(shop.active !== false);
  const [dirty, setDirty]       = useState(false);
  const clean = saved && !dirty;
  /** State-3 duplicates get a suffix so two rendered copies never collide on an id. */
  const sfx = clean ? '-saved' : '';

  const countries = [...new Set(regions.map((rg) => rg.country))];
  const provinces = regions.filter((rg) => rg.country === country);
  const region    = regions.find((rg) => rg.country === country && rg.province === province);

  const unnamed = shop.name === `Shop ${shop.code}`;
  const apAcct  = parent || shop.code;
  const apSrc   = parent ? 'from parent account number' : 'falling back to the shop code';

  return (
    <div className={className}>
      <div className={bpCard}>
        <div className={bpCardHead}>
          <div className="min-w-0">
            <div className={bpCrumb}>
              <button type="button" className={cn(linkish, 'no-underline')} onClick={onBack}>
                Shops blocking export
              </button>
              <IcChevron className="text-bp-muted-2" />
              <span className="truncate">{shop.name}</span>
            </div>
            <h3 className={bpCardTitle}>{shop.name}</h3>
            <p className={bpCardSub}>
              {unnamed && 'Legacy record with no name — identified by its code. '}
              Finance settings only; name and address are managed in shop administration.
            </p>
          </div>
        </div>

        <div className={cn(bpCardPad, 'pb-0')}>
          {clean ? (
            <Banner tone="ok">
              <span>
                <b>Saved — this shop is exportable now.</b> {shop.claimsHeld} held claims will be
                included in the next batch run.{' '}
                <button type="button" className={linkish} onClick={onPreview}>Preview next batch →</button>
              </span>
            </Banner>
          ) : (
            <Banner tone="warn">
              <span>
                <b>{plural(shop.claimsHeld, 'claim', 'claims')} {shop.claimsHeld === 1 ? 'is' : 'are'} held because this shop has no region.</b> Held on
                each of the last {plural(shop.maxRunCount, 'run', 'runs')}. Country and province resolve the region
                code and decide tax treatment — without them nothing from this shop can be
                exported.
              </span>
            </Banner>
          )}
        </div>

        <div className={cn(bpSec, 'border-t-0 pt-[22px]')}>
          <p className={bpSecTitle}><IcPin /> Region</p>
          <p className={bpSecSub}>
            Resolves the region code in the AP file and decides tax treatment. Both are stored
            upper-case — <code className="font-bp-mono">RegionMap</code> is keyed on canonical
            forms. Options come from <code className="font-bp-mono">GET /shops/regions</code>, so
            an unresolvable pair can’t be chosen.
          </p>

          <div className={bpF2}>
            <div>
              <label className={bpLabel} htmlFor={`shop-country${sfx}`}>
                Country <span className={bpLabelReq}>*</span>
              </label>
              <select
                id={`shop-country${sfx}`}
                className={cn(bpInput, !country && bpInputBlocking)}
                value={country}
                // Province is cleared with the country: 'CA' means Canada in one and
                // California in the other, so a stale pairing would resolve the wrong region.
                onChange={(e) => { setCountry(e.target.value); setProvince(''); setDirty(true); }}
              >
                <option value="">Select…</option>
                {countries.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {!country && (
                <div className={bpHintWarn}>Required — {plural(shop.claimsHeld, 'claim', 'claims')} held on this.</div>
              )}
            </div>

            <div>
              <label className={bpLabel} htmlFor={`shop-province${sfx}`}>
                Province / state <span className={bpLabelReq}>*</span>
              </label>
              <select
                id={`shop-province${sfx}`}
                className={cn(bpInput, !province && bpInputBlocking)}
                value={province}
                disabled={!country}
                onChange={(e) => { setProvince(e.target.value); setDirty(true); }}
              >
                <option value="">{country ? 'Select…' : 'Select a country first'}</option>
                {provinces.map((rg) => (
                  <option key={rg.province} value={rg.province}>{rg.province} — {rg.label}</option>
                ))}
              </select>
              {!province && (
                <div className={bpHintWarn}>Required — pairs with country to resolve the region code.</div>
              )}
            </div>
          </div>
        </div>

        <div className={bpSec}>
          <p className={bpSecTitle}><IcCard /> BC365 vendor account</p>
          <p className={bpSecSub}>
            The account TAG pays this shop under. Optional — when blank the AP file falls back to
            the shop code, so a shop with a valid code is still exportable. Set it when BC365 pays
            a parent company rather than the individual shop.
          </p>

          <div className={bpF2}>
            <div>
              <label className={bpLabel} htmlFor="shop-parent-acct">
                Parent account number <span className={bpLabelOpt}>— optional</span>
              </label>
              <input
                id="shop-parent-acct"
                type="text"
                autoComplete="off"
                placeholder="Blank = use the shop code"
                className={cn(bpInput, bpInputMono)}
                value={parent}
                onChange={(e) => { setParent(e.target.value); setDirty(true); }}
              />
              <div className={bpHint}>
                Text, entered exactly as in BC365 — leading zeros are part of the number.
              </div>
            </div>

            <div>
              <label className={bpLabel} htmlFor="shop-code">Shop code</label>
              <input
                id="shop-code"
                type="text"
                readOnly
                className={cn(bpInput, bpInputMono)}
                value={shop.code}
              />
              {/* Read-only WITH the reason on screen. It is the account the AP file falls back
                  to, so renaming it silently re-points where money goes. */}
              <div className={cn(bpHint, 'flex items-start gap-[5px]')}>
                <IcLock className="mt-px shrink-0" />
                <span>
                  Not editable here — it’s the account the AP file falls back to, so renaming it
                  would silently re-point money.
                </span>
              </div>
            </div>
          </div>

          {/*
            THE ANTI-GUESSING PANEL — the generalised fix for a whole class of bug.
            Always render the value the export will ACTUALLY use, with where it came from, so
            an optional field can never read as missing and nobody "fixes" a record that was
            already fine.
          */}
          <div className={resolved}>
            <div className={resolvedH}>What the export will actually use</div>
            <div className={rr}>
              <span className={rrK}>AP vendor account</span>
              <span className={rrV}>{apAcct}</span>
              <span className={rrSrc}>{apSrc}</span>
            </div>
            <div className={rr}>
              <span className={rrK}>Region code</span>
              {region ? (
                <>
                  <span className={rrV}>{region.code}</span>
                  <span className={rrSrc}>from {country} / {province}</span>
                </>
              ) : (
                <>
                  <span className={rrVMiss}>Unresolved</span>
                  <span className={rrSrc}>needs country + province</span>
                </>
              )}
            </div>
          </div>

          <div className={bpCheck}>
            <input
              id="corp"
              type="checkbox"
              className={bpCheckInput}
              checked={corp}
              onChange={(e) => { setCorp(e.target.checked); setDirty(true); }}
            />
            <div>
              <label htmlFor="corp" className={cn(bpCheckTitle, 'cursor-pointer')}>Corporate shop</label>
              <div className={bpCheckSub}>
                Posts the AP side to a <b>G/L account instead of a vendor line</b>. Only tick this
                if Finance has confirmed the shop is billed corporately — it changes where the
                money lands.
              </div>
            </div>
          </div>
        </div>

        <div className={bpSec}>
          <p className={bpSecTitle}>Operational</p>
          <p className={bpSecSub}>Affects routing and contact, not the export files.</p>
          <div className={bpF3}>
            <div>
              <label className={bpLabel} htmlFor="shop-email">Email</label>
              <input
                id="shop-email" type="email" placeholder="accounts@shop.example"
                className={bpInput} value={email}
                onChange={(e) => { setEmail(e.target.value); setDirty(true); }}
              />
            </div>
            <div>
              <label className={bpLabel} htmlFor="shop-priority">Priority</label>
              <input
                id="shop-priority" type="number" min={0} max={10}
                className={bpInput} value={priority}
                onChange={(e) => { setPriority(e.target.value); setDirty(true); }}
              />
              <div className={bpHint}>Higher ranks sooner in shop selection.</div>
            </div>
            <div>
              <label className={bpLabel} htmlFor="shop-status">Status</label>
              <select
                id="shop-status" className={bpInput} value={active ? 'Active' : 'Inactive'}
                onChange={(e) => { setActive(e.target.value === 'Active'); setDirty(true); }}
              >
                <option>Active</option>
                <option>Inactive</option>
              </select>
              <div className={bpHint}>Inactive shops stop receiving new claims.</div>
            </div>
          </div>
        </div>

        <div className={bpFooter}>
          <span className={bpFooterHint}>
            {clean
              ? 'Last saved just now — no unsaved changes.'
              : 'Country and province are saved upper-case. Released claims join the next run — nothing is re-posted retroactively.'}
          </span>
          <button type="button" className={bpBtnGhost} onClick={clean ? onBack : onCancel}>
            {clean ? 'Back to worklist' : 'Cancel'}
          </button>
          <button
            type="button"
            className={bpBtnPrimary}
            disabled={clean}
            onClick={() => {
              onSave?.({
                parentAccountNumber: parent.trim() || null,
                isCorporate: corp,
                // Upper-cased here as well as server-side: RegionMap is keyed on canonical
                // forms, and 'ca'/'on' resolves nothing.
                country:  country.toUpperCase(),
                province: province.toUpperCase(),
                active,
                email: email.trim() || null,
                priority: Number(priority) || 0,
              });
              setDirty(false);
            }}
          >
            {clean ? 'Saved' : 'Save shop'}
          </button>
        </div>
      </div>
    </div>
  );
}
