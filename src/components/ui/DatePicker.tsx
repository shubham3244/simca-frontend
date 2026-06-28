import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '../../utils/cn';
import {
  MONTH_LABELS,
  WEEKDAY_LABELS,
  buildMonthGrid,
  isOutOfRange,
  isoToDisplay,
  longDateLabel,
  parseIso,
  shiftMonth,
  todayString,
} from '../../utils/calendar';

interface DatePickerProps {
  /** yyyy-mm-dd or '' (empty). */
  value: string;
  /** Receives yyyy-mm-dd or '' (when cleared). */
  onChange: (next: string) => void;
  label?: string;
  required?: boolean;
  error?: string;
  /** yyyy-mm-dd minimum; days before it are greyed + non-clickable. */
  min?: string;
  /** yyyy-mm-dd maximum; days after it are greyed + non-clickable. */
  max?: string;
  disabled?: boolean;
}

/**
 * Calendar popover that reads/writes a yyyy-mm-dd string and displays it as
 * dd-mm-yyyy. The trigger is styled like the shared Input box. All date math is
 * string-based on LOCAL parts (see utils/calendar) so there is no UTC drift.
 *
 * Out-of-range days (outside [min,max]) are greyed and non-activatable but stay
 * in the a11y tree (aria-disabled, not the disabled attribute). Closing via
 * pick / Clear / Escape returns focus to the trigger. Full arrow-key grid
 * navigation is a known follow-up — mouse + Tab/Enter work today.
 *
 * Note: the panel uses absolute z-50 positioning (same pattern as Dropdown), so
 * an `overflow-hidden` ancestor could clip it.
 */
export function DatePicker({
  value,
  onChange,
  label,
  required,
  error,
  min,
  max,
  disabled,
}: DatePickerProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const today = todayString();

  // Month being viewed (1-based). Seed once from value, else min/max, else today.
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const s = parseIso(value) ?? parseIso(min) ?? parseIso(max) ?? parseIso(todayString())!;
    return { year: s.year, month: s.month };
  });

  // Click-outside + Escape close (mirrors Dropdown). Escape returns focus.
  useEffect(() => {
    if (!isOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const grid = useMemo(() => buildMonthGrid(view.year, view.month), [view]);
  const display = isoToDisplay(value);
  const describedById = error ? `${inputId}-error` : `${inputId}-helper`;

  const goMonth = (delta: number) => setView((v) => shiftMonth(v.year, v.month, delta));

  const close = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const toggleOpen = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    // Seed the visible month to the selected value (or bound, else today) so
    // the calendar opens on the relevant month each time it is reopened.
    const t = parseIso(value) ?? parseIso(min) ?? parseIso(max) ?? parseIso(todayString())!;
    setView({ year: t.year, month: t.month });
    setIsOpen(true);
  };

  const selectDay = (iso: string) => {
    // Allow re-confirming the already-selected value even if it now falls
    // outside the bound (e.g. edit-loading an expired policy); otherwise honour
    // the bound.
    if (iso !== value && isOutOfRange(iso, min, max)) return;
    onChange(iso);
    close();
  };

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {label}
          {required && <span className="ml-0.5 text-destructive">*</span>}
        </label>
      )}

      <div ref={containerRef} className="relative">
        <button
          id={inputId}
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={toggleOpen}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedById}
          className={cn(
            'flex h-10 w-full items-center justify-between rounded-md border bg-input-background px-3 text-left text-sm',
            'focus:outline-none focus:ring-2 focus:ring-offset-0',
            'disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed',
            error
              ? 'border-destructive focus:border-destructive focus:ring-destructive/30'
              : 'border-border focus:border-ring focus:ring-ring/30',
          )}
        >
          <span className={cn(display ? 'text-foreground' : 'text-muted-foreground')}>
            {display || 'dd-mm-yyyy'}
          </span>
          <svg
            className="size-4 shrink-0 text-muted-foreground"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
            <path d="M3 8h14M7 2.5v3M13 2.5v3" strokeLinecap="round" />
          </svg>
        </button>

        {isOpen && (
          <div
            aria-label={label ? `${label} calendar` : 'Choose date'}
            className={cn(
              'absolute left-0 z-50 mt-2 w-[17.5rem] rounded-md border border-border bg-popover p-3',
              'text-popover-foreground shadow-lg',
            )}
          >
            {/* Month nav */}
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => goMonth(-1)}
                aria-label="Previous month"
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/30"
              >
                <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 010 1.06L9.06 10l3.73 3.71a.75.75 0 11-1.06 1.06l-4.25-4.24a.75.75 0 010-1.06l4.25-4.24a.75.75 0 011.06 0z" clipRule="evenodd" />
                </svg>
              </button>
              <span className="text-sm font-semibold text-foreground" aria-live="polite">
                {MONTH_LABELS[view.month - 1]} {view.year}
              </span>
              <button
                type="button"
                onClick={() => goMonth(1)}
                aria-label="Next month"
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/30"
              >
                <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 010-1.06L10.94 10 7.21 6.29a.75.75 0 111.06-1.06l4.25 4.24a.75.75 0 010 1.06l-4.25 4.24a.75.75 0 01-1.06 0z" clipRule="evenodd" />
                </svg>
              </button>
            </div>

            {/* Weekday header */}
            <div className="mb-1 grid grid-cols-7 gap-0.5">
              {WEEKDAY_LABELS.map((w) => (
                <div key={w} className="py-1 text-center text-xs font-medium text-muted-foreground">
                  {w}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {grid.map((cell) => {
                const selected = value !== '' && cell.iso === value;
                const isToday = cell.iso === today;
                const lockedOut = isOutOfRange(cell.iso, min, max) && !selected;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    aria-label={longDateLabel(cell.iso)}
                    aria-current={isToday ? 'date' : undefined}
                    aria-disabled={lockedOut || undefined}
                    tabIndex={lockedOut ? -1 : undefined}
                    onClick={() => (lockedOut ? undefined : selectDay(cell.iso))}
                    className={cn(
                      'flex h-8 items-center justify-center rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring/30',
                      selected
                        ? 'bg-primary font-semibold text-primary-foreground hover:bg-primary'
                        : lockedOut
                          ? 'cursor-not-allowed text-muted-foreground/40'
                          : cn(
                              'hover:bg-accent',
                              cell.inCurrentMonth ? 'text-foreground' : 'text-muted-foreground',
                            ),
                      !selected && isToday && 'ring-1 ring-inset ring-primary/40',
                    )}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer: Clear (only when a value exists) */}
            {value !== '' && (
              <div className="mt-2 flex justify-end border-t border-border pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    close();
                  }}
                  className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/30"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {error ? (
        <p id={`${inputId}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        <p id={`${inputId}-helper`} className="text-xs text-muted-foreground">
          dd-mm-yyyy
        </p>
      )}
    </div>
  );
}
