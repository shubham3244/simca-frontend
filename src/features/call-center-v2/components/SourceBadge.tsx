import { cn } from '../../../utils/cn';
import type { QuoteSource } from '../types/quote.types';

const STYLES: Record<
  QuoteSource,
  { icon: string; label: string; className: string }
> = {
  csr: {
    icon: '👤',
    label: 'CSR',
    className: 'bg-cc2-brand-soft text-cc2-brand border-cc2-brand/20',
  },
  workshop: {
    icon: '🏢',
    label: 'Workshop',
    className: 'bg-cc2-success-soft text-cc2-success border-cc2-success/20',
  },
  customer: {
    icon: '🌐',
    label: 'Customer',
    className: 'bg-cc2-violet-soft text-cc2-violet border-cc2-violet/20',
  },
};

interface SourceBadgeProps {
  source: QuoteSource;
  /** Tiny — for inline use next to Quote IDs in lists. */
  size?: 'sm' | 'md';
  /** Hide the label, icon only. */
  iconOnly?: boolean;
}

export function SourceBadge({
  source,
  size = 'sm',
  iconOnly = false,
}: SourceBadgeProps) {
  const style = STYLES[source];
  return (
    <span
      aria-label={`Source: ${style.label}`}
      title={`Source: ${style.label}`}
      className={cn(
        'inline-flex items-center gap-1 rounded border font-medium',
        size === 'sm'
          ? 'px-1 py-0 text-[10px]'
          : 'px-1.5 py-0.5 text-[11px]',
        style.className,
      )}
    >
      <span aria-hidden="true">{style.icon}</span>
      {!iconOnly && <span>{style.label}</span>}
    </span>
  );
}
