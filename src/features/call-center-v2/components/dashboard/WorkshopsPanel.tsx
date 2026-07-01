import { cn } from '../../../../utils/cn';
import type { WorkshopStat } from '../../types/activity.types';

interface WorkshopsPanelProps {
  workshops: WorkshopStat[];
}

function slaTone(pct: number): { fg: string; bg: string } {
  if (pct >= 95) return { fg: 'text-cc2-success', bg: 'bg-cc2-success-soft' };
  if (pct >= 85) return { fg: 'text-cc2-brand', bg: 'bg-cc2-brand-soft' };
  if (pct >= 75) return { fg: 'text-cc2-warn', bg: 'bg-cc2-warn-soft' };
  return { fg: 'text-cc2-danger', bg: 'bg-cc2-danger-soft' };
}

// Stable shop initials → tint mapping (deterministic, not random per-render)
const TINTS = [
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
  'bg-emerald-100 text-emerald-700',
  'bg-sky-100 text-sky-700',
  'bg-violet-100 text-violet-700',
  'bg-orange-100 text-orange-700',
];
function tintFor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

export function WorkshopsPanel({ workshops }: WorkshopsPanelProps) {
  return (
    <section className="flex flex-col rounded-xl border border-cc2-line bg-cc2-card">
      <header className="border-b border-cc2-line-2 px-5 pb-3 pt-5">
        <h3 className="text-[14.5px] font-semibold text-cc2-ink">
          Workshops handling your claims
        </h3>
        <p className="text-[11.5px] text-cc2-muted">
          SLA on shops you're working with
        </p>
      </header>
      <ul className="flex flex-col">
        {workshops.map((w) => {
          const tone = slaTone(w.slaPct);
          return (
            <li
              key={w.id}
              className="flex items-center gap-3 border-t border-cc2-line-2 px-5 py-3 first:border-t-0"
            >
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-md text-[12px] font-semibold uppercase tracking-wide',
                  tintFor(w.id),
                )}
              >
                {w.initials}
              </span>
              <div className="flex flex-1 flex-col">
                <span className="text-[13px] font-semibold text-cc2-ink">
                  {w.name}
                </span>
                <span className="text-[11px] text-cc2-muted">
                  {w.yourClaimsCount} of your claims · {w.avgResponseHours}h avg
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span
                  className={cn(
                    'tabular-nums text-[14px] font-bold',
                    tone.fg,
                  )}
                >
                  {w.slaPct}%
                </span>
                <span className="text-[10px] uppercase tracking-wide text-cc2-muted-2">
                  SLA
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
