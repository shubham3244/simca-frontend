import type { ReactNode } from 'react';
import { cn } from '../../../utils/cn';

export interface CopyBlockCardField {
  label: string;
  value: ReactNode;
}

interface CopyBlockCardProps {
  title:    string;
  fields:   CopyBlockCardField[];
  selected: boolean;
  disabled?: boolean;
  /** Shown as a `title=` tooltip when disabled. */
  disabledHint?: string;
  /** Optional secondary line under the header (italic + muted). */
  helperText?: string;
  onToggle: () => void;
}

/**
 * Presentational card for the copy-blocks view. The whole card is a
 * `<label>` so clicking anywhere toggles the checkbox.
 *
 * Disabled cards (Shop today) render with cursor-not-allowed + opacity,
 * an aria-disabled checkbox, and a `title` tooltip explaining why.
 */
export function CopyBlockCard({
  title,
  fields,
  selected,
  disabled,
  disabledHint,
  helperText,
  onToggle,
}: CopyBlockCardProps) {
  return (
    <label
      className={cn(
        'relative flex flex-col gap-3 rounded-md border bg-background p-4 transition-colors',
        'focus-within:ring-2 focus-within:ring-ring/30',
        disabled
          ? 'cursor-not-allowed opacity-60'
          : 'cursor-pointer hover:bg-accent/30',
        selected && !disabled && 'border-primary ring-2 ring-primary/40',
        !selected && !disabled && 'border-border',
        disabled && 'border-border',
      )}
      title={disabled ? disabledHint : undefined}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {helperText && (
            <span className="mt-0.5 text-xs italic text-muted-foreground">
              {helperText}
            </span>
          )}
        </div>
        <input
          type="checkbox"
          className="size-4 rounded border-border text-primary focus:ring-2 focus:ring-ring/30"
          checked={selected}
          disabled={disabled}
          aria-disabled={disabled ? 'true' : undefined}
          onChange={() => {
            if (!disabled) onToggle();
          }}
        />
      </header>

      <dl className="grid grid-cols-1 gap-y-2 gap-x-6 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.label} className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="break-words text-sm text-foreground">{f.value}</dd>
          </div>
        ))}
      </dl>
    </label>
  );
}
