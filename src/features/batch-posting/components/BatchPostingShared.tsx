import type { ReactNode } from 'react';

import { cn } from '../../../utils/cn';

/**
 * Tokens, primitives and helpers for the batch-posting surfaces.
 *
 * Ported from the design handoff's `BatchPostingShared.jsx`, which shipped as a scoped
 * `.bp` stylesheet. Here the token values live in `src/styles/index.css` as `--bp-*`
 * (exposed as `bg-bp-*` / `text-bp-*` / `border-bp-*`) and every rule from that
 * stylesheet becomes an exported CLASS-STRING constant below.
 *
 * That is the point of this file: the handoff's instruction was "import everywhere so
 * the contrast split and grid rules can't drift". A shared stylesheet enforced that by
 * construction; loose Tailwind strings copied into five components would not. So the
 * strings live here once and the screens compose them.
 *
 * THE CONTRAST SPLIT IS LOAD-BEARING. Ratios recomputed rather than taken on trust:
 *   --bp-warn      #B7791F  3.64:1 on white → borders, icon strokes, backgrounds ONLY
 *   --bp-warn-text #8A5A12  5.91:1           → any warn-coloured TEXT
 *   --bp-ok        #0F8A5F  4.36:1           → borders and backgrounds ONLY
 *   --bp-ok-text   #0B6647  6.99:1           → any ok-coloured TEXT
 * WCAG 1.4.11 puts non-text at 3:1 and 1.4.3 puts body text at 4.5:1, so `--bp-warn`
 * and `--bp-ok` FAIL as text. `--bp-muted-2` is 3.06:1 on white and 2.83:1 on the page
 * background — decoration on card white only, never text. Sublines use `--bp-muted`.
 * Disabled controls are exempt from 1.4.3 and stay as designed.
 */

// ── LAYOUT ───────────────────────────────────────────────────────────────────

/** `.card` — 14px radius, hairline, the two-layer lift. */
export const bpCard =
  'rounded-[14px] border border-[#E6EAF0] bg-white ' +
  'shadow-[0_1px_2px_rgba(16,27,44,.05),0_6px_20px_rgba(16,27,44,.05)]';

/** `.card-pad` — 22px 24px. */
export const bpCardPad = 'px-6 py-[22px]';

/** `.card-head` — 20px 24px 16px with the hairline under it. */
export const bpCardHead = 'flex items-start gap-3 border-b border-bp-line-2 px-6 pt-5 pb-4';

export const bpCardTitle = 'm-0 text-[16.5px] font-bold text-bp-navy';
export const bpCardSub    = 'mt-[3px] text-[12.5px] leading-[1.5] text-bp-muted';
export const bpCardAct    = 'ml-auto flex items-center gap-[9px]';

/** `.crumb` — the breadcrumb line above a card title. */
export const bpCrumb = 'mb-1.5 flex items-center gap-[7px] text-[12.5px] text-bp-muted';

/** `.sec` / `.sec-t` / `.sec-s` — a titled section inside a card. */
export const bpSec      = 'border-t border-bp-line-2 px-6 py-[22px]';
export const bpSecTitle  = 'm-0 mb-[3px] flex items-center gap-2 text-[14.5px] font-bold text-bp-ink';
export const bpSecSub    = 'm-0 mb-[18px] max-w-[660px] text-[12.5px] leading-[1.5] text-bp-muted';

/** `.footer` — the note-plus-actions strip at the bottom of a card. */
export const bpFooter     = 'flex items-center gap-3 rounded-b-[14px] border-t border-bp-line-2 bg-[#FAFBFC] px-6 py-4';
export const bpFooterHint = 'mr-auto max-w-[54%] text-[11.5px] leading-[1.45] text-bp-muted';

// ── BUTTONS ──────────────────────────────────────────────────────────────────

const bpBtnBase =
  'inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-[9px] ' +
  'text-[13.5px] font-semibold ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bp-brand';

/**
 * `.btn-primary` — navy, 12px/20px.
 *
 * Not the shared `Button` primitive: that is `bg-primary` (#0A233F), `rounded-md` (6px),
 * `h-10`, and overriding all of it through `className` would fight twMerge on five axes
 * while still not matching. These screens are ported pixel-for-pixel.
 */
export const bpBtnPrimary = bpBtnBase +
  ' border border-transparent bg-bp-navy px-5 py-3 text-white hover:bg-[#12233c]' +
  ' disabled:cursor-not-allowed disabled:bg-[#E3E7EE] disabled:text-bp-muted-2 disabled:hover:bg-[#E3E7EE]';

export const bpBtnGhost = bpBtnBase +
  ' border border-bp-line bg-white px-4 py-[11px] text-bp-ink-2 hover:bg-[#F5F8FC]' +
  ' disabled:cursor-not-allowed disabled:text-bp-muted-2 disabled:hover:bg-white';

/**
 * The commit action on the mark-uploaded dialog — the only irreversible action in the
 * product. Violet rather than navy so it visibly outranks the Download beside it, and
 * not red because it is a commitment, not a destruction.
 */
export const bpBtnCommit = bpBtnBase +
  ' border border-transparent bg-bp-commit px-5 py-3 text-white hover:bg-[#5C3190]' +
  ' disabled:cursor-not-allowed disabled:bg-[#E3E7EE] disabled:text-bp-muted-2 disabled:hover:bg-[#E3E7EE]';

/** `.btn-sm` — append to any of the above. */
export const bpBtnSm = 'px-[13px] py-[7px] text-[12.5px]';

// ── BANNERS ──────────────────────────────────────────────────────────────────

export type BannerTone = 'info' | 'ok' | 'warn' | 'danger' | 'locked' | 'neutral';

const BANNER_TONE: Record<BannerTone, string> = {
  // Body text is a darkened tone, never the border colour — see the contrast note.
  info:   'border-[#C9DBFF] bg-bp-brand-soft text-[#1A3A8F]',
  ok:     'border-bp-ok-line bg-bp-ok-soft text-bp-ok-text',
  warn:   'border-bp-warn-line bg-bp-warn-soft text-[#7A5210]',
  danger: 'border-bp-danger-line bg-bp-danger-soft text-[#8E241E]',
  /**
   * Uploaded — the batch is in BC365 and read-only. Violet, matching the commit button
   * that got it there, so the state and the action that caused it read as one thing. Not
   * green: this is not a success to celebrate, it is a door that has closed.
   */
  locked:  'border-[#D6C9F2] bg-[#F3EFFC] text-[#4A2C96]',
  /**
   * Voided — a plain statement of record. Deliberately colourless: a voided batch is
   * neither a failure nor a warning, and tinting it either way would tell the operator
   * something happened that needs their attention when nothing does.
   */
  neutral: 'border-[#DCE4EF] bg-[#F5F8FC] text-bp-ink-2',
};

/** The icon chip keeps the SATURATED tone — it is a glyph, so 3:1 applies, not 4.5:1. */
const BANNER_ICON_TONE: Record<BannerTone, string> = {
  info:   'text-bp-brand',
  ok:     'text-bp-ok',
  warn:   'text-bp-warn',
  danger:  'text-bp-danger',
  locked:  'text-[#5B37B7]',
  neutral: 'text-bp-muted',
};

/**
 * `.banner` — an icon chip beside prose.
 *
 * `children` must be ONE element. This is a flex container, so a bare `<a>` or `<i>`
 * passed as a sibling becomes its own flex item and lands beside the sentence instead of
 * inside it. The wrapper below guarantees the text column regardless.
 */
export function Banner({
  tone = 'info',
  icon,
  className,
  children,
}: {
  tone?: BannerTone;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const fallback: Record<BannerTone, ReactNode> = {
    info:   <IcInfo s={17} />,
    ok:     <IcCheck s={17} />,
    warn:    <IcWarn s={17} />,
    danger:  <IcWarn s={17} />,
    locked:  <IcLock s={17} />,
    neutral: <IcArchive s={17} />,
  };
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-[11px] border px-4 py-[14px] text-[13px] leading-[1.55]',
        BANNER_TONE[tone],
        className,
      )}
    >
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-white',
          BANNER_ICON_TONE[tone],
        )}
      >
        {icon ?? fallback[tone]}
      </div>
      <div>{children}</div>
    </div>
  );
}

/**
 * The irreversibility note, in ONE place.
 *
 * Rendered wherever void is offered — the run result card and batch detail. Two
 * facts, both of which change what the operator does next: voiding puts the
 * documents back, and it stops working once the batch is marked uploaded.
 *
 * CUT BACK 2026-08-08 from four sentences to one. Akash: "whatever text you think
 * is AI written here, just get rid of it." The old version explained that nothing
 * is deleted, that the batch stays in history marked VOIDED, and that the only
 * correction afterwards is "a credit memo, which is out of scope for v1" — a
 * roadmap note addressed to a developer, printed in a finance operator's UI.
 *
 * A component rather than a string constant because two copies would eventually
 * disagree about the second fact, which is the one that decides whether an
 * operator can still undo what they just did.
 */
export function RevNote() {
  return (
    <>
      <b>Voiding returns every document to the pool for the next run.</b>{' '}
      Not possible once the batch is marked uploaded to BC365.
    </>
  );
}

// ── AGE CHIP ─────────────────────────────────────────────────────────────────

/**
 * `held N×` — one notation on every surface.
 *
 * Red at 3+, grey below, and always the WORST in the group rather than an average: a
 * held entry returns to the pool automatically, so three or more means it has been
 * failing every run and nobody has noticed. Renders nothing at zero, because "held 0×"
 * is noise on a document that was never held.
 */
export function AgeChip({ count, compact = false }: { count: number; compact?: boolean }) {
  if (!count) return null;
  const aged = count >= 3;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
        aged ? 'bg-bp-danger-soft text-bp-danger' : 'bg-[#EEF2F7] text-bp-muted',
      )}
    >
      {compact ? `${count}×` : `held ${count}×`}
    </span>
  );
}

// ── VALUE FORMATTING ─────────────────────────────────────────────────────────

/** `.acct` — an account number or control total. Monospace, slightly tracked. */
export const bpAcct         = 'font-bp-mono text-[12.5px] tracking-[.02em] text-bp-ink-2';
/** Nothing set — an em dash, in the decoration tone, on card white. */
export const bpAcctNa       = 'text-bp-muted-2';
/** A resolved-by-fallback value: real, but not the field the operator typed. */
export const bpAcctFallback = 'text-[11.5px] text-bp-muted';
/** A value that must be supplied before anything can export. */
export const bpAcctMiss     = 'inline-flex items-center gap-[5px] text-[12px] font-bold text-bp-warn-text';

/** `.held-n` — a count in running prose. Tabular so columns of them align. */
export const bpHeldN = 'tabular-nums font-bold text-bp-ink';

// ── EMPTY STATE ──────────────────────────────────────────────────────────────

export const bpEmpty      = 'px-[30px] pt-11 pb-10 text-center';
/**
 * The glyph tile. `--bp-muted` and not `--bp-muted-2`: at this size it is the only
 * content in the block, so it reads as information rather than decoration.
 */
export const bpEmptyIcon  = 'mx-auto mb-[15px] flex h-14 w-14 items-center justify-center rounded-[14px] bg-[#F0F3F8] text-bp-muted';
export const bpEmptyIconOk = 'mx-auto mb-[15px] flex h-14 w-14 items-center justify-center rounded-[14px] bg-bp-ok-soft text-bp-ok';
export const bpEmptyTitle = 'mb-1.5 text-[15.5px] font-bold text-bp-ink';
export const bpEmptySub   = 'mx-auto mb-[18px] max-w-[450px] text-[13px] leading-[1.55] text-bp-muted';

// ── FIELDS ───────────────────────────────────────────────────────────────────

export const bpLabel    = 'mb-1.5 block text-[12.5px] font-semibold text-bp-ink-2';
export const bpLabelReq = 'text-bp-danger';
export const bpLabelOpt = 'font-normal text-bp-muted';

/**
 * `type="text"`, never `type="number"`, for any account number: leading zeros are
 * significant (`0850880` ≠ `850880`) and must survive the round trip untouched.
 */
export const bpInput =
  'w-full rounded-[9px] border border-bp-line bg-bp-field px-3 py-2.5 text-[14px] text-bp-ink' +
  ' focus:border-bp-brand focus:shadow-[0_0_0_3px_var(--bp-brand-soft)] focus:outline-none' +
  ' read-only:cursor-not-allowed read-only:bg-[#F2F5FA] read-only:text-bp-muted';
export const bpInputMono     = 'font-bp-mono tracking-[.03em]';
/** The field that is the reason this record is on a repair queue. */
export const bpInputBlocking = 'border-bp-warn-line bg-[#FEFBF4]';

export const bpHint     = 'mt-1.5 text-[11.5px] leading-[1.45] text-bp-muted';
export const bpHintWarn = 'mt-1.5 text-[11.5px] font-semibold leading-[1.45] text-bp-warn-text';
export const bpHintOk   = 'mt-1.5 flex items-center gap-[5px] text-[11.5px] font-semibold leading-[1.45] text-bp-ok-text';

export const bpF2 = 'grid grid-cols-1 gap-4 sm:grid-cols-2';
export const bpF3 = 'grid grid-cols-1 gap-4 sm:grid-cols-3';

/** `.check` — a consequential checkbox with a title and an explanation. */
export const bpCheck      = 'mt-[18px] flex items-start gap-[11px] border-t border-dashed border-bp-line pt-[18px]';
export const bpCheckInput = 'mt-px h-[17px] w-[17px] shrink-0 accent-bp-brand';
export const bpCheckTitle = 'text-[13.5px] font-semibold text-bp-ink';
export const bpCheckSub   = 'mt-[3px] max-w-[640px] text-[12px] leading-[1.5] text-bp-muted';

// ── WORKLIST ─────────────────────────────────────────────────────────────────

/**
 * Header and row MUST be given the same `grid-template-columns` by the caller, with the
 * action track fixed at 128px, or the headers stop lining up with what they label.
 */
export const bpWlHead = 'grid items-center gap-[14px] border-t border-bp-line-2 bg-[#FAFBFD] px-6 py-2.5 text-[11.5px] font-bold tracking-[.05em] text-bp-muted uppercase';
export const bpWlRow  = 'grid items-center gap-[14px] border-t border-bp-line-2 px-6 py-[13px] text-[13.5px]';
export const bpWlR    = 'justify-self-end text-right';
export const bpWlName = 'font-semibold text-bp-ink';
/**
 * One legacy shop's name is literally `-`; the API labels it `Shop 8097192`. Italic so
 * the label reads as a stand-in rather than as the shop's actual name — it has 29 real
 * claims, so it is not a placeholder row.
 */
export const bpWlNameUnnamed = 'font-semibold text-bp-ink-2 italic';
export const bpWlSub     = 'mt-0.5 text-[11.5px] text-bp-muted';
export const bpWlSubMono = 'mt-0.5 font-bp-mono text-[11.5px] tracking-[.02em] text-bp-muted';

/** `.grp` — a cause band. Documents are grouped by cause, never listed per claim. */
export const bpGroup     = 'flex items-center gap-[9px] border-t border-b border-bp-warn-line bg-bp-warn-soft px-6 py-[11px] text-[12.5px] font-bold text-bp-warn-text';
export const bpGroupCode = 'rounded-[5px] border border-bp-warn-line bg-white px-[7px] py-0.5 font-bp-mono text-[11px] font-semibold';
export const bpGroupCount = 'ml-auto text-[12px] font-semibold';

/** A scroll container. Sticky headers only work INSIDE one of these. */
export const bpScroll = 'overflow-auto';

// ── ICONS ────────────────────────────────────────────────────────────────────
// Hand-inlined, matching the repo: no icon package is installed anywhere.
// One meaning per glyph — empty tray = nothing was ever written · trash = files existed
// and were destroyed · no-entry = futility · archive = the history record · flag =
// findings · lock = uploaded/locking.

interface IconProps {
  s?: number;
  className?: string;
}

const svg = (s: number, strokeWidth: number, className?: string) => ({
  width: s, height: s, viewBox: '0 0 24 24',
  fill: 'none' as const, stroke: 'currentColor' as const,
  strokeWidth, className, 'aria-hidden': true,
});

export const IcWarn = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <path d="M12 9v4M12 17h.01" />
  </svg>
);

export const IcCheck = ({ s = 14, className, w = 2 }: IconProps & { w?: number }) => (
  <svg {...svg(s, w, className)}><path d="M20 6 9 17l-5-5" /></svg>
);

export const IcInfo = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" />
  </svg>
);

export const IcChevron = ({ s = 13, className }: IconProps) => (
  <svg {...svg(s, 2.4, className)}><path d="m9 18 6-6-6-6" /></svg>
);

export const IcRefresh = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" />
  </svg>
);

export const IcCard = ({ s = 16, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" />
  </svg>
);

export const IcPin = ({ s = 16, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" />
  </svg>
);

export const IcLock = ({ s = 12, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <rect x="3" y="11" width="18" height="10" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

/** Nothing was ever written. NOT for "files existed and were destroyed" — that is IcTrash. */
export const IcTray = ({ s = 26, className }: IconProps) => (
  <svg {...svg(s, 1.7, className)}>
    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
    <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
  </svg>
);

export const IcDownload = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
  </svg>
);

export const IcPlay = ({ s = 16, className }: IconProps) => (
  <svg {...svg(s, 2, className)}><path d="M5 3v18l15-9z" /></svg>
);

export const IcClock = ({ s = 13, className }: IconProps) => (
  <svg {...svg(s, 2, className)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);

/** Files existed and were destroyed — a voided batch, not an empty one. */
export const IcTrash = ({ s = 26, className }: IconProps) => (
  <svg {...svg(s, 1.7, className)}>
    <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </svg>
);

/**
 * Futility — running again will not help.
 *
 * A DIAGONAL slash, matching the design source. A horizontal bar reads as "no entry /
 * not allowed", which is the wrong idea: the operator is permitted to re-run, it simply
 * will not achieve anything.
 */
export const IcNoEntry = ({ s = 15, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <circle cx="12" cy="12" r="10" /><path d="m4.9 4.9 14.2 14.2" />
  </svg>
);

/** The history record itself. */
export const IcArchive = ({ s = 13, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" />
  </svg>
);

/** Findings — a warning that rides on a document without holding it back. */
export const IcFlag = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V4s-1 1-4 1-5-2-8-2-4 1-4 1z" /><path d="M4 22v-7" />
  </svg>
);

export const IcSearch = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);

export const IcCopy = ({ s = 14, className }: IconProps) => (
  <svg {...svg(s, 2, className)}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>
);

export const IcSpinner = ({ s = 18, className }: IconProps) => (
  <svg {...svg(s, 2.2, cn('animate-spin', className))}>
    <path d="M12 3a9 9 0 1 0 9 9" strokeLinecap="round" />
  </svg>
);
