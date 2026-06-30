import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../../utils/cn';
import { placesApi, type AddressSuggestion, type ResolvedAddress } from '../api/places.api';

interface AddressAutocompleteProps {
  label?: string;
  required?: boolean;
  /** Current address text (controlled). */
  value: string;
  /** Free typing — keeps the address field in sync. */
  onChange: (text: string) => void;
  /** A suggestion was picked and resolved to a full address. */
  onResolved: (address: ResolvedAddress) => void;
  onBlur?: () => void;
  error?: string;
  placeholder?: string;
}

/**
 * Address field with Google-Places-backed autocomplete (proxied via
 * placesApi, so the API key stays server-side). Typing (debounced, ≥3 chars)
 * fetches suggestions; picking one resolves the full address and fires
 * onResolved so the parent can fill city / province / postal / country.
 * The dropdown is a sibling of the input (no overflow clipping).
 */
export function AddressAutocomplete({
  label,
  required,
  value,
  onChange,
  onResolved,
  onBlur,
  error,
  placeholder,
}: AddressAutocompleteProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const debounceRef = useRef<number | null>(null);
  // Monotonic token: every fetch (autocomplete + details) captures it and drops
  // its own result if a newer request/pick has since started — kills
  // out-of-order suggestions and the type-while-resolving race.
  const tokenRef = useRef(0);
  // The street address we last filled from a pick; the effect skips re-searching
  // it (robust vs. a one-shot flag that could get stuck).
  const lastResolvedRef = useRef('');
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Debounced autocomplete as the user types.
  useEffect(() => {
    // Don't re-search the value we just filled from a pick.
    if (value.trim() === lastResolvedRef.current.trim()) return;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    // Every state update happens inside the debounced callback (never
    // synchronously in the effect body) — keeps clear of set-state-in-effect.
    debounceRef.current = window.setTimeout(() => {
      const q = value.trim();
      const token = ++tokenRef.current;
      if (q.length < 3) {
        setSuggestions([]);
        setOpen(false);
        return;
      }
      setLoading(true);
      placesApi
        .autocomplete(q)
        .then((rows) => {
          if (token !== tokenRef.current) return; // superseded by a newer request/pick
          setSuggestions(rows);
          setOpen(rows.length > 0);
        })
        .catch(() => {
          if (token !== tokenRef.current) return;
          setSuggestions([]);
          setOpen(false);
        })
        .finally(() => {
          if (token === tokenRef.current) setLoading(false);
        });
    }, 300);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [value]);

  // Click-outside + Escape close.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = async (s: AddressSuggestion) => {
    // Cancel any pending autocomplete and claim the latest token so a stale
    // fetch or an earlier pick can't win once this resolves.
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    const token = ++tokenRef.current;
    setOpen(false);
    setSuggestions([]);
    try {
      const addr = await placesApi.details(s.placeId);
      if (token !== tokenRef.current) return; // a newer pick/keystroke superseded this
      lastResolvedRef.current = addr.streetAddress; // effect won't re-search the filled street
      onResolved(addr);
    } catch {
      // Resolution failed — keep what the CSR typed; they can finish manually.
    }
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
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          aria-invalid={error ? true : undefined}
          aria-autocomplete="list"
          aria-expanded={open}
          className={cn(
            'h-10 w-full rounded-md border bg-input-background px-3 pr-9 text-sm text-foreground placeholder:text-muted-foreground',
            'focus:outline-none focus:ring-2 focus:ring-offset-0',
            error
              ? 'border-destructive focus:border-destructive focus:ring-destructive/30'
              : 'border-border focus:border-ring focus:ring-ring/30',
          )}
        />

        {loading && (
          <svg
            className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        )}

        {open && suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute left-0 right-0 z-50 mt-1 max-h-60 overflow-auto rounded-md border border-border bg-popover py-1 text-popover-foreground shadow-lg"
          >
            {suggestions.map((s) => (
              <li key={s.placeId}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => void pick(s)}
                  className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-accent focus:bg-accent focus:outline-none"
                >
                  <svg
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 2a5 5 0 00-5 5c0 3.5 5 11 5 11s5-7.5 5-11a5 5 0 00-5-5zm0 7a2 2 0 110-4 2 2 0 010 4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span>{s.description}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
