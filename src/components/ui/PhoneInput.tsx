import { useId } from 'react';
import { cn } from '../../utils/cn';
import { PHONE_COUNTRIES, formatNanp, parsePhone, toE164 } from '../../utils/phone';
import { Dropdown, DropdownItem } from './Dropdown';

interface PhoneInputProps {
  label?: string;
  value: string; // E.164, or '' when empty
  onChange: (e164: string) => void;
  error?: string;
}

/**
 * Country-code dropdown glued to a NANP-masked number input. Reads/writes a
 * single E.164 string; the UI splits it into country + 10 national digits.
 */
export function PhoneInput({ label, value, onChange, error }: PhoneInputProps) {
  const inputId = useId();
  const { country, digits } = parsePhone(value);

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {label}
        </label>
      )}

      <div
        className={cn(
          'flex h-10 items-stretch rounded-md border bg-input-background',
          'focus-within:ring-2 focus-within:ring-offset-0',
          error
            ? 'border-destructive focus-within:border-destructive focus-within:ring-destructive/30'
            : 'border-border focus-within:border-ring focus-within:ring-ring/30',
        )}
      >
        <Dropdown
          align="left"
          panelClassName="w-64"
          className="flex"
          trigger={({ toggle, isOpen }) => (
            <button
              type="button"
              onClick={toggle}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              aria-label={`Country selector, currently ${country.code} ${country.dial}`}
              className="flex h-full shrink-0 items-center gap-1.5 rounded-l-md border-r border-border px-3 text-sm text-foreground hover:bg-accent focus:outline-none"
            >
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                {country.code}
              </span>
              <span>{country.dial}</span>
              <svg className="size-3.5 text-muted-foreground" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 011.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" />
              </svg>
            </button>
          )}
        >
          {(close) => (
            <>
              {PHONE_COUNTRIES.map((c) => (
                <DropdownItem
                  key={c.code}
                  onClick={() => { close(); onChange(toE164(c, digits)); }}
                  leftIcon={
                    <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                      {c.code}
                    </span>
                  }
                >
                  <span className="flex w-full items-center justify-between gap-3">
                    <span>{c.name}</span>
                    <span className="text-muted-foreground">{c.dial}</span>
                  </span>
                </DropdownItem>
              ))}
            </>
          )}
        </Dropdown>

        <input
          id={inputId}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="(555) 123-4567"
          value={formatNanp(digits)}
          onChange={(e) => onChange(toE164(country, e.target.value))}
          aria-invalid={error ? true : undefined}
          className="min-w-0 flex-1 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>

      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        <p className="text-xs text-muted-foreground">Auto-masks to (xxx) xxx-xxxx · 10 digits · stored as E.164</p>
      )}
    </div>
  );
}
