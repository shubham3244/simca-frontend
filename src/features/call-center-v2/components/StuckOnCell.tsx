import { cn } from '../../../utils/cn';
import { formatRelativeMinutes } from '../utils/formatCad';
import type { StuckOnActor } from '../types/quote.types';

const STUCK_STYLES: Record<
  StuckOnActor,
  { dotClass: string; textClass: string }
> = {
  csr_action_required: {
    dotClass: 'bg-cc2-brand',
    textClass: 'text-cc2-brand',
  },
  awaiting_insurer: {
    dotClass: 'bg-cc2-warn',
    textClass: 'text-cc2-warn',
  },
  awaiting_customer: {
    dotClass: 'bg-cc2-violet',
    textClass: 'text-cc2-violet',
  },
  awaiting_workshop: {
    dotClass: 'bg-cc2-success',
    textClass: 'text-cc2-success',
  },
  ready_to_convert: {
    dotClass: 'bg-cc2-success',
    textClass: 'text-cc2-success',
  },
  closed: {
    dotClass: 'bg-cc2-muted-2',
    textClass: 'text-cc2-muted',
  },
};

interface StuckOnCellProps {
  actor: StuckOnActor;
  nextAction: string;
  ageMinutes: number;
}

export function StuckOnCell({
  actor,
  nextAction,
  ageMinutes,
}: StuckOnCellProps) {
  const style = STUCK_STYLES[actor];
  return (
    <div className="flex flex-col gap-0.5">
      <span
        className={cn(
          'flex items-center gap-1.5 text-[12.5px] font-semibold',
          style.textClass,
        )}
      >
        <span className={cn('size-1.5 rounded-full', style.dotClass)} />
        {nextAction}
      </span>
      <span className="ml-3 text-[11px] tabular-nums text-cc2-muted">
        {formatRelativeMinutes(ageMinutes)}
      </span>
    </div>
  );
}
