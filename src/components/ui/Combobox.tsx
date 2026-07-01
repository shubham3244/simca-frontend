import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { cn } from '../../utils/cn';

export interface ComboboxOption {
  id:    number | string;
  label: string;
}

interface ComboboxProps {
  label?:       string;
  value:        string;
  /** Fires on every keystroke with the raw text (free typing allowed —
   *  callers that need a catalog id should also handle onSelect). */
  onChange:     (text: string) => void;
  /** Fires when the user picks an option from the list (click or Enter). */
  onSelect?:    (option: ComboboxOption) => void;
  options:      ComboboxOption[];
  placeholder?: string;
  disabled?:    boolean;
  loading?:     boolean;
  error?:       string;
  /** Shown in the dropdown when `options` is empty and not loading —
   *  e.g. "Pick a year first" for cascade-gated fields. */
  emptyHint?:   string;
  /** Draws a persistent attention ring — e.g. when a VIN lookup loaded
   *  candidate options and the user still needs to pick one. */
  emphasis?:    boolean;
}

/**
 * Searchable dropdown (GlassBooking-style combobox): a text input that
 * filters the option list as you type, plus an arrow button that opens
 * the full list. Free text is allowed — selecting from the list is how
 * callers obtain a catalog id (via onSelect), typing without selecting
 * leaves them with just the text.
 *
 * Keyboard: ArrowDown/ArrowUp move the highlight, Enter selects,
 * Escape closes. Click-outside closes.
 */
export function Combobox({
  label,
  value,
  onChange,
  onSelect,
  options,
  placeholder,
  disabled,
  loading,
  error,
  emptyHint,
  emphasis,
}: ComboboxProps) {
  const inputId = useId();
  const listId  = useId();
  const [open,      setOpen]      = useState(false);
  const [highlight, setHighlight] = useState(0);
  /** When true, the list shows ALL options (arrow-button open). When
   *  false, it filters by the input text (typing). */
  const [showAll,   setShowAll]   = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    if (showAll) return options;
    const needle = value.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((o) => o.label.toLowerCase().includes(needle));
  }, [options, value, showAll]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  // Keep highlight in range as the filtered list changes.
  useEffect(() => {
    if (highlight >= filtered.length) setHighlight(0);
  }, [filtered.length, highlight]);

  function pick(option: ComboboxOption) {
    onChange(option.label);
    onSelect?.(option);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setShowAll(false);
      setOpen(true);
      e.preventDefault();
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      setHighlight((h) => Math.max(h - 1, 0));
      e.preventDefault();
    } else if (e.key === 'Enter') {
      if (filtered[highlight]) {
        pick(filtered[highlight]);
        e.preventDefault();
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5" ref={containerRef}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {label}
        </label>
      )}

      <div className="relative">
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setShowAll(false);
            setOpen(true);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
          className={cn(
            'h-10 w-full rounded-md border bg-input-background px-3 pr-10 text-sm text-foreground placeholder:text-muted-foreground',
            'focus:outline-none focus:ring-2 focus:ring-offset-0',
            'disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed',
            error
              ? 'border-destructive focus:border-destructive focus:ring-destructive/30'
              : emphasis
                ? 'border-ring ring-2 ring-ring/40 focus:border-ring focus:ring-ring/30'
                : 'border-border focus:border-ring focus:ring-ring/30',
          )}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={open ? 'Close options' : 'Show all options'}
          onClick={() => {
            setShowAll(true);
            setOpen((p) => !p);
            setHighlight(0);
          }}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground disabled:cursor-not-allowed"
        >
          <svg
            className={cn('size-4 transition-transform', open && 'rotate-180')}
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {open && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-md border border-border bg-background py-1 shadow-lg"
          >
            {loading && (
              <li className="px-3 py-2 text-sm text-muted-foreground">Loading…</li>
            )}
            {!loading && filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted-foreground">
                {options.length === 0 ? (emptyHint ?? 'No options') : 'No matches'}
              </li>
            )}
            {!loading && filtered.map((o, i) => (
              <li
                key={o.id}
                role="option"
                aria-selected={i === highlight}
                // onMouseDown (not onClick) so selection wins the race
                // against the input's blur / outside-click close.
                onMouseDown={(e) => { e.preventDefault(); pick(o); }}
                onMouseEnter={() => setHighlight(i)}
                className={cn(
                  'cursor-pointer px-3 py-2 text-sm text-foreground',
                  i === highlight && 'bg-secondary',
                )}
              >
                {o.label}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
