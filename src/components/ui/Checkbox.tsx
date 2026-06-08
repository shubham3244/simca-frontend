import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Optional label rendered to the right of the checkbox. */
  label?: ReactNode;
  /** Optional helper text rendered below the label in muted color. */
  description?: ReactNode;
}

/**
 * Thin Checkbox primitive — extracted from two byte-identical inline copies
 * in CopyBlockCard and LoginShell. Keeps the same className so visual diff
 * is zero. Forwards refs for react-hook-form `register()` integration.
 *
 * Usage:
 *   <Checkbox label="Remember me" {...register('rememberMe')} />
 *   <Checkbox checked={x} onChange={(e) => setX(e.target.checked)} />
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, className, disabled, ...rest },
  ref,
) {
  const input = (
    <input
      ref={ref}
      type="checkbox"
      disabled={disabled}
      aria-disabled={disabled ? 'true' : undefined}
      className={
        'size-4 shrink-0 rounded border-border text-primary focus:ring-2 focus:ring-ring/30' +
        (className ? ` ${className}` : '')
      }
      {...rest}
    />
  );

  if (!label && !description) return input;

  return (
    <label className="inline-flex items-start gap-2 cursor-pointer select-none">
      {input}
      <span className="flex flex-col text-sm leading-tight">
        {label && <span className="text-foreground">{label}</span>}
        {description && (
          <span className="text-xs text-muted-foreground">{description}</span>
        )}
      </span>
    </label>
  );
});
